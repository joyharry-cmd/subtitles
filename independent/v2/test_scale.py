"""Exercise prepared captions and real VOD tags with synthetic Masters in a temporary directory."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from build import HERE, build
from ingest import catalog, read


def exercise(workspace, benchmark):
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        inputs = out/'inputs'
        inputs.mkdir()
        segments = tails = 0
        for spec, existing, allowed in catalog().values():
            if not existing and not allowed:
                continue
            folder = workspace/'movies'/spec['slug']
            assert {p.name for p in folder.iterdir()} == {'config.json', 'captions.json', 'timeline.json'}
            config = json.loads(read(folder/'config.json'))
            tags = json.loads(read(folder/'timeline.json'))['tags']
            parts = json.loads(read(folder/'captions.json'))
            if tags is None:
                assert not existing
                continue
            film = dict(config, timeline=tags, captions=parts)
            if existing:
                assert film == existing
            else:
                (inputs/(spec['slug']+'.json')).write_text(json.dumps(film), encoding='utf-8')
            segments += len(parts)
            tails += tags.count('#EXT-X-DISCONTINUITY')
        build('LOCAL', list(inputs.glob('*.json')), out/'preview')
        subprocess.run(['node', HERE/'test.cjs', out], check=True)
        if benchmark:
            subprocess.run(['node', HERE/'benchmark.cjs', out], check=True)
        print('synthetic Master test only:', segments, 'numbered segments,', tails, 'tails')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workspace', type=Path)
    parser.add_argument('--benchmark', action='store_true')
    args = parser.parse_args()
    exercise(args.workspace, args.benchmark)
