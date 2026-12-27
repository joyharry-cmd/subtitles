"""Offline, fail-closed batch ingestion. Never copy source URLs or log input names."""
import argparse
import csv
import json
import re
from collections import defaultdict
from pathlib import Path

from build import ROOT, HERE, build, extract, timeline

DIR = r'HLSVideo\d{2,4}/v4/(?:[a-f0-9]{2}/){3}[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
HOST = r'https://vod-(?:ap|ak|fa)-amt\.tv\.apple\.com/itunes-assets/'
RESOURCE = r'P[0-9]+_A[0-9]+'
PATHS = {'ap','ak','fa'}


class Reject(Exception):
    pass


def need(ok, reason):
    if not ok:
        raise Reject(reason)


def read(file):
    need(not file.is_symlink() and file.is_file() and file.stat().st_size <= 4194304, '文件不可读或过大')
    return file.read_text(encoding='utf-8-sig')


def attrs(line):
    fields = {}
    body = line.split(':',1)[1]
    need(body and not body.endswith(','), 'Master 属性异常或重复')
    pos = 0
    while pos < len(body):
        match = re.compile(r'([A-Z0-9-]+)=("[^"\r\n]*"|[^,"\s]+)(?:,|$)').match(body,pos)
        need(match and match[1] not in fields, 'Master 属性异常或重复')
        fields[match[1]] = match[2].strip('"')
        pos = match.end()
    return fields


def catalog():
    result = {}
    for path in sorted((ROOT/'movies').glob('*/config.json')):
        c = json.loads(path.read_text(encoding='utf-8'))
        slug = path.parent.name.lower().replace('.','').removeprefix('itunes-movie-')
        resource = c['resource']
        program, asset = resource[1:].split('_A')
        stem = resource+'_'+c['language']+'_subtitles'
        if stem+'_V2-' in c['rule']:
            stem += '_V2'
        assert stem+'-' in c['rule'] and resource not in result
        parts = extract(path.parent)
        directory = None
        if isinstance(parts,dict):
            ordered = {}
            for url,body in parts.items():
                m = re.fullmatch(HOST+'('+DIR+')/'+re.escape(stem)+r'-(\d+)\.webvtt',url)
                assert m and directory in (None,m[1])
                directory = m[1]
                ordered[int(m[2])] = body
            parts = [ordered[i] for i in range(len(parts))]
        else:
            m = re.search('/itunes-assets/('+DIR+')/'+re.escape(stem)+'-',c['rule'].replace('\\/','/').replace('\\-','-'))
            if m:
                directory = m[1]
        film = dict(slug=slug,program=program,asset=asset,language=c['language'],segment=stem+'-')
        if directory:
            film['directory'] = directory
        existing = (HERE/(slug+'.json')).is_file()
        allowed = c.get('enabled') and c.get('publish_authorized') is True and bool(c.get('rights_evidence'))
        result[resource] = (film,parts,existing,allowed)
    return result


def master(text,film):
    lines = [x.strip() for x in text.splitlines() if x.strip()]
    need(lines and lines[0]=='#EXTM3U' and not any(x.startswith('#EXTINF') for x in lines),'需购买版 Master')
    ids, tracks, variants, groups = [], set(), set(), set()
    subtitle_paths = {}
    for i,line in enumerate(lines):
        if line.startswith('#EXT-X-SESSION-DATA:'):
            a = attrs(line)
            if a.get('DATA-ID')=='com.apple.hls.feature.adam-id':
                ids.append(a.get('VALUE'))
        elif line.startswith('#EXT-X-MEDIA:'):
            a = attrs(line)
            if a.get('TYPE') != 'SUBTITLES':
                continue
            path, group = a.get('PATHWAY-ID'), a.get('GROUP-ID')
            need(group and (not path or path in PATHS), 'Master 字幕组或路径异常')
            if path:
                need(subtitle_paths.setdefault(group, path) == path, 'Master 字幕组跨路径')
            if a.get('LANGUAGE')!=film['language'] or a.get('FORCED','NO')!='NO':
                continue
            uri = a.get('URI','').split('?')[0]
            match = re.fullmatch(HOST+'('+DIR+')/('+re.escape(film['segment'][:-1])+r'_B\d+\.m3u8)',uri)
            need(match and path and uri.startswith(f'https://vod-{path}-amt.tv.apple.com/'),
                 'Master 字幕路径、资源或版本不符')
            tracks.add(match.groups())
            groups.add((path, group))
        elif line.startswith('#EXT-X-STREAM-INF:'):
            a = attrs(line)
            need(i+1<len(lines) and not lines[i+1].startswith('#') and a.get('SUBTITLES'),'Master 缺变体或字幕组')
            variants.add((a.get('PATHWAY-ID'),a['SUBTITLES']))
    need(ids==[film['asset']], '购买版 Master 资产不符')
    need(len(tracks)==1,'Master 缺唯一同版本字幕轨')
    directory,filename = tracks.pop()
    need(directory==film.get('directory',directory),'Master 目录不符')
    need(len(variants)==3 and {p for p,g in variants}==PATHS and len({g for p,g in variants})==3
         and variants<=groups,'Master 缺匹配的 ap/fa/ak 字幕组')
    return directory,filename


