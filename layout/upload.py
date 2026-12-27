"""Replay v1 packages. Offline unless --execute and an explicit local provider are supplied."""
import argparse
import http.client
import json
import logging
import re
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from . import package as pkg
from .publish import DEFAULTS, SHA, generate, unique
from .package import require


def plan(root, origin, checksum=None):
    pkg.check_origin(origin)
    manifest = (root/'upload.json').read_bytes()
    require(not checksum or pkg.digest(manifest) == checksum, 'manifest digest mismatch')
    items = json.loads(manifest, object_pairs_hook=unique)
    require(isinstance(items, list) and items, 'empty manifest')
    modes = {}
    for item in items:
        match = re.fullmatch(r'release/v1/(replacement|independent)/('+SHA+r')/\1\.module', item['key'])
        if match:
            mode, commit = match.groups()
            require(mode not in modes, 'duplicate mode')
            module = None
            if commit != DEFAULTS[mode]['version']:
                module = item['old'].removeprefix(commit+'/')
            modes[mode] = (commit, module)
    rows = []
    for mode in pkg.MODES:
        if mode in modes:
            commit, module = modes[mode]
            rows.extend(generate(mode, commit, origin, module))
    rows.sort(key=lambda r: r[2].endswith('.module'))
    require(len(rows) == len(items), 'incomplete release')
    for item, (old, before, key, data) in zip(items, rows):
        require(item == dict(old=old, old_sha256=pkg.digest(before), key=key,
                             sha256=pkg.digest(data), size=len(data)), 'unexpected manifest entry')
        path = root/'objects'/key
        require(path.resolve().is_relative_to((root/'objects').resolve()) and
                path.read_bytes() == data, 'corrupt object')
    # Use the verified in-memory Git bytes even if the directory changes later.
    return rows


def public_get(url, size):
    parts = urlsplit(url)
    require(parts.scheme == 'https' and not parts.query and not parts.fragment, 'invalid URL')
    connection = http.client.HTTPSConnection(parts.netloc, timeout=40)
    try:
        connection.request('GET', parts.path)
        response = connection.getresponse()
        if response.status == 404:
            return None
        require(response.status == 200, 'public GET failed')
        return response.read(size+1)
    finally:
        connection.close()


def transfer(rows, origin, *, execute=False, provider=None, get=public_get):
    if not execute:
        print('Dry run:', len(rows), 'verified local objects. No network or provider access.')
        return
    require(callable(provider), 'local provider required')
    bucket = urlsplit(origin).hostname.split('.')[0]
    pending = set()
    # No credentials are loaded until every public source and destination has been checked.
    for old, before, key, data in rows:
        source = origin+'/'+old if old.startswith('release/') else pkg.RAW+old
        require(get(source, len(before)) == before, 'source not public or changed')
        remote = get(origin+'/'+key, len(data))
        require(remote is None or remote == data, 'destination conflict')
        if remote is None:
            pending.add(key)
    client = None
    for _, _, key, data in rows:
        url = origin+'/'+key
        remote = get(url, len(data))
        if remote is None:
            require(key in pending, 'destination disappeared')
            if client is None:
                client = provider()
                state = client.get_bucket_versioning(Bucket=bucket)
                require(state in ({}, {'VersioningConfiguration': None},
                                  {'VersioningConfiguration': ''}), 'versioning unknown or configured')
            client.put_object(Bucket=bucket, Key=key, Body=data, EnableMD5=True,
                              ForbidOverwrite='true')
            remote = get(url, len(data))
        require(remote == data, 'public read-back mismatch')
        print('Verified', key, pkg.digest(data))


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--origin', required=True)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--sha256')
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--provider', type=Path)
    args = parser.parse_args()
    if args.execute:
        require(args.provider and args.sha256 and re.fullmatch('[0-9a-f]{64}', args.sha256),
                'execution requires trusted provider and reviewed manifest digest')
        script = args.provider.resolve(strict=True)
        require(args.provider.is_absolute() and script.suffix == '.py' and
                not script.is_relative_to(pkg.ROOT) and
                not script.is_relative_to(args.package.resolve()), 'external provider required')
    rows = plan(args.package, args.origin, args.sha256)
    logging.disable(logging.CRITICAL)
    transfer(rows, args.origin, execute=args.execute,
             provider=lambda: runpy.run_path(str(script))['get_client']())


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # SDK exceptions can contain signed request details. Never print them.
        message = str(exc) if type(exc) is ValueError and str(exc) in {
            'manifest digest mismatch', 'unexpected manifest entry', 'corrupt object',
            'destination conflict', 'public read-back mismatch', 'source not public or changed',
            'versioning unknown or configured', 'public GET failed',
            'execution requires trusted provider and reviewed manifest digest',
            'external provider required'} else 'check inputs, Git history, SDK and network'
        raise SystemExit('Stopped: '+message+'. Recheck public bytes before resuming.') from None
