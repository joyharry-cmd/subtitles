"""Offline v1 packager. Read Git data only, never import or run code from a release."""
import argparse
import json
import re
import subprocess
from pathlib import Path

from . import package as pkg
from .package import require

SHA = r'[0-9a-f]{40}'
SLUG = r'[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*'
BATCH = r'independent/[a-z0-9]+(?:-[a-z0-9]+)*'
MOVIE = r'(?:replacement/)?movies/iTunes-Movie-[0-9]{4}-[a-zA-Z0-9.-]+'
DEFAULTS = {m: pkg.load(f'releases/{m}.json') for m in pkg.MODES}


def git(*args):
    return subprocess.check_output(['git', '--no-replace-objects', *args],
                                   cwd=pkg.ROOT, stderr=subprocess.DEVNULL)


def unique(pairs):
    result = {}
    for k, v in pairs:
        require(k not in result, 'duplicate JSON key')
        result[k] = v
    return result


class Tree:
    def __init__(self, commit):
        require(re.fullmatch(SHA, commit), 'full lowercase commit required')
        require(git('cat-file', '-t', commit) == b'commit\n', 'commit required')
        self.commit = commit
        self.files = {}
        for item in git('ls-tree', '-rz', commit).split(b'\0'):
            if item.startswith(b'100644 blob '):
                meta, name = item.split(b'\t', 1)
                self.files[name.decode()] = meta.split()[-1].decode()

    def read(self, path):
        require(path in self.files, 'missing regular file')
        return git('cat-file', 'blob', self.files[path])


def rules(module):
    active = False
    names = set()
    for line in module.decode('utf-8').splitlines():
        if line.startswith('['):
            active = line == '[Script]'
        if active and line and not line.startswith(('#', '[')):
            match = re.fullmatch(r'([\w.-]+) = (type=http-(?:request|response),.+),script-path=(\S+)', line)
            require(match and line.lower().count('script-path') == 1, 'invalid script rule')
            name, body, url = match.groups()
            require(body.startswith('type=http-'+name.rsplit('.', 1)[-1]+','), 'wrong rule type')
            require(name not in names and url.startswith(pkg.RAW), 'duplicate rule or foreign repo')
            names.add(name)
            pin, _, path = url[len(pkg.RAW):].partition('/')
            require(re.fullmatch(SHA, pin) and '..' not in path and
                    re.fullmatch(r'[a-zA-Z0-9._-]+(?:/[a-zA-Z0-9._-]+)*', path), 'invalid script pin/path')
            yield name, body, pin, path, url
        else:
            require('script-path' not in line.lower(), 'misplaced script')
    require(names, 'empty module')


def table(data, name='table'):
    pattern = rb'^const ' + name.encode() + rb' = (.+);$'
    matches = re.findall(pattern, data, re.M)
    require(len(matches) == 1, 'missing or ambiguous script table')
    return json.loads(matches[0], object_pairs_hook=unique)


def folder_slug(folder):
    require(re.fullmatch(MOVIE, folder), 'invalid movie folder')
    return folder.rsplit('/', 1)[-1][13:].lower().replace('.', '')


def config_path(tree, folder, slug, extra=None):
    options = [p for p in tree.files if re.fullmatch(MOVIE + '/config.json', p)
               and folder_slug(p.rsplit('/', 1)[0]) == slug]
    if extra and extra in tree.files:
        options.append(extra)
    require(len(options) == 1, 'ambiguous resource ' + slug)
    if folder:
        # Permit the exact legacy folder to move below replacement/, not arbitrary aliases.
        allowed = {folder+'/config.json'}
        if folder.startswith('movies/'):
            allowed.add('replacement/'+folder+'/config.json')
        require(options[0] in allowed, 'ambiguous resource ' + slug)
    return options[0]


def local_script_path(tree, pin, path, independent):
    """Resolve the historical path without changing the script URL or blob identity."""
    local = path
    if (not independent and path.startswith('movies/') and path not in tree.files
            and re.fullmatch(MOVIE + r'/(?:[a-z0-9.-]+_zh|subtitle)\.js', path)):
        local = 'replacement/'+path
    sha = tree.files.get(local)
    require(sha and git('ls-tree', pin, '--', path) ==
            ('100644 blob '+sha+'\t'+path+'\n').encode(), 'script differs from module tree')
    return local


def identity(tree, folder, slug, extra=None):
    cfg = json.loads(tree.read(config_path(tree, folder, slug, extra)), object_pairs_hook=unique)
    resource = cfg['resource']
    require(re.fullmatch(r'P[0-9]+_A[0-9]+', resource) and cfg.get('enabled', True) is True,
            'invalid resource ' + slug)
    return resource


def generate(mode, commit, origin, module_path=None):
    from .preflight import require_ready
    require_ready(mode, commit, module_path)
    yield from _assemble(mode, commit, origin, module_path)


