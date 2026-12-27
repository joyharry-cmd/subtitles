import subprocess
import unittest
from pathlib import Path

from layout import package as pkg


class DualLayout(unittest.TestCase):
    def test_catalog(self):
        sources = dict(pkg.sources())
        self.assertEqual(len(sources), 5 + 64 + 62)
        for slug, row in pkg.load('catalog.json').items():
            if row.get('replacement'):
                folder = Path(row['config']).parent.name
                self.assertEqual(slug, folder.lower().replace('.', '').removeprefix('itunes-movie-'))

    def test_subscriptions(self):
        origin = 'https://test.invalid'
        for mode, count, rules in [('replacement', 63, 63), ('independent', 64, 65)]:
            rows = list(pkg.release(mode, origin))
            self.assertEqual(len(rows), count + 1)
            old, original, key, module = rows[-1]
            self.assertTrue(key.endswith('/' + mode + '.module'))
            self.assertFalse(old.startswith('release/v1/'))
            refs = pkg.REF.findall(module)
            self.assertEqual(len(refs), rules)
            self.assertEqual(pkg.REF.sub(b'', original), pkg.REF.sub(b'', module))
            self.assertEqual(set(refs), {(origin+'/'+r[2]).encode() for r in rows[:-1]})
            for previous, before, target, after in rows[:-1]:
                self.assertEqual(before, after)
                self.assertNotEqual(previous, target)
                self.assertTrue(target.startswith('release/v1/'+mode+'/'))
                if '/movies/' in target:
                    slug = target.split('/')[-2]
                    row = pkg.load('catalog.json')[slug]
                    if mode == 'replacement':
                        self.assertEqual(Path(previous).parent.name, Path(row['config']).parent.name)
                    else:
                        self.assertEqual(Path(previous).name, slug+'.caption.js')
                else:
                    self.assertEqual(Path(previous).name, Path(target).name)

    def test_historical_module_dependencies(self):
        # The pre-toy fixture intentionally contains external and floating URLs.
        names = subprocess.check_output(['git', 'ls-files', '*.module'], cwd=pkg.ROOT,
                                        text=True).splitlines()
        for name in names:
            if name.startswith('tests/fixtures/'):
                continue
            data = (pkg.ROOT/name).read_bytes()
            refs = pkg.REF.findall(data)
            self.assertTrue(refs, name)
            self.assertEqual(len(refs), data.count(b'script-path='), name)
            for url in set(refs):
                self.assertTrue(url.startswith(pkg.RAW.encode()), name)
                spec = url.decode()[len(pkg.RAW):].replace('/', ':', 1)
                self.assertTrue(pkg.blob(spec), name)

    def test_source_view(self):
        from tempfile import TemporaryDirectory
        from layout.view import view
        with TemporaryDirectory() as folder:
            root = Path(folder)/'sources'
            view(root, export=True)
            view(root)
            with self.assertRaises(FileExistsError):
                view(root, export=True)
            (root/'common/independent/master.in').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'different source'):
                view(root)
            (root/'extra').write_bytes(b'')
            with self.assertRaisesRegex(ValueError, 'unexpected'):
                view(root)
