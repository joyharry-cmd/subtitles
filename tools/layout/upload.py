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
from .preflight import ReviewRequired


def plan(root, origin, checksum=None):
    pkg.check_origin(origin)
    manifest = (root/'upload.json').read_bytes()
    require(not checksum or pkg.digest(manifest) == checksum, 'manifest digest mismatch')
    items = json.loads(manifest, object_pairs_hook=unique)
    rows = expected(items, origin)
    for item, (old, before, key, data) in zip(items, rows):
        require(item == dict(old=old, old_sha256=pkg.digest(before), key=key,
                             sha256=pkg.digest(data), size=len(data)), 'unexpected manifest entry')
        path = root/'objects'/key
        require(path.resolve().is_relative_to((root/'objects').resolve()) and
                path.read_bytes() == data, 'corrupt object')
    # Use the verified in-memory Git bytes even if the directory changes later.
    return rows


def expected(items, origin):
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
    return rows


class Forbidden(ValueError):
    """An anonymous 403 supplies no evidence of absence."""


def public_get(url, size):
    parts = urlsplit(url)
    require(parts.scheme == 'https' and not parts.query and not parts.fragment, 'invalid URL')
    connection = http.client.HTTPSConnection(parts.netloc, timeout=40)
    try:
        connection.request('GET', parts.path)
        response = connection.getresponse()
        if response.status == 403:
            raise Forbidden('anonymous access denied')
        if response.status == 404:
            return None
        require(response.status == 200, 'public GET failed')
        return response.read(size+1)
    finally:
        connection.close()


def confirm_missing(client, bucket, key):
    from qcloud_cos.cos_exception import CosServiceError

    try:
        client.head_object(Bucket=bucket, Key=key)
    except CosServiceError as exc:
        if exc.get_status_code() == 404 and exc.get_error_code() in ('NoSuchResource', 'NoSuchKey'):
            return
        raise ValueError('authenticated HEAD inconclusive') from None
    raise ValueError('existing non-public object')


def transfer(rows, origin, *, execute=False, provider=None, get=public_get, rights_reviewed=False,
             allow_public_read_copy=False, reviewed_sha256=None):
    """Public API also validates in-memory rows supplied outside the CLI."""
    if execute:
        require(rights_reviewed is True, 'manual rights review required')
        pkg.check_origin(origin)
        manifest = pkg.manifest_bytes(rows)
        require(pkg.digest(manifest) == reviewed_sha256, 'manifest digest mismatch')
        checked = expected(json.loads(manifest), origin)
        require(checked == rows, 'unexpected manifest entry')
        rows = checked
    return _transfer(rows, origin, execute=execute, provider=provider, get=get,
                     allow_public_read_copy=allow_public_read_copy, reviewed_sha256=reviewed_sha256)


def _transfer(rows, origin, *, execute=False, provider=None, get=public_get,
             allow_public_read_copy=False, reviewed_sha256=None):
    if not execute:
        print('Dry run:', len(rows), 'verified local objects. No network or provider access.')
        return
    require(callable(provider), 'local provider required')
    if allow_public_read_copy:
        # Bind consent to the exact canonical v1 manifest, including ordering and both byte hashes.
        require(pkg.digest(pkg.manifest_bytes(rows)) == reviewed_sha256,
                'manifest digest mismatch')
    bucket = urlsplit(origin).hostname.split('.')[0]
    client = None

    def authorized_client():
        nonlocal client
        if client is None:
            client = provider()
            state = client.get_bucket_versioning(Bucket=bucket)
            require(state in ({}, {'VersioningConfiguration': None},
                              {'VersioningConfiguration': ''}), 'versioning unknown or configured')
        return client

    def destination(key, size):
        try:
            return get(origin+'/'+key, size)
        except Forbidden:
            if not allow_public_read_copy:
                raise
            confirm_missing(authorized_client(), bucket, key)
            return None

    # Complete the entire anonymous source check before any provider invocation.
    for old, before, _, _ in rows:
        source = origin+'/'+old if old.startswith('release/') else pkg.RAW+old
        require(get(source, len(before)) == before, 'source not public or changed')
    pending = set()
    for _, _, key, data in rows:
        remote = destination(key, len(data))
        require(remote is None or remote == data, 'destination conflict')
        if remote is None:
            pending.add(key)
    options = {'ACL': 'public-read'} if allow_public_read_copy else {}
    for _, _, key, data in rows:
        remote = destination(key, len(data))
        if remote is None:
            require(key in pending, 'destination disappeared')
            authorized_client().put_object(Bucket=bucket, Key=key, Body=data, EnableMD5=True,
                                           ForbidOverwrite='true', **options)
            # Never use authenticated reads to certify publication.
            remote = get(origin+'/'+key, len(data))
        require(remote == data, 'public read-back mismatch')
        print('Verified', key, pkg.digest(data))


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('--origin', required=True)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--sha256')
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--provider', type=Path)
    parser.add_argument('--confirm-rights-review', action='store_true',
                        help='Confirm manual distribution rights review for every entry of this exact manifest')
    parser.add_argument('--allow-public-read-copy', action='store_true',
                        help='Confirm authorization to create public-read copies of this reviewed manifest only')
    args = parser.parse_args()
    if args.execute:
        require(args.provider and args.sha256 and re.fullmatch('[0-9a-f]{64}', args.sha256),
                'execution requires trusted provider and reviewed manifest digest')
        require(args.confirm_rights_review, 'manual rights review required')
        script = args.provider.resolve(strict=True)
        require(args.provider.is_absolute() and script.suffix == '.py' and
                not script.is_relative_to(pkg.ROOT) and
                not script.is_relative_to(args.package.resolve()), 'external provider required')
    rows = plan(args.package, args.origin, args.sha256)
    logging.disable(logging.CRITICAL)
    _transfer(rows, args.origin, execute=args.execute,
             allow_public_read_copy=args.allow_public_read_copy, reviewed_sha256=args.sha256,
             provider=lambda: runpy.run_path(str(script))['get_client']())


if __name__ == '__main__':
    try:
        main()
    except ReviewRequired as exc:
        raise SystemExit(str(exc) + '. Run python -m tools.layout.preflight for a metadata report.') from None
    except Exception as exc:
        # SDK exceptions can contain signed request details. Never print them.
        message = str(exc) if type(exc) in (ValueError, Forbidden) and str(exc) in {
            'manual rights review required', 'manifest digest mismatch', 'unexpected manifest entry', 'corrupt object',
            'destination conflict', 'public read-back mismatch', 'source not public or changed',
            'versioning unknown or configured', 'public GET failed',
            'execution requires trusted provider and reviewed manifest digest',
            'anonymous access denied', 'existing non-public object', 'authenticated HEAD inconclusive',
            'external provider required'} else 'check inputs, Git history, SDK and network'
        raise SystemExit('Stopped: '+message+'. Recheck public bytes before resuming.') from None