def _assemble(mode, commit, origin, module_path=None):
    """Pure historical byte reconstruction, after review in the public entry point."""
    lock = DEFAULTS[mode]
    module_path = module_path or lock['module']
    if commit == lock['version']:
        raise ValueError('frozen releases are not publishable')
    independent = mode == 'independent'
    if independent:
        require(re.fullmatch(BATCH + '/dist/independent-unified.module', module_path),
                'invalid independent batch')
    else:
        require(module_path == lock['module'], 'invalid replacement module')
    batch = module_path.rsplit('/', 2)[0]
    tree = Tree(commit)
    module = tree.read(module_path)
    prefix = f'release/v1/{mode}/{commit}/'
    redirects = {}
    targets = set()
    purchases = {}
    common = {}
    pins = set()
    for name, body, pin, path, url in rules(module):
        if pin not in pins:
            git('merge-base', '--is-ancestor', pin, commit)
            pins.add(pin)
        local = local_script_path(tree, pin, path, independent)
        data = tree.read(local)
        slug = None
        if independent:
            require(len(pins) == 1 and path.startswith(batch+'/dist/'), 'mixed batch')
            filename = path.removeprefix(batch+'/dist/')
            role = name.removeprefix('iTunes.Movie.zh-Hans.Independent.')
            if filename in ('master.js', 'playlist.js'):
                valid = {'master.js': ('Master.request', 'UTS.response'),
                         'playlist.js': ('Playlist.request',)}
                require(name.startswith('iTunes.Movie.zh-Hans.Independent.') and
                        role in valid[filename], 'wrong common role')
                common[role] = (data, body)
                target = 'common/' + filename
            else:
                slug = filename.removesuffix('.caption.js')
                require(re.fullmatch(SLUG, slug) and filename == slug+'.caption.js'
                        and name == f'iTunes.Movie.{slug}.zh-Hans.Independent.Caption.request'
                        and r'__apple_movie_zh\/' + slug + r'\/full\.webvtt' in body
                        and set(table(data)) == {slug}, 'caption mismatch')
                resource = identity(tree, None, slug, f'{batch}/{slug}.config.json')
        else:
            require(re.fullmatch(MOVIE + r'/(?:[a-z0-9.-]+_zh|subtitle)\.js', path)
                    and body.startswith('type=http-response,') and name.endswith('.response'),
                    'wrong replacement rule')
            folder = path.rsplit('/', 1)[0]
            slug = folder_slug(folder)
            require(re.fullmatch(SLUG, slug), 'invalid slug')
            resource = identity(tree, folder, slug)
            require(re.findall(r'P[0-9]+_A[0-9]+', body) == [resource]
                    and resource.encode() in data, 'replacement resource mismatch')
        if slug:
            require(resource not in purchases and slug not in purchases.values(), 'duplicate resource')
            purchases[resource] = slug
            target = f'movies/{slug}/caption.js'
        if url in redirects:
            require(target == 'common/master.js', 'repeated script')
            continue
        require(target not in targets, 'duplicate destination')
        targets.add(target)
        redirects[url] = origin + '/' + prefix + target
        yield url[len(pkg.RAW):], data, prefix + target, data
    require(purchases, 'missing movies')
    if independent:
        require(set(common) == {'UTS.response', 'Master.request', 'Playlist.request'}, 'missing common')
        catalog = table(common['Master.request'][0], 'catalog')
        expected = {k[1:].replace('_A', ':'): v for k, v in purchases.items()}
        require(catalog['purchases'] == expected and
                catalog['assets'] == {v: k.split(':')[1] for k, v in expected.items()}
                and set(table(common['Playlist.request'][0])) == set(expected.values()), 'catalog mismatch')
        for role in ('Master.request', 'Playlist.request'):
            group = re.search(r'\(\?:([a-z0-9|-]+)\)', common[role][1])
            require(group and sorted(group[1].split('|')) == sorted(expected.values()), 'route mismatch')
    updated = pkg.REF.sub(lambda m: b'script-path=' + redirects[m[1].decode()].encode(), module)
    require(set(pkg.REF.findall(updated)) == {v.encode() for v in redirects.values()}, 'incomplete rewrite')
    yield commit+'/'+module_path, module, prefix+mode+'.module', updated


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--mode', choices=pkg.MODES, required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--module')
    parser.add_argument('--origin', required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    pkg.check_origin(args.origin)
    rows = list(generate(args.mode, args.commit, args.origin, args.module))
    args.out.mkdir(parents=True, exist_ok=False)
    pkg.save(args.out, rows)


if __name__ == '__main__':
    from .preflight import ReviewRequired
    try:
        main()
    except ReviewRequired as exc:
        raise SystemExit(str(exc) + '. Run python -m tools.layout.preflight for a metadata report.') from None
