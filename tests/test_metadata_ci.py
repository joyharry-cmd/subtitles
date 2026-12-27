"""Independent metadata acceptance. No subtitle compiler, provider, network or upload."""
from pathlib import Path
import json
import os
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from layout import package as pkg, preflight as pre, publish as pub, upload

BOTH = ['2017-coco', '2022-the-menu']
HISTORICAL = {
    'replacement': ('807ad773b2dd4561adb071ed105a7cf8a04afb42',
                    ['1982-et-the-extra-terrestrial', *BOTH],
                    '22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd',
                    'c4e7405264116395f91b2e409a7e80f839d7461d98a9b4f582b866b00cc40585'),
    'independent': ('4adf10378780e2fc981dddc2d545b0444a8d180e', BOTH,
                    'f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375',
                    '5a72c5d402b2b2e7a2423f4a203659da0b13685e4e56c053182a5b37482ad12e'),
}


PLACEHOLDERS = pkg.load('../docs/release-review/placeholder-exclusions.json')
CASES = {
    'replacement': (HISTORICAL['replacement'][0], HISTORICAL['replacement'][1] + PLACEHOLDERS,
                    '92e9d860884280eb7f418eaf65e7e979efde7bcc9a45bc358e8e839cb481ddaa',
                    '0678f0e3f03826c22b7ad195b6eb81336a6829d56f9dc2e499ee2eebdc635ad2'),
    'independent': (HISTORICAL['independent'][0], BOTH + PLACEHOLDERS,
                    'd65c0fbd7d0a48426a65430d2eb0cbd3704742a8b08e814a89bcf3e52d63e273',
                    '70165fbdd6cb8d99ba99554f4ebea739942c3e4c342e4e07ed31b6ec4a8db11f'),
}


class Acceptance(unittest.TestCase):
    def test_stale_candidates_rejected_and_new_plans_repeatable(self):
        root = pkg.ROOT/'docs/release-review'
        for mode, (commit, excluded, version, checksum) in CASES.items():
            with self.subTest(mode=mode), TemporaryDirectory() as tmp:
                _, old_exclusions, old_version, old_hash = HISTORICAL[mode]
                old = root/mode/old_version
                self.assertEqual(pkg.digest((old/'candidate.json').read_bytes()), old_hash)
                self.assertEqual(pkg.digest((old/'audit.json').read_bytes()), old_version)
                with self.assertRaisesRegex(ValueError, 'mode or version'):
                    pre.verify(old, mode, commit, None, old_exclusions, old_hash)
                report, selected = pre.review(mode, commit, exclude=excluded)
                for run in ('first', 'second'):
                    directory = pre.save(Path(tmp)/run, report, selected)
                    pre.verify(directory, mode, commit, None, excluded, checksum)
                    self.assertEqual(directory.name, version)
                    with self.assertRaises(FileExistsError):
                        pre.save(Path(tmp)/run, report, selected)
                    self.assertFalse((directory/'upload.json').exists())

    def test_candidate_tampering_and_swapped_modes(self):
        mode = 'replacement'
        commit, excluded, version, checksum = CASES[mode]
        with TemporaryDirectory() as tmp:
            directory = pre.save(Path(tmp), *pre.review(mode, commit, exclude=excluded))
            file = directory/'candidate.json'
            with self.assertRaisesRegex(ValueError, 'digest'):
                pre.verify(directory, mode, commit, None, excluded, '0'*64)
            other, omit, _, other_hash = CASES['independent']
            with self.assertRaisesRegex(ValueError, 'mode or version'):
                pre.verify(directory, 'independent', other, None, omit, other_hash)
            with self.assertRaisesRegex(ValueError, 'mode or version'):
                pre.verify(directory, mode, commit, None, excluded[1:], checksum)
            candidate = json.loads(file.read_bytes())
            for edit in [{'uploadable': True}, {'rights_verified': True}, {'mode': 'independent'},
                         {'resources': candidate['resources'][1:]},
                         {'relative_objects': ['release/subtitles.module']}, {'audit_sha256': 'f'*64}]:
                altered = pre.encoded(dict(candidate, **edit))
                file.write_bytes(altered)
                with self.assertRaisesRegex(ValueError, 'metadata mismatch'):
                    pre.verify(directory, mode, commit, None, excluded, pkg.digest(altered))
            file.write_bytes(pre.encoded(candidate))
            (directory/'audit.json').write_bytes(b'{}')
            with self.assertRaisesRegex(ValueError, 'audit mismatch'):
                pre.verify(directory, mode, commit, None, excluded, checksum)

    def test_unreviewed_execution_never_loads_provider(self):
        args = ['upload', '--origin', 'https://example.invalid', '--package', 'fixture',
                '--provider', '/absent/provider.py', '--execute', '--sha256', 'f'*64,
                '--allow-public-read-copy']
        with patch.object(sys, 'argv', args), patch.object(upload, 'plan') as plan, \
                patch.object(upload.runpy, 'run_path') as load, \
                patch.object(upload.http.client, 'HTTPSConnection') as connection:
            with self.assertRaisesRegex(ValueError, 'manual rights review'):
                upload.main()
            plan.assert_not_called()
            load.assert_not_called()
            connection.assert_not_called()
        provider = Mock()
        for flag in [False, None, 'true', 1]:
            with self.assertRaisesRegex(ValueError, 'manual rights review'):
                upload.transfer([], 'https://example.invalid', provider=provider, execute=True,
                                rights_reviewed=flag, reviewed_sha256='f'*64)
        provider.assert_not_called()

    def test_declaration_reasons(self):
        for config, expected in [
            (dict(publish_authorized=False, rights_evidence='example'), 'authorization-not-true'),
            (dict(publish_authorized=True, rights_evidence='  '), 'evidence-empty-or-invalid'),
            (dict(rights_evidence='example'), 'authorization-missing'),
            (dict(publish_authorized=True), 'evidence-missing'),
        ]:
            self.assertEqual(pre.issues(config), [expected])

    def test_frozen_inventory_129_never_assembled(self):
        items = []
        for mode, (commit, _, _, _) in CASES.items():
            lock = pub.DEFAULTS[mode]
            self.assertEqual(lock['version'], commit)
            prefix = f'release/v1/{mode}/{commit}/'
            items.extend(dict(key=prefix+key) for key in lock['scripts'])
            items.append(dict(key=prefix+mode+'.module', old=lock['old']))
        items.sort(key=lambda item: item['key'].endswith('.module'))
        self.assertEqual(len(items), 129)
        with patch.object(pub, '_assemble', side_effect=AssertionError):
            with self.assertRaises(pre.ReviewRequired):
                upload.expected(items, 'https://example.invalid')

    def test_legacy_paths_unchanged(self):
        # Compare Git tree/object identifiers only, including the fixed subscription layouts.
        baseline = '32865e7997a438b75d231922cc3782abaa298da4'
        paths = ['layout/releases', 'layout/catalog.json', 'layout/sources']
        if os.environ.get('PREFLIGHT_FROZEN_TREE') == '1':
            paths.extend(['movies', 'shadowrocket', 'independent', 'experiments', 'tools'])
        for path in paths:
            self.assertEqual(pub.git('rev-parse', baseline+':'+path),
                             pub.git('rev-parse', 'HEAD:'+path), path)
