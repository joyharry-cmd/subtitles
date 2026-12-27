"""Batch preparation outside the repository. No playback requests or publication."""
import argparse
import csv
import http.client
import json
import re
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

from build import (HEADER, ROOT, build, caption_list, movie_catalog, movie_slug,
                   segment_stem_pattern, timeline)
from ingest import (DIRECTORIES, HOST, PLAYLIST_SUFFIX, RESOURCE, Reject, catalog,
                    check_report, master_track, media, need, read)

INVALID = (OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError, Reject)


def unique(pairs):
    result = dict(pairs)
    need(len(result) == len(pairs), '重复 JSON 键')
    return result


def captions(path, segment):
    # Only decode the literal. Neither repository nor factory JS is executed.
    text = read(path)
    assignment = re.search(r'\b(?:var|let|const)\s+segments\s*=\s*', text)
    need(assignment, '缺字幕数组或字典')
    data, _ = json.JSONDecoder(object_pairs_hook=unique).raw_decode(text, assignment.end())
    if isinstance(data, dict):
        indexed = {}
        pattern = HOST + DIRECTORIES + re.escape(segment) + r'(0|[1-9][0-9]*)\.webvtt'
        for url, body in data.items():
            m = re.fullmatch(pattern, url)
            need(m and int(m[1]) not in indexed, '资源、语言、版本或编号冲突')
            indexed[int(m[1])] = body
        need(set(indexed) == set(range(len(indexed))), '编号不连续')
        data = [indexed[i] for i in range(len(indexed))]
    need(caption_list(data) and all(s.replace('\r\n', '\n').startswith(
        HEADER.replace('\r', '').rstrip() + '\n') for s in data), 'WebVTT 头或映射异常')
    return data


def scan(sources, masters, records):
    reports, vods, purchases = (defaultdict(list) for _ in range(3))
    skipped = 0
    for source in sources:
        for path in source.rglob('report.json'):
            try:
                report = json.loads(read(path))
                track = report['track']
                resource = f"P{track['movie_id']}_A{track['asset_id']}"
                if resource in records:
                    reports[resource].append((path, report))
            except INVALID:
                skipped += 1
        for path in source.rglob('P*.m3u8'):
            match = re.match(RESOURCE + r'(?=_)', path.name)
            if match and match[0] in records:
                vods[match[0]].append(path)
    for folder in masters:
        for path in folder.rglob('*'):
            if path.suffix.lower() not in ('.m3u8', '.txt'):
                continue
            try:
                text = read(path)
                if text.startswith('#EXTM3U') and '#EXT-X-STREAM-INF:' in text:
                    ids = set(re.findall(RESOURCE, text)) & records.keys()
                    for resource in ids:
                        purchases[resource].append(text)
                    skipped += int(not ids)
            except INVALID:
                skipped += 1
    return reports, vods, purchases, skipped


def factory(packages, film, parts):
    matches = {}
    pattern = HOST + '(' + DIRECTORIES + ')(' + re.escape(film['segment'][:-1]) + PLAYLIST_SUFFIX + ')'
    for path, report in packages:
        try:
            track = report['track']
            url = track['track']
            m = re.fullmatch(pattern, url)
            if not m or {'.', '..'}.intersection(m[1].split('/')) or track['language'] != film['language']:
                continue
            if report['cue_counts'] != [s.count('-->') for s in parts]:
                continue
            script, = path.parent.glob('*.js')
            other = captions(script, film['segment'])
            if [s.replace('\r\n', '\n') for s in other] == [s.replace('\r\n', '\n') for s in parts]:
                matches.setdefault(m.groups(), []).append(report)
        except INVALID:
            continue
    need(len(matches) <= 1, '同版正文对应多个清单，请选取同版工厂包')
    return next(iter(matches.items()), (None, []))


def download(url, film):
    # Query-free, allowlisted subtitle playlist only. Never follow redirects.
    need(re.fullmatch(HOST + DIRECTORIES + re.escape(film['segment'][:-1]) + PLAYLIST_SUFFIX, url)
         and not {'.', '..'}.intersection(url.split('/')), '非公开字幕清单地址')
    parsed = urlsplit(url)
    connection = http.client.HTTPSConnection(parsed.hostname, timeout=10)
    try:
        connection.request('GET', parsed.path)
        response = connection.getresponse()
        need(response.status == 200, '字幕清单不可用')
        data = response.read(262145)
        need(len(data) <= 262144, '字幕清单过大')
        return data.decode('utf-8-sig')
    except (OSError, http.client.HTTPException, UnicodeError):
        raise Reject('字幕清单读取失败') from None
    finally:
        connection.close()


def cached(reuse, film, parts, filename):
    folder = reuse/'movies'/film['slug']
    if not (folder/'timeline.json').is_file():
        return filename, None
    item = json.loads(read(folder/'timeline.json'))
    if not item['tags'] or (filename and item['filename'] != filename):
        return filename, None
    need(re.fullmatch(re.escape(film['segment'][:-1]) + PLAYLIST_SUFFIX, item['filename']),
         '缓存版本冲突')
    need(json.loads(read(folder/'config.json')) == film and
         json.loads(read(folder/'captions.json')) == parts, '缓存与仓库不一致')
    tags = item['tags']
    need(isinstance(tags, list) and all(isinstance(t, str) for t in tags), '缓存格式错误')
    try:
        timeline(tags, parts, film['slug'])
    except (AssertionError, IndexError, TypeError, ValueError, OverflowError, AttributeError):
        raise Reject('缓存时间轴冲突') from None
    return item['filename'], tags


