"""Metadata-only planning. Never reads JavaScript, captions or credential providers."""
import argparse
import json
import re
from pathlib import Path

from . import package as pkg
from . import publish as pub
from .package import require


class ReviewRequired(ValueError):
    pass


def issues(config):
    result = []
    if config.get('publish_authorized') is not True:
        result.append('authorization-not-true' if 'publish_authorized' in config
                      else 'authorization-missing')
    evidence = config.get('rights_evidence')
    if not isinstance(evidence, str) or not evidence.strip():
        result.append('evidence-empty-or-invalid' if 'rights_evidence' in config
                      else 'evidence-missing')
    return result


def inventory(mode, tree, module):
    """Use only module rule metadata. Cross-check frozen scripts against the lock."""
    lock = pub.DEFAULTS[mode]
    frozen = tree.commit == lock['version']
    if mode == 'replacement' or frozen:
        require(module == lock['module'], 'unexpected module path')
    else:
        require(re.fullmatch(pub.BATCH + '/dist/independent-unified.module', module),
                'unexpected batch path')
    batch = module.rsplit('/', 2)[0]
    targets, configs = {}, {}
    for _, _, pin, path, _ in pub.rules(tree.read(module)):
        if mode == 'replacement':
            require(re.fullmatch(pub.MOVIE + r'/(?:[a-z0-9.-]+_zh|subtitle)\.js', path),
                    'invalid replacement path')
            folder = path.rsplit('/', 1)[0]
            slug = folder.split('/')[1][13:].lower().replace('.', '')
            extra = None
        else:
            require(path.startswith(batch+'/dist/'), 'mixed batch')
            name = path.removeprefix(batch+'/dist/')
            if name in ('master.js', 'playlist.js'):
                key = 'common/'+name
                require(targets.setdefault(key, pin+':'+path) == pin+':'+path, 'common pin conflict')
                continue
            require(name.endswith('.caption.js'), 'unexpected independent file')
            slug = name.removesuffix('.caption.js')
            folder, extra = None, batch+'/'+slug+'.config.json'
        require(re.fullmatch(pub.SLUG, slug) and slug not in configs, 'invalid or repeated slug')
        targets['movies/'+slug+'/caption.js'] = pin+':'+path
        configs[slug] = pub.config_path(tree, folder, slug, extra)
    require(configs, 'empty release')
    if frozen:
        require(targets == {k: v['source'] for k, v in lock['scripts'].items()},
                'frozen reference mismatch')
    return configs


def review(mode, commit, module=None, exclude=()):
    module = module or pub.DEFAULTS[mode]['module']
    tree = pub.Tree(commit)
    configs = inventory(mode, tree, module)
    excluded = set(exclude)
    require(len(excluded) == len(exclude) and excluded <= configs.keys(),
            'duplicate or unknown exclusion')
    records, selected, resources = [], [], set()
    for slug, path in sorted(configs.items()):
        data = tree.read(path)
        config = json.loads(data, object_pairs_hook=pub.unique)
        resource = config.get('resource')
        require(isinstance(resource, str) and re.fullmatch(r'P[0-9]+_A[0-9]+', resource)
                and resource not in resources, 'invalid or duplicate resource')
        resources.add(resource)
        reasons = issues(config)
        if config.get('enabled', True) is not True:
            reasons.append('disabled')
        status = 'excluded' if slug in excluded else 'blocked' if reasons else 'declared'
        record = dict(slug=slug, resource=resource, config=path, config_sha256=pkg.digest(data))
        records.append(dict(**record, status=status, issues=reasons))
        if status == 'declared':
            selected.append(record)
    blocked = [r['slug'] for r in records if r['status'] == 'blocked']
    report = dict(schema='metadata-review-v1', mode=mode, source_commit=commit, module=module,
                  excluded=sorted(excluded), blocked=blocked, selected=len(selected),
                  rights_verified=False, uploadable=False, records=records)
    return report, selected


def require_ready(mode, commit, module=None):
    report, selected = review(mode, commit, module)
    if report['blocked'] or not selected:
        raise ReviewRequired(mode + ' metadata blocked: ' + ', '.join(report['blocked']))


def encoded(value):
    return (json.dumps(value, indent=2, sort_keys=True)+'\n').encode()


def save(root, report, selected):
    mode = report['mode']
    audit = encoded(report)
    version = pkg.digest(audit)
    directory = root/mode/version
    directory.mkdir(parents=True, exist_ok=False)
    pkg.write(directory/'audit.json', audit)
    if report['blocked'] or not selected:
        raise ReviewRequired(mode+' blocked or empty. See audit.json in '+version)
    names = (['common/master.js', 'common/playlist.js'] if mode == 'independent' else [])
    names.extend('movies/'+r['slug']+'/caption.js' for r in selected)
    names.append(mode+'.module')
    candidate = dict(schema='candidate-v1', mode=mode, audit_sha256=version,
                     source_commit=report['source_commit'], new_module_commit_required=True,
                     destination_template='release/v1/'+mode+'/<new-module-commit>/',
                     rights_verified=False, uploadable=False, resources=selected,
                     relative_objects=names)
    pkg.write(directory/'candidate.json', encoded(candidate))
    return directory


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--mode', choices=pkg.MODES, required=True)
    parser.add_argument('--commit', help='Default is the frozen module commit for this mode')
    parser.add_argument('--module')
    parser.add_argument('--exclude', action='append', default=[], metavar='SLUG')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    commit = args.commit or pub.DEFAULTS[args.mode]['version']
    report, selected = review(args.mode, commit, args.module, args.exclude)
    directory = save(args.out, report, selected)
    print(directory, len(selected), 'metadata candidates. Manual review required. No uploads.')


if __name__ == '__main__':
    try:
        main()
    except ReviewRequired as error:
        raise SystemExit(str(error)) from None