def media(text,film,parts,directory):
    lines = [s.strip() for s in text.splitlines() if s.strip()]
    need(not any(len(line)>16384 for line in lines),'清单行过长')
    need(len(lines)>5 and lines[-1]=='#EXT-X-ENDLIST','缺完整 VOD 或 ENDLIST')
    need(lines[:2]==['#EXTM3U','#EXT-X-VERSION:7'] and lines[3]=='#EXT-X-PLAYLIST-TYPE:VOD',
         '需 VERSION 7 完整 VOD')
    tags = lines[:4]
    index = 4
    if lines[index]=='#EXT-X-MEDIA-SEQUENCE:0':
        index += 1
    for number in range(len(parts)+2):
        if index==len(lines)-1:
            break
        tail = number>=len(parts)
        if tail:
            need(lines[index]=='#EXT-X-DISCONTINUITY','尾段缺 discontinuity')
            tags.append(lines[index])
            index += 1
        need(index+1<len(lines)-1 and re.fullmatch(r'#EXTINF:\d{1,4}\.\d{1,6},',lines[index]),'分段标签、时长或中间 discontinuity 异常')
        tags.append(lines[index])
        name = 'empty.webvtt' if tail else film['segment']+str(number)+'.webvtt'
        uri = lines[index+1].split('?')[0]
        need(uri==name or re.fullmatch(HOST+re.escape(directory+'/'+name),uri),'资源、版本、目录、分段编号或尾段不符')
        index += 2
    need(index==len(lines)-1,'额外分段或标签')
    peak=max(float(tag[8:-1]) for tag in tags if tag.startswith('#EXTINF:'))
    need(tags[2]=='#EXT-X-TARGETDURATION:'+str(int(peak+0.5)),'目标时长与最大分段不符')
    tags.append(lines[-1])
    try:
        timeline(tags,parts,film['slug'])
    except (AssertionError,IndexError,ValueError,TypeError,OverflowError):
        raise Reject('分段覆盖、时间轴或 3.170 秒尾段不符') from None
    return tags


def check_report(path,film,filename,parts,tags):
    report = json.loads(read(path))
    track = report['track']
    tails = tags.count('#EXT-X-DISCONTINUITY')
    need(str(track['movie_id'])==film['program'] and str(track['asset_id'])==film['asset']
         and track['language']==film['language']
         and re.fullmatch(HOST+re.escape(film['directory']+'/'+filename),track['track'].split('?')[0])
         and report['mapping']=='MPEGTS:900000,LOCAL:00:00:00.000'
         and report['segments']==len(parts) and report['playlist_segments']==len(parts)+tails
         and report['trailing_placeholders']==tails and report['cue_counts']==[s.count('-->') for s in parts],
         '工厂报告资源、段数或字幕条数冲突')


