"""Materialize immutable subscriptions from pinned Git objects. No COS writes."""
import argparse
import hashlib
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RAW = 'https://raw.githubusercontent.com/joyharry-cmd/subtitles/'
REF = re.compile(rb'script-path=([^,\s]+)')
MODES = ('replacement', 'independent')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, label):
    if not ok:
        raise ValueError(label)


def blob(spec):
    require(re.fullmatch(r'[a-f0-9]{40}:[\w./-]+', spec), 'unlocked source')
    return subprocess.check_output(['git', 'show', spec], cwd=ROOT)


def load(name):
    return json.loads((HERE/name).read_bytes())


def sources():
    for mode, files in load('sources/common/inputs.json').items():
        for name in files:
            yield f'common/{mode}/{Path(name).name}', (ROOT/name).read_bytes()
    resources = set()
    for slug, row in load('catalog.json').items():
        require(re.fullmatch(r'\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*', slug), slug)
        config = (ROOT/row['config']).read_bytes()
        resource = row['resource']
        require(resource == json.loads(config)['resource'] and resource not in resources, slug)
        resources.add(resource)
        yield f'movies/{slug}/config.json', config
        if 'independent' in row:
            data = (ROOT/row['independent']).read_bytes()
            record = json.loads(data)
            require(record['slug'] == slug and
                    f"P{record['program']}_A{record['asset']}" == resource, slug)
            yield f'movies/{slug}/independent.json', data


def release(mode, origin):
    lock = load(f'releases/{mode}.json')
    prefix = f"release/v1/{mode}/{lock['version']}/"
    module = blob(lock['version'] + ':' + lock['module'])
    expected = {f'movies/{slug}/caption.js' for slug, row in load('catalog.json').items()
                if row.get(mode)}
    if mode == 'independent':
        expected.update(['common/master.js', 'common/playlist.js'])
    require(expected == set(lock['scripts']), 'catalog coverage')
    urls = {}
    redirects = {}
    for target, entry in lock['scripts'].items():
        source = entry['source']
        data = blob(source)
        require(digest(data) == entry['sha256'], target)
        git_url = RAW + source.replace(':', '/', 1)
        old = entry['old']
        require(re.fullmatch(r'release/[a-zA-Z0-9_./-]+', old) and '..' not in old, target)
        urls[git_url.encode()] = (origin + '/' + old).encode()
        redirects[urls[git_url.encode()]] = (origin + '/' + prefix + target).encode()
        yield old, data, prefix + target, data
    require(set(REF.findall(module)) == urls.keys() and len(redirects) == len(expected), mode)
    original = REF.sub(lambda m: b'script-path=' + urls[m[1]], module)
    if mode == 'replacement':
        # The existing COS module has LF and its own rule order.
        lines = original.splitlines(keepends=True)
        rules = {REF.search(line)[1]: line for line in lines if REF.search(line)}
        ordered = iter(rules[key] for key in redirects)
        original = b''.join(next(ordered) if REF.search(line) else line
                            for line in lines).replace(b'\r\n', b'\n')
    relative = original.replace(b'script-path=' + origin.encode() + b'/', b'script-path=/')
    require(digest(relative) == lock['relative_sha256'], 'original module mismatch')
    updated = REF.sub(lambda m: b'script-path=' + redirects[m[1]], original)
    require(REF.sub(b'', updated) == REF.sub(b'', original), 'unexpected module edit')
    yield lock['old'], original, prefix + mode + '.module', updated


def verify(origin, objects):
    def check(item):
        key, data = item
        url = origin + '/' + key
        with urlopen(url, timeout=40) as response:
            require(response.status == 200 and response.url == url
                    and response.read(len(data)+1) == data, key)
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(check, objects.items()))
    print('HTTP 200 and byte-identical:', len(objects))


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as out:
        out.write(data)


def check_origin(origin):
    require(digest(origin.encode()) ==
            'f57cc2a8918aeba23f804e7a6bcb04e699d1a40958095d026fdcc75cbaf374d5',
            'unexpected COS origin')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--origin', required=True, help='Original HTTPS COS origin without trailing slash')
    parser.add_argument('--out', type=Path)
    parser.add_argument('--verify', choices=['old', 'new'])
    parser.add_argument('--mode', choices=MODES)
    args = parser.parse_args()
    require(args.out or args.verify, 'choose --out or --verify')
    check_origin(args.origin)
    if args.out:
        if not __package__:
            import sys
            sys.path.insert(0, str(ROOT))
        from layout.preflight import ReviewRequired, require_ready
        for mode in ([args.mode] if args.mode else MODES):
            try:
                require_ready(mode, load(f'releases/{mode}.json')['version'])
            except ReviewRequired as exc:
                raise SystemExit(str(exc) + '. Run python -m layout.preflight for a metadata report.') from None
    rows = [row for mode in ([args.mode] if args.mode else MODES)
            for row in release(mode, args.origin)]
    for old, data, key, _ in rows:
        if key.endswith('.module'):
            lock = load('releases/' + Path(key).stem + '.json')
            require(digest(data) == lock['sha256'], old)
    rows.sort(key=lambda row: row[2].endswith('.module'))
    if args.verify:
        i = 0 if args.verify == 'old' else 2
        verify(args.origin, {r[i]: r[i+1] for r in rows})
    if args.out:
        args.out.mkdir(parents=True, exist_ok=False)
        for name, data in sources():
            write(args.out/'sources'/name, data)
        save(args.out, rows)


def manifest_bytes(rows):
    manifest = [dict(old=old, old_sha256=digest(before), key=key,
                     sha256=digest(data), size=len(data)) for old, before, key, data in rows]
    return (json.dumps(manifest, indent=2)+'\n').encode()


def save(out, rows):
    for _, _, key, data in rows:
        write(out/'objects'/key, data)
    write(out/'upload.json', manifest_bytes(rows))
    print('Prepared', len(rows), 'objects. No uploads.')


if __name__ == '__main__':
    main()
