"""Convert the prepared catalog to uniform single-file WebVTT for offline review."""
import argparse
import csv
import json
import subprocess
import tempfile
from pathlib import Path

from build import HERE, ROOT, build, timeline
from ingest import catalog, read
from prepare import cached, save


def convert(source, out):
    if not __debug__:
        raise RuntimeError('Use normal Python mode')
    if ROOT in out.resolve().parents:
        raise ValueError('Choose a new directory outside the repository')
    out.mkdir(parents=True, exist_ok=False)
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        inputs = stage/'inputs'
        inputs.mkdir()
        for spec, existing, allowed in catalog().values():
            slug = spec['slug']
            if not existing and not allowed:
                rows.append([slug, '隔离', '', '', '', ''])
                continue
            folder = source/'movies'/slug
            config = json.loads(read(folder/'config.json'))
            assert config == dict(spec, segment=config['segment'])
            parts = json.loads(read(folder/'captions.json'))
            if existing:
                tags = json.loads(read(folder/'timeline.json'))['tags']
                assert dict(config, captions=parts, timeline=tags) == existing
            else:
                _, tags = cached(source, config, parts, None)
                if not tags:
                    rows.append([slug, '缺有效时间轴', '', '', '', ''])
                    continue
                save(inputs/(slug+'.json'), dict(config, timeline=tags, captions=parts))
            playlist, body = timeline(tags, parts, slug)
            dest = out/'movies'/slug
            dest.mkdir(parents=True)
            save(dest/'config.json', config)
            (dest/'full.webvtt').write_bytes(body.encode())
            (dest/'index.m3u8').write_bytes(playlist.encode())
            total = sum(s.count('-->') for s in parts)
            cues = body.count('-->')
            duration = playlist.splitlines()[5][8:-1]
            rows.append([slug, '原版' if existing else '离线转换', duration, total, cues, total-cues])
        preview = stage/'preview'
        build('LOCAL', list(inputs.glob('*.json')), preview)
        subprocess.run(['node', HERE/'test.cjs', stage], check=True)
        print('JS bytes', sum(p.stat().st_size for p in preview.glob('*.js')),
              'playlist.js', (preview/'playlist.js').stat().st_size)
    with (out/'report.csv').open('w', encoding='utf-8-sig', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(['影片', '状态', '时长秒', '原条数', '单段条数', '删除重复'])
        writer.writerows(rows)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    convert(args.source, args.output)
