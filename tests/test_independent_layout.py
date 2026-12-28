"""Validate independently pinned scripts against the canonical movie directory."""
import json
import subprocess
import unittest
from pathlib import Path
from tools.layout import publish

ROOT = Path(__file__).resolve().parents[1]

class IndependentLayout(unittest.TestCase):
    def test_current_module_paths(self):
        folder = ROOT/'independent'
        self.assertFalse((folder/'single-62').exists())
        catalog = publish.table((folder/'common/master.js').read_bytes(), 'catalog')['purchases']
        original = {}
        for p in (ROOT/'replacement/movies').glob('*/config.json'):
            cfg = json.loads(p.read_text(encoding='utf-8-sig'))
            if not cfg.get('legacy'):
                continue
            name = cfg['rule'].split('script-path=')[-1].rsplit('/', 1)[-1]
            self.assertNotIn(cfg['resource'], original)
            original[cfg['resource']] = (p.parent.name, name)
        module = (ROOT/'shadowrocket/subtitles-independent.module').read_bytes()
        rows = list(publish.rules(module))
        actual = {}
        for name, _, pin, path, _ in rows:
            self.assertNotIn(name, actual)
            full = ROOT/path
            self.assertTrue(full.is_file(), path)
            work = subprocess.check_output(['git', 'hash-object', str(full)], cwd=ROOT).strip()
            frozen = subprocess.check_output(['git', 'rev-parse', pin+':'+path], cwd=ROOT).strip()
            self.assertEqual(work, frozen, path)
            actual[name] = path
        prefix = 'iTunes.Movie.zh-Hans.Independent.'
        self.assertEqual(actual.pop(prefix+'UTS.response'), 'independent/common/master.js')
        self.assertEqual(actual.pop(prefix+'Master.request'), 'independent/common/master.js')
        self.assertEqual(actual.pop(prefix+'Playlist.request'), 'independent/common/playlist.js')
        self.assertEqual(len(actual), len(catalog))
        for key, slug in catalog.items():
            program, asset = key.split(':')
            path = actual.pop('iTunes.Movie.'+slug+'.zh-Hans.Independent.Caption.request')
            p = Path(path)
            self.assertRegex(path, r'^independent/movies/iTunes-Movie-[0-9]{4}-[A-Za-z0-9.-]+/[a-z0-9.-]+_zh\.js$')
            self.assertEqual(publish.folder_slug('movies/'+p.parent.name), slug)
            resource = f'P{program}_A{asset}'
            if resource in original:
                self.assertEqual((p.parent.name,p.name), original[resource])
            else:
                self.assertEqual(p.name, p.parent.name.split('-',3)[3].lower()+'_zh.js')
        self.assertFalse(actual)
        self.assertEqual(len(list((folder/'movies').glob('iTunes-Movie-*/*_zh.js'))), len(catalog))