def ingest(source,out):
    if not __debug__:
        raise RuntimeError('Use normal Python mode')
    records = catalog()
    status = defaultdict(list)
    files = defaultdict(list)
    ignored = 0
    hints = defaultdict(set)
    for path in sorted(source.rglob('*')):
        if path.name=='report.json' and not path.is_symlink():
            try:
                track=json.loads(read(path))['track']
                key='P'+str(track['movie_id'])+'_A'+str(track['asset_id'])
                if key in records:
                    hints[key].add('工厂报告')
            except (OSError,ValueError,TypeError,KeyError,Reject,RecursionError):
                ignored += 1
            continue
        if path.suffix.lower() not in ('.txt','.m3u8') or path.is_symlink() or not path.is_file():
            continue
        try:
            text = read(path)
            if not text.startswith('#EXTM3U'):
                continue
            if '#EXTINF:' not in text and '#EXT-X-STREAM-INF:' in text:
                files[path.parent].append(path)
                for key in set(re.findall(RESOURCE,text)) & records.keys():
                    hints[key].add('Master 线索')
                continue
            ids = set(re.findall(RESOURCE,'\n'.join(line.split('?')[0] for line in text.splitlines())))
            if len(ids)!=1 or not ids<=records.keys():
                ignored += 1
                for resource in ids & records.keys():
                    status[resource].append('混合资源，请拆分')
                continue
            status[ids.pop()].append(path)
        except (OSError,UnicodeError,Reject):
            ignored += 1
    out.mkdir(parents=True,exist_ok=False)
    staged = out/'inputs'
    staged.mkdir()
    rows = []
    for resource,(film,parts,existing,allowed) in records.items():
        candidates = []
        errors = set()
        for path in status[resource] if existing or allowed else []:
            if isinstance(path,str):
                errors.add(path)
                continue
            try:
                masters = files[path.parent]
                need(len(masters)==1,'同目录需唯一购买版 Master')
                directory,filename = master(read(masters[0]),film)
                if not film.get('directory') and not existing:
                    need(path.name==filename and (path.parent/'report.json').is_file(),'缺锁定目录，需原始文件名和工厂报告')
                if re.match(RESOURCE,path.name):
                    need(path.name==filename,'文件名与 Master 不符')
                candidate = dict(film,directory=directory)
                tags = media(read(path),film,parts,directory)
                report = path.parent/'report.json'
                if report.exists():
                    check_report(report,candidate,filename,parts,tags)
                if existing:
                    baseline=json.loads((HERE/(film['slug']+'.json')).read_text())
                    need(tags==baseline['timeline'],'与已验证时间轴冲突')
                candidates.append(dict(candidate,timeline=tags))
            except Reject as err:
                errors.add(str(err))
            except (OSError,ValueError,KeyError,TypeError,AttributeError,RecursionError):
                errors.add('检查 UTF-8 文件及工厂报告格式')
        if existing:
            state = '已启用，保持原版' if not candidates else '已启用，复核一致'
        elif not allowed:
            state = '隔离，禁止发布或缺授权'
        elif errors or not candidates:
            state = '未导入'
        elif any(x!=candidates[0] for x in candidates):
            state = '隔离，多个不同时间轴'
        else:
            state = '本地候选，待发布验证'
            (staged/(film['slug']+'.json')).write_text(json.dumps(candidates[0],indent=2)+'\n',encoding='utf-8')
        action = '；'.join(sorted(errors)) or ('核对真机与授权' if candidates else '补齐同目录购买版 Master 和字幕 VOD')
        if not candidates and not errors and hints[resource]:
            action = '发现'+'、'.join(sorted(hints[resource]))+'；'+action
        if existing and not errors:
            action = '无需导入'
        elif not allowed and not existing:
            action = '保留隔离'
        rows.append([resource,film['slug'],film['segment'],film.get('directory','需从 Master 核验'),len(parts),
                     '配置已声明' if allowed else '无明确发布声明',state,action])
    with (out/'report.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f,lineterminator='\n')
        writer.writerow(['资源','影片','文件前缀','目录','编号段数','授权','状态','下一步'])
        writer.writerows(rows)
    extra = list(staged.glob('*.json'))
    if extra:
        build('LOCAL',extra,out/'preview')
    print('configs',len(rows),'candidates',len(extra),'unassigned',ignored)
    return rows


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    if not args.source.is_dir() or args.output.exists():
        parser.error('需要已有输入目录及全新的输出目录')
    try:
        ingest(args.source,args.output)
    except OSError:
        parser.exit(1,'无法读写，请检查本机目录权限。\n')