def evidence(film, parts, packages, files, masters, reuse, fetch):
    track, matched = factory(packages, film, parts)
    tracks = [master_track(text, film) for text in masters]
    selected = {t[:2] for t in tracks}
    need(len(selected) <= 1, '购买版 Master 冲突')
    if selected:
        need(not track or track in selected, 'Master 与工厂目录或文件名不符')
        track = next(iter(selected))
    directory, filename = track or ('', None)
    pattern = re.escape(film['segment'][:-1]) + PLAYLIST_SUFFIX
    need(not filename or re.fullmatch(pattern, filename), 'Master 与仓库版本冲突')
    tags = None
    origin = '缺失'
    for path in files:
        need(re.fullmatch(pattern, path.name) and filename in (None, path.name), '本地清单版本冲突')
        current = media(read(path), film, parts, directory)
        need(tags is None or current == tags, '本地时间轴冲突')
        filename, tags, origin = path.name, current, '本地'
    if tags is None and reuse:
        filename, tags = cached(reuse, film, parts, filename)
        if tags:
            origin = '复用'
    public = matched[0]['track']['track'] if matched else next((t[2] for t in tracks if t[2]), None)
    if tags is None and fetch and public:
        tags = media(download(public, film), film, parts, directory)
        origin = '工厂地址' if matched else 'Master 地址'
    if tags:
        for report in matched:
            check_report(report, film, directory, filename, parts, tags)
    return filename, tags, origin, len(matched), bool(selected)


def save(path, value):
    path.write_bytes((json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def prepare(out, sources=(), masters=(), reuse=None, fetch=False):
    if not __debug__:
        raise RuntimeError('Use normal Python mode')
    records = catalog()
    folders = {movie_slug(p): p.parent for p in (ROOT/'movies').glob('*/config.json')}
    configs = movie_catalog()
    reports, vods, purchases, skipped = scan(sources, masters, records)
    out.mkdir(parents=True, exist_ok=False)
    inputs = out/'inputs'
    inputs.mkdir()
    rows = []
    for key, (spec, existing, allowed) in records.items():
        slug = spec['slug']
        folder = out/'movies'/slug
        folder.mkdir(parents=True)
        film = dict(spec, segment=None)
        parts, tags, filename = [], None, None
        matched, verified, origin = 0, False, '缺失'
        if existing:
            film['segment'] = existing['segment']
            parts, tags = existing['captions'], existing['timeline']
            origin, action = '仓库', '保持已启用版本'
        elif not allowed:
            action = '隔离，禁止发布或缺授权'
        else:
            try:
                segment, = set(re.findall(segment_stem_pattern(spec) + '-', configs[slug][1]['rule']))
                film['segment'] = segment
                script, = folders[slug].glob('*_zh.js')
                parts = captions(script, segment)
                filename, tags, origin, matched, verified = evidence(
                    film, parts, reports[key], vods[key], purchases[key], reuse, fetch)
                if reports[key] and not matched:
                    tags, origin = None, '待复核'
                    action = '复核工厂包与仓库正文'
                elif not tags:
                    action = '补字幕 VOD' if verified else '补购买版 Master 和字幕 VOD'
                elif not verified:
                    action = '仅补购买版 Master'
                else:
                    action = '本地候选，待授权复核和真机测试'
                    save(inputs/(slug+'.json'), dict(film, timeline=tags, captions=parts))
            except Reject as exc:
                action = '隔离，' + str(exc)
            except INVALID:
                action = '隔离，检查文件内容与数量'
        save(folder/'config.json', film)
        save(folder/'captions.json', parts)
        save(folder/'timeline.json', dict(filename=filename, tags=tags))
        version = next((t.split(':')[1] for t in tags or [] if t.startswith('#EXT-X-VERSION:')), '')
        rows.append([slug, key, spec['language'], len(parts), len(reports[key]), matched, origin,
                     version, tags.count('#EXT-X-DISCONTINUITY') if tags else '', action])
    with (out/'report.csv').open('w', encoding='utf-8-sig', newline='') as file:
        writer = csv.writer(file, lineterminator='\n')
        writer.writerow(['影片','资源','原轨语言','编号段','报告数','正文一致','清单来源','HLS版本','尾段','下一步'])
        writer.writerows(rows)
    extra = list(inputs.glob('*.json'))
    if extra:
        build('LOCAL', extra, out/'preview')
    print('configs', len(rows), 'candidates', len(extra), 'unassigned', skipped)
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--source', action='append', type=Path, default=[])
    parser.add_argument('--masters', action='append', type=Path, default=[])
    parser.add_argument('--reuse', type=Path)
    parser.add_argument('--fetch-vod', action='store_true')
    args = parser.parse_args()
    if args.output.exists() or ROOT in args.output.resolve().parents:
        parser.error('使用仓库外的新目录')
    if not all(p.is_dir() for p in args.source + args.masters) or (args.reuse and not args.reuse.is_dir()):
        parser.error('输入目录不存在')
    prepare(args.output, args.source, args.masters, args.reuse, args.fetch_vod)
