"""Offline independent subtitle compiler."""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / 'dist'
REV = 'itunes-zh-u2'
CACHED_REVISIONS = (REV, 'itunes-zh-u1', 'itunes-zh-v2', 'itunes-zh-v1', 'coco-d1', 'coco-d2')
MODULE = 'independent-unified.module'
BASE = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/'
HEADER = 'WEBVTT\r\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\r\n\r\n'


def movie_catalog():
    records = {}
    for path in sorted((ROOT/'movies').glob('*/config.json')):
        cfg = json.loads(path.read_text(encoding='utf-8'))
        slug = path.parent.name.lower().replace('.', '').removeprefix('itunes-movie-')
        program, asset = re.fullmatch(r'P([0-9]+)_A([0-9]+)', cfg['resource']).groups()
        assert slug not in records and re.fullmatch('[a-z0-9-]+', slug)
        records[slug] = (dict(slug=slug, program=program, asset=asset, language=cfg['language']), cfg)
    return records


def segment_stem_pattern(film):
    base = f"P{film['program']}_A{film['asset']}_{film['language']}_subtitles"
    return re.escape(base) + r'(?:_V[1-9][0-9]*)?'


def caption_list(captions):
    return isinstance(captions, list) and bool(captions) and all(isinstance(body, str) for body in captions)


def read_film(path, spec):
    film = json.loads(path.read_text(encoding='utf-8'))
    assert set(film) == set(spec) | {'segment', 'timeline', 'captions'}, path.stem
    assert all(film[key] == value for key, value in spec.items()), path.stem
    assert re.fullmatch(segment_stem_pattern(spec)+'-', film['segment']), path.stem
    assert isinstance(film['timeline'], list) and all(isinstance(tag, str) for tag in film['timeline']), path.stem
    assert caption_list(film['captions']), path.stem
    return film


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


def responder(data, mime, caption_slug=None, caption_count=0):
    alias = ''
    if caption_slug:
        name = re.escape(caption_slug.split('-', 1)[1])
        alias = rf"""
 if (/^coco-d[12]$/.test(versions[0])) {{
  path=path.replace(/\/{name}-([0-9]+)\.webvtt$/, '/$1.webvtt')
           .replace(/\/{caption_count}\.webvtt$/, '/empty.webvtt');
 }}"""
    return """(function(){
const table=%s;
const url=$request.url||'';
const get=key=>Object.prototype.hasOwnProperty.call(table,key)?table[key]:null;
function cached(){
 const at=url.indexOf('?');
 if(at<0||url.includes('#'))return null;
 const versions=new URL(url).searchParams.getAll('rev');
 if(versions.length!==1||!%s.includes(versions[0]))return null;
 let path=url.slice(0,at);%s
 return get(path+'?rev=%s');
}
const body=$request.method==='GET'?(get(url)||cached()):null;
$done({response:{status:body?200:404,headers:{'Content-Type':'%s','Cache-Control':'private, no-store'},body:body||''}});
})();
""" % (json.dumps(data, ensure_ascii=False), json.dumps(CACHED_REVISIONS), alias, REV, mime)


def build(ref, extra=(), out=OUT):
    if not __debug__:
        raise RuntimeError('Validation requires normal Python mode')
    assert re.fullmatch('[0-9a-f]{40}|LOCAL', ref)
    assets, purchases, playlists, captions = {}, {}, {}, {}
    records = movie_catalog()
    for path in sorted([*HERE.glob('[0-9]*.json'), *extra]):
        slug = path.stem
        spec, cfg = records[slug]
        film = read_film(path, spec)
        assert cfg.get('publish_authorized') is not False and cfg.get('enabled')
        if path.parent != HERE:
            assert ref=='LOCAL' and out!=OUT and cfg.get('publish_authorized') is True and cfg.get('rights_evidence')
        assert slug not in assets
        purchase = film['program']+':'+film['asset']
        assert purchase not in purchases
        parts = film['captions']
        root = BASE+slug+'/'
        playlists[root+'index.m3u8?rev='+REV] = timeline(film['timeline'],parts,slug)
        table = {root+str(i)+'.webvtt?rev='+REV:v for i,v in enumerate(parts)}
        table[root+'empty.webvtt?rev='+REV] = HEADER
        name = slug+'.caption.js'
        captions[name] = responder(table,'text/vtt; charset=utf-8',slug,len(parts))
        purchases[purchase] = slug
        assets[slug] = film['asset']
        print(slug,len(parts),sum(x.count('-->') for x in parts))
    catalog = json.dumps(dict(purchases=purchases, assets=assets), separators=(',', ':'))
    template = (HERE/'master.in').read_text(encoding='utf-8-sig')
    prefix = 'https://raw.githubusercontent.com/joyharry-cmd/subtitles/'+ref+'/independent/v2/dist/'
    hls = r'https:\/\/hls-amt\.itunes\.apple\.com\/'
    slugs = '(?:'+'|'.join(assets)+')'
    rules = [
        ('UTS.response', r'^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\/', 'master.js', 30),
        ('Master.request', rf'^{hls}__apple_movie_master\/{slugs}\/index\.m3u8(?:\?.*)?$', 'master.js', 30),
        ('Playlist.request', rf'^{hls}__apple_movie_zh\/{slugs}\/index\.m3u8\?([^#]+)$', 'playlist.js', 10),
    ]
    module = ['#!name=iTunes 购买版 · 独立简中轻量实验', '#!desc='+', '.join(assets), '[Script]']
    for label, pattern, script, timeout in rules:
        response = label.endswith('.response')
        kind = 'response' if response else 'request'
        body = '1,max-size=4194304' if response else '0'
        module.append(f'iTunes.Movie.zh-Hans.Independent.{label} = type=http-{kind},engine=webview,'
                      f'pattern={pattern},requires-body={body},timeout={timeout},script-path={prefix}{script}')
    for slug, script in zip(assets, captions, strict=True):
        module.append(f'iTunes.Movie.{slug}.zh-Hans.Independent.Caption.request = type=http-request,engine=webview,'
                      rf'pattern=^{hls}__apple_movie_zh\/{slug}\/(?:[0-9]+|empty|{re.escape(slug.split("-",1)[1])}-[0-9]+)\.webvtt\?[^#]+$'
                      f',requires-body=0,timeout=15,script-path={prefix}{script}')
    module += ['[MITM]', 'hostname = %APPEND% uts-api.itunes.apple.com, hls-amt.itunes.apple.com', '']
    files = {
        **captions,
        'master.js': template.replace('__FILMS__',catalog).replace('__REV__',REV)
                             .replace('__CACHED_REVISIONS__',json.dumps(CACHED_REVISIONS)),
        'playlist.js': responder(playlists,'application/vnd.apple.mpegurl'),
        MODULE: '\n'.join(module),
    }
    out.mkdir(exist_ok=True)
    for name, content in files.items():
        (out/name).write_bytes(content.encode('utf-8'))


if __name__=='__main__':
    module = OUT/MODULE
    pinned = re.search(r'/subtitles/([a-f0-9]{40})/',module.read_text(encoding='utf-8')) if module.exists() else None
    build(sys.argv[1] if len(sys.argv)>1 else pinned[1] if pinned else 'LOCAL')
