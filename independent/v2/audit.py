"""Audit the complete catalog. Never publish private validation payloads."""
import csv, re, json, subprocess, hashlib
from build import ROOT, HERE, HEADER, extract, timeline, responder, BASE, REV


def historical(folder, name):
    historical_path = (folder.relative_to(ROOT)/name).as_posix()
    return subprocess.check_output(['git','show','5a0da906e6cdf3b13bcf5ed6ad1ac7dc0df0439b^:'+historical_path], cwd=ROOT)


def private_et(folder, segment, parts):
    raw = historical(folder,'playlist.m3u8')
    assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()=='656a93370cd8b950099b06ed52826b3138a9f2e7'
    lines = [s.strip() for s in raw.decode().splitlines()]
    assert [s for s in lines if not s.startswith('#')]==[segment+str(i)+'.webvtt' for i in range(96)]+['empty.webvtt']
    check=json.loads(historical(folder,'validation.json'))
    assert check['segment_cue_counts']==[s.count('-->') for s in parts]
    slug='1982-et'
    bodies=[HEADER+s for s in parts]
    playlist=timeline([s for s in lines if s.startswith('#')],bodies,slug)
    root=BASE+slug+'/'
    data={root+str(i)+'.webvtt?rev='+REV:s for i,s in enumerate(bodies)}
    data[root+'empty.webvtt?rev='+REV]=HEADER
    assert all(s in data for s in playlist.splitlines() if not s.startswith('#'))
    # Compile privately in memory only.
    for table in (data,{root+'index.m3u8?rev='+REV:playlist}):
        subprocess.run(['node','--check'],input=responder(table,'text/plain').encode(),check=True)


def scan(path):
    folder=path.parent
    slug=folder.name.lower().removeprefix('itunes-movie-')
    c=json.loads(path.read_text())
    resource=c['resource']
    version='_V2' if 'subtitles_V2-' in c['rule'] else ''
    segment=resource+'_'+c['language']+'_subtitles'+version+'-'
    rule=c['rule'].replace('\\/','/').replace('\\-','-')
    assert segment in rule
    data=extract(folder)
    directory=''
    if isinstance(data,dict):
        keyed={}
        for url,body in data.items():
            m=re.fullmatch(r'https://vod-(?:ap|ak|fa)-amt\.tv\.apple\.com/itunes-assets/([A-Za-z0-9/-]+)/'+re.escape(segment)+r'(\d+)\.webvtt',url)
            assert m and directory in ('',m[1])
            directory=m[1]
            keyed[int(m[2])]=body
        data=[keyed[i] for i in range(len(data))]
    else:
        m=re.search('/itunes-assets/([A-Za-z0-9/-]+)/'+re.escape(segment),rule)
        if m:directory=m[1]
    status='缺同版完整 VOD 清单及购买版 Master 对照'
    if slug=='1982-e.t.-the-extra-terrestrial':
        private_et(folder,segment,data)
        status='仅离线验证；缺购买版 Master 对照，配置禁止发布'
    else:
        for body in data:
            assert body.replace('\r','').startswith(HEADER.replace('\r','').strip()+'\n'),slug
        if (HERE/(slug+'.json')).exists():status='v2 已构建'
        elif slug=='2016-finding-dory':status='隔离；缺同资源 es-419 V2 清单及尾段'
    return [folder.name,resource,c['language'],version or '非 V2',directory or '配置未锁定目录',len(data),sum(x.count('-->') for x in data),status]


if __name__=='__main__':
    if not __debug__:raise RuntimeError('Validation requires normal Python mode')
    rows=[scan(p) for p in sorted((ROOT/'movies').glob('*/config.json'))]
    print(len(rows),'configs',len({r[1].split('_A')[1] for r in rows}),'assets',sum(r[5] for r in rows),'segments')
    with (HERE/'audit.csv').open('w',newline='') as f:
        writer=csv.writer(f,lineterminator='\n')
        writer.writerow(['配置目录','资源','语言','字幕版本','目录','分段数','含跨段重复的字幕条目','结果及缺口'])
        writer.writerows(rows)
