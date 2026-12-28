"""Metadata-only regression. No media payloads, remote requests or SDK credentials."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from tools.layout import package as pkg, preflight as pre, publish as pub, upload

EVIDENCE_CASES = (' TBD ', 'n/a', 'ToDo', 'UNKNOWN', 'NONE', '无', '未审核', '待核实',
                  '---', '许可由发布者自行核实及补充', 'pending', 'placeholder', '  ', None, 'Synthetic proof')


class Review(unittest.TestCase):
    def test_explicit_declarations(self):
        self.assertEqual(pre.issues({}), ['authorization-missing', 'evidence-missing'])
        for value in [False, None, 1, 'true', {}, []]:
            self.assertTrue(pre.issues(dict(publish_authorized=value, rights_evidence='example')))
        for value in [False, 1, None, [], {}, '', ' \t\n', '\u3000']:
            self.assertTrue(pre.issues(dict(publish_authorized=True, rights_evidence=value)))
        self.assertEqual(pre.issues(dict(publish_authorized=True, rights_evidence='example')), [])

    def test_placeholder_evidence_never_authorizes_release(self):
        self.assertEqual(len(EVIDENCE_CASES), 15)
        for index, evidence in enumerate(EVIDENCE_CASES):
            with self.subTest(evidence=evidence):
                reasons = pre.issues(dict(publish_authorized=True, rights_evidence=evidence))
                if index < 12:
                    self.assertEqual(reasons, ['evidence-placeholder'])
                elif index < 14:
                    self.assertEqual(reasons, ['evidence-empty-or-invalid'])
                else:
                    self.assertEqual(reasons, [])

    def test_old_subscription_cannot_be_republished(self):
        commit = pub.DEFAULTS['replacement']['version']
        report, _ = pre.review('replacement', commit)
        self.assertEqual(len(report['records']), 63)
        self.assertEqual(len(report['blocked']), 59)
        for exclude in (['invalid'], ['2017-coco'] * 2):
            with self.assertRaises(ValueError):
                pre.review('replacement', commit, exclude=exclude)

    def test_refuse_before_reconstruction_or_credentials(self):
        for mode, lock in pub.DEFAULTS.items():
            key = f"release/v1/{mode}/{lock['version']}/{mode}.module"
            rows = [(lock['old'], b'module', key, b'module')]
            manifest = pkg.manifest_bytes(rows)
            checksum = pkg.digest(manifest)
            provider, get = Mock(), Mock()
            with TemporaryDirectory() as tmp, patch.object(pkg, 'check_origin'), \
                    patch.object(pub, '_assemble', side_effect=AssertionError):
                root = Path(tmp)
                (root/'upload.json').write_bytes(manifest)
                with self.assertRaises(pre.ReviewRequired):
                    upload.plan(root, 'https://example.invalid', checksum)
                with self.assertRaises(pre.ReviewRequired):
                    upload.transfer(rows, 'https://example.invalid', provider=provider, get=get,
                                    execute=True, rights_reviewed=True, allow_public_read_copy=True,
                                    reviewed_sha256=checksum)
                provider.assert_not_called()
                get.assert_not_called()

    def test_dynamic_batch_and_privacy(self):
        commit = 'a'*40
        slug = '2026-sample'
        path = 'independent/new/'+slug+'.config.json'
        module = 'independent/new/dist/independent-unified.module'
        url = pkg.RAW+'b'*40+'/independent/new/dist/'+slug+'.caption.js'
        raw = ('[Script]\nx.request = type=http-request,body,script-path='+url+'\n').encode()
        files = {module: raw, path: b'{"resource":"P1_A2"}'}
        tree = Mock(commit=commit, files=files, read=files.__getitem__)
        with patch.object(pub, 'Tree', return_value=tree):
            with self.assertRaises(pre.ReviewRequired):
                pre.require_ready('independent', commit, module)
            report, selected = pre.review('independent', commit, module, (slug,))
            with TemporaryDirectory() as tmp, self.assertRaises(pre.ReviewRequired):
                pre.save(Path(tmp), report, selected)
            files[path] = b'{"resource":"P1_A2","publish_authorized":true,"rights_evidence":"demo-private"}'
            pre.require_ready('independent', commit, module)
            report, selected = pre.review('independent', commit, module)
            self.assertNotIn(b'demo-private', pre.encoded(report))
            self.assertFalse(report['rights_verified'])
            files[path] = b'{"resource":"P1_A2","publish_authorized":false,"publish_authorized":true}'
            with self.assertRaisesRegex(ValueError, 'duplicate JSON'):
                pre.require_ready('independent', commit, module)

    def test_cli_frozen_modes_before_output(self):
        import sys
        with TemporaryDirectory() as tmp, patch.object(pkg, 'check_origin'), \
                patch.object(pub, '_assemble', side_effect=AssertionError):
            for mode, lock in pub.DEFAULTS.items():
                out = Path(tmp)/mode
                args = ['entry', '--mode', mode, '--origin', 'https://example.invalid', '--out', str(out)]
                args.extend(['--commit', lock['version']])
                with patch.object(sys, 'argv', args), self.assertRaises(pre.ReviewRequired):
                    pub.main()
                self.assertFalse(out.exists())

    def test_synthetic_dynamic_replacement(self):
        commit = 'c'*40
        folder = 'movies/iTunes-Movie-2026-Example'
        path = folder+'/config.json'
        module = 'shadowrocket/subtitles.module'
        url = pkg.RAW+'d'*40+'/'+folder+'/example_zh.js'
        raw = ('[Script]\nx.response = type=http-response,body,script-path='+url+'\n').encode()
        config = dict(resource='P123_A456', publish_authorized=True, rights_evidence='synthetic')
        files = {module: raw, path: json.dumps(config).encode()}
        tree = Mock(commit=commit, files=files, read=files.__getitem__)
        with patch.object(pub, 'Tree', return_value=tree), \
                patch.object(pub, '_assemble', return_value=['synthetic']) as build:
            self.assertEqual(list(pub.generate('replacement', commit, 'https://example.invalid')),
                             ['synthetic'])
            for change in [dict(enabled=False), dict(publish_authorized='true'), dict(rights_evidence=' ')]:
                files[path] = json.dumps(dict(config, **change)).encode()
                with self.assertRaises(pre.ReviewRequired):
                    list(pub.generate('replacement', commit, 'https://example.invalid'))
            build.assert_called_once()

    def test_moved_replacement_config_and_immutable_pin(self):
        slug = '2026-example'
        folder = 'movies/iTunes-Movie-2026-Example'
        old_path = folder+'/example_zh.js'
        new_path = 'replacement/'+old_path
        old_cfg = folder+'/config.json'
        new_cfg = 'replacement/'+old_cfg
        pin = 'd'*40
        blob = 'f'*40
        module = 'shadowrocket/subtitles.module'
        raw = ('[Script]\nx.response = type=http-response,body,script-path='
               +pkg.RAW+pin+'/'+old_path+'\n').encode()
        cfg = b'{"resource":"P1_A2","publish_authorized":true,"rights_evidence":"synthetic"}'
        files = {module: raw, new_cfg: cfg, new_path: blob}
        tree = Mock(commit='c'*40, files=files, read=files.__getitem__)
        self.assertEqual(pre.inventory('replacement', tree, module), {slug: new_cfg})
        self.assertEqual(pub.config_path(tree, 'replacement/'+folder, slug), new_cfg)
        with patch.object(pub, 'git', return_value=f'100644 blob {blob}\t{old_path}\n'.encode()):
            self.assertEqual(pub.local_script_path(tree, pin, old_path, False), new_path)
            with self.assertRaises(ValueError):
                pub.local_script_path(tree, pin, old_path, True)
            files[new_path] = 'e'*40
            with self.assertRaises(ValueError):
                pub.local_script_path(tree, pin, old_path, False)
        files[old_cfg] = cfg
        with self.assertRaisesRegex(ValueError, 'ambiguous resource'):
            pre.inventory('replacement', tree, module)
