"""Run with python -B -S tests/verify_factory_contract.py <trusted local factory clone>."""
import contextlib
import io
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.layout import package as pkg, preflight, publish, upload
from test_preflight import EVIDENCE_CASES

FACTORY = '656914b8e1edfc005fb804dc04677732384afa06'


def deny(*args, **kwargs):
    raise AssertionError('unexpected network or provider call')


def rejected(fn):
    try:
        fn()
    except ValueError:
        return
    raise AssertionError('unexpected acceptance')


def git(root, *args):
    return subprocess.check_output(['git', '--no-replace-objects', *args], cwd=root)


def extract(clone, root):
    paths = git(clone, 'ls-tree', '-r', '--name-only', FACTORY, '--',
                'factory', 'tests/verify_layout.py', 'tests/__init__.py')
    for name in paths.decode().splitlines():
        if name.endswith('.py') or name in ('factory/independent/catalog.json',
                                            'factory/independent/durations.json',
                                            'factory/independent/master.in'):
            path = root/name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(git(clone, 'show', FACTORY+':'+name))
    sys.path.insert(0, str(root))


def replacement_cases(root):
    from tests.verify_layout import replacement
    from factory.independent import replacement as rep, release as rel
    for evidence in EVIDENCE_CASES:
        cfg = dict(publish_authorized=True, rights_evidence=evidence)
        if evidence in ('pending', 'placeholder'):
            assert preflight.issues(cfg) == ['evidence-placeholder']
            assert rep.has_rights_record(cfg), 'Recheck the pinned replacement policy'
        else:
            assert rep.has_rights_record(cfg) == (not preflight.issues(cfg))
    print('Replacement: 13 shared cases agree, directory rejects two additional placeholders')
    for index, (name, rights, status) in enumerate([
        ('demo_zh.js', None, 'ready'), ('subtitle.js', None, 'ready'),
        ('demo.js', None, 'blocked'), ('Demo_zh.js', None, 'blocked'),
        ('demo_zh.js', {'publish_authorized': False}, 'blocked'),
        ('demo_zh.js', {}, 'preview'),
        ('demo_zh.js', {'publish_authorized': True, 'rights_evidence': 'TBD'}, 'preview'),
    ]):
        base = root/str(index)
        base.mkdir()
        repo, version = replacement(base, name, rights=rights, build_only=True)
        out = base/'out'
        with patch.object(pkg, 'ROOT', repo):
            if status != 'ready':
                rejected(lambda: rep.assemble_replacement(repo, version))
                rejected(lambda: preflight.require_ready('replacement', version))
                if status == 'preview':
                    rep.export_replacement(repo, version, out)
                    assert (out/'preview.json').is_file() and not (out/'upload.json').exists()
                continue
            rep.export_replacement(repo, version, out)
            rows = rep.assemble_replacement(repo, version)
            sha = pkg.digest((out/'upload.json').read_bytes())
            assert upload.plan(out, rel.ORIGIN, sha) == rows
            if index == 0:
                exercise_cos(rows, sha)
    print('Replacement export, filenames and unreviewed previews verified')


def exercise_cos(rows, sha):
    from factory.independent import layout, release as rel
    for bad in ([rows[0], *rows], [rows[0], (*rows[1][:2], 'release/subtitles.module', rows[1][3])],
                [rows[0], (*rows[1][:2], rows[1][2].replace('/replacement/', '/independent/'), rows[1][3])],
                rows):
        checksum = '0'*64 if bad is rows else pkg.digest(layout.manifest(bad))
        rejected(lambda: rel.cos_stage(bad, deny, deny, deny, reviewed_sha256=checksum))
        rejected(lambda: upload.transfer(bad, rel.ORIGIN, execute=True, rights_reviewed=True,
                                         provider=deny, get=deny, reviewed_sha256=checksum))
    memory = {layout.RAW+old: before for old, before, _, _ in rows}
    writes = []

    class Fake:
        def call(self, action, **kw):
            if action == 'get_bucket_versioning':
                return {}
            assert action == 'put_object' and kw['ForbidOverwrite'] == 'true'
            key = kw['Key']
            assert (key, kw['Body']) == rows[len(writes)][2:]
            assert rel.ORIGIN+'/'+key not in memory
            memory[rel.ORIGIN+'/'+key] = kw['Body']
            writes.append(key)

    def get(url):
        if url not in memory:
            raise rel.cos.HttpStatus(404)
        return memory[url]

    rel.cos_stage(rows, lambda *_: Fake(), get, lambda *_: None, reviewed_sha256=sha)
    assert len(writes) == 2
    with contextlib.redirect_stdout(io.StringIO()):
        upload.transfer(rows, rel.ORIGIN, execute=True, rights_reviewed=True, provider=deny,
                        get=lambda url, size: get(url), reviewed_sha256=sha)
    print('Mock COS create and idempotent replay verified. Invalid SHA, duplicate, mode and old key rejected')


def independent_case(root):
    from factory.independent import package, model, release
    source = root/'demo.srt'
    source.write_bytes(b'1\n00:00:00,010 --> 00:00:01,000\nSynthetic sample\n')
    film = model.load(source, '2026-demo', '123', '456', '2.000', confirmed=True)
    rejected(lambda: package.save(root/'duplicate', [film, film]))
    for evidence in EVIDENCE_CASES:
        cfg = dict(publish_authorized=True, rights_evidence=evidence)
        try:
            film.reviewed(True, evidence)
        except ValueError:
            assert preflight.issues(cfg)
        else:
            assert not preflight.issues(cfg)
    print('Independent: 15 evidence cases agree')
    for reviewed in (False, True):
        base = root/('reviewed' if reviewed else 'personal')
        base.mkdir()
        sample = film.reviewed(True, 'Synthetic-Layout-001') if reviewed else film
        folder = package.save(base/'packages', [sample])
        out = base/'export'
        version = release.offline_export(folder, out)
        repo = base/'snapshot'
        repo.mkdir()
        git(repo, 'init', '-q')
        git(repo, 'fetch', '-q', str(out/'snapshot.bundle'), 'refs/heads/snapshot')
        assert git(repo, 'rev-parse', 'FETCH_HEAD').decode().strip() == version
        manifest = (out/('upload.json' if reviewed else 'preview.json')).read_bytes()
        path = json.loads(manifest)[-1]['old'].split('/', 1)[1]
        with patch.object(pkg, 'ROOT', repo):
            report, selected = preflight.review('independent', version, path)
            if not reviewed:
                assert report['blocked'] == ['2026-demo'] and not selected
                assert (out/'UNREVIEWED.txt').exists() and not (out/'upload.json').exists()
                rejected(lambda: preflight.require_ready('independent', version, path))
                continue
            assert not report['blocked'] and len(selected) == 1
            rows = upload.plan(out, release.ORIGIN, pkg.digest(manifest))
            assert len(rows) == 4 and pkg.manifest_bytes(rows) == manifest
    print('Independent unreviewed preview blocked and reviewed four-object export verified')


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) != 2:
        raise SystemExit(__doc__)
    with TemporaryDirectory() as tmp:
        os.environ.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1', HOME=tmp,
                          GIT_TERMINAL_PROMPT='0', GIT_ALLOW_PROTOCOL='file', GIT_NO_LAZY_FETCH='1')
        socket.socket.connect = socket.create_connection = deny
        extract(Path(sys.argv[1]).resolve(), Path(tmp))
        replacement_cases(Path(tmp))
        independent_case(Path(tmp))
