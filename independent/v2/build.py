"""Offline v2 compiler. No network or edits to production files."""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / 'dist'
REV = 'itunes-zh-v2'
BASE = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/'
HEADER = 'WEBVTT\r\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\r\n\r\n'


def extract(folder):
    script, = folder.glob('*_zh.js')
    text = script.read_text()
    data = json.JSONDecoder().raw_decode(re.split(r'(?:segments|parts)\s*=\s*', text, 1)[1])[0]
    return data


def ms(time):
    h, m, s, frac = map(int, re.split('[:.]', time))
    return ((h*60 + m)*60 + s)*1000 + frac


def timeline(tags, parts, slug):
    assert tags[:2] == ['#EXTM3U', '#EXT-X-VERSION:7']
    target = int(re.fullmatch(r'#EXT-X-TARGETDURATION:(\d+)', tags[2])[1])
    assert tags[3] == '#EXT-X-PLAYLIST-TYPE:VOD' and tags[-1] == '#EXT-X-ENDLIST'
    lines = tags[:4]
    elapsed = i = tails = 0
    cut = False
    for tag in tags[4:-1]:
        lines.append(tag)
        if tag == '#EXT-X-DISCONTINUITY':
            assert i == len(parts) and not cut
            cut = True
            continue
        duration = round(float(re.fullmatch(r'#EXTINF:(\d+\.\d+),', tag)[1])*1000)
        assert 0 < duration < target*1000+500
        if cut:
            assert duration == 3170 and tails < 2
            name = 'empty'
            tails += 1
            cut = False
        else:
            name = str(i)
            text = parts[i].replace('\r','')
            assert text.startswith(HEADER.replace('\r','').rstrip()+'\n')
            cues = re.findall(r'(\d+:\d+:\d+\.\d{3}) --> (\d+:\d+:\d+\.\d{3})', text)
            assert len(cues) == text.count('-->')
            for a,b in cues:
                assert ms(a)<ms(b) and ms(a)<elapsed+duration+2 and ms(b)>elapsed-2, (slug,i,a,b,elapsed,duration)
            i += 1
        lines.append(f'{BASE}{slug}/{name}.webvtt?rev={REV}')
        elapsed += duration
    assert i == len(parts) and tails and not cut
    return '\n'.join(lines+['#EXT-X-ENDLIST',''])


def responder(data, mime):
    return """(function(){
const table=%s;
const url=$request.url||'';
const body=$request.method==='GET'&&Object.prototype.hasOwnProperty.call(table,url)?table[url]:null;
$done({response:{status:body?200:404,headers:{'Content-Type':'%s','Cache-Control':'private, no-store'},body:body||''}});
})();
""" % (json.dumps(data, ensure_ascii=False), mime)


def build(ref, extra=(), out=OUT):
    if not __debug__:
        raise RuntimeError('Validation requires normal Python mode')
    assert re.fullmatch('[0-9a-f]{40}|LOCAL', ref)
    out.mkdir(exist_ok=True)
    films, playlists, captions = [], {}, []
    for path in sorted([*HERE.glob('[0-9]*.json'), *extra]):
        film = json.loads(path.read_text())
        slug = film['slug']
        assert slug==path.stem and re.fullmatch('[a-z0-9-]+',slug)
        folder, = [p.parent for p in (ROOT/'movies').glob('*/config.json') if p.parent.name.lower().replace('.','')=='itunes-movie-'+slug]
        cfg = json.loads((folder/'config.json').read_text())
        assert cfg.get('publish_authorized') is not False and cfg.get('enabled')
        if path.parent != HERE:
            assert ref=='LOCAL' and out!=OUT and cfg.get('publish_authorized') is True and cfg.get('rights_evidence')
        assert slug not in {f['slug'] for f in films}
        assert cfg['resource']=='P'+film['program']+'_A'+film['asset']
        assert cfg['language']==film['language']
        assert film['segment'] in cfg['rule'] and film['segment'].startswith(cfg['resource']+'_'+cfg['language']+'_subtitles')
        parts = extract(folder)
        if isinstance(parts,dict):
            prefix = '/itunes-assets/'+film['directory']+'/'+film['segment']
            indexed = {}
            for url,body in parts.items():
                match = re.fullmatch(r'https://vod-(ap|ak|fa)-amt\.tv\.apple\.com'+re.escape(prefix)+r'(\d+)\.webvtt',url)
                assert match
                indexed[int(match[2])] = body
            parts = [indexed[i] for i in range(len(parts))]
        elif 'directory' in film and slug!='2014-interstellar':
            assert '/'+film['directory']+'/'+film['segment'] in cfg['rule'].replace('\\/','/').replace('\\-','-')
        else:
            assert slug=='2017-coco' or (slug=='2014-interstellar' and 'directory' in film)
        root = BASE+slug+'/'
        playlists[root+'index.m3u8?rev='+REV] = timeline(film.pop('timeline'),parts,slug)
        table = {root+str(i)+'.webvtt?rev='+REV:v for i,v in enumerate(parts)}
        table[root+'empty.webvtt?rev='+REV] = HEADER
        name = slug+'.caption.js'
        (out/name).write_text(responder(table,'text/vtt; charset=utf-8'))
        films.append(film)
        captions.append(name)
        print(slug,len(parts),sum(x.count('-->') for x in parts))
    (out/'master.js').write_text((HERE/'master.in').read_text().replace('__FILMS__',json.dumps(films)))
    (out/'playlist.js').write_text(responder(playlists,'application/vnd.apple.mpegurl'))
    lines = (ROOT/'shadowrocket/subtitles-independent-movies-v1.module').read_text().splitlines()
    rules = lines[3:6]+[lines[7].replace('2022-the-menu',f['slug']).replace('itunes-zh-v1',REV) for f in films]
    prefix = 'https://raw.githubusercontent.com/joyharry-cmd/subtitles/'+ref+'/independent/v2/dist/'
    module = [lines[0]+' v2','#!desc='+', '.join(f['slug'] for f in films),lines[2]]
    for rule,name in zip(rules,['master.js','master.js','playlist.js']+captions,strict=True):
        rule = rule.split('script-path=')[0].replace('.Coco.', '.').replace('2017-coco|2022-the-menu|1995-braveheart|2016-finding-dory','|'.join(f['slug'] for f in films))
        module.append(rule+'script-path='+prefix+name)
    (out/'independent-v2.module').write_text('\n'.join(module+lines[-2:]+['']))


if __name__=='__main__':
    module = OUT/'independent-v2.module'
    pinned = re.search(r'/subtitles/([a-f0-9]{40})/',module.read_text()) if module.exists() else None
    build(sys.argv[1] if len(sys.argv)>1 else pinned[1] if pinned else 'LOCAL')
