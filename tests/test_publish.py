import unittest
from unittest.mock import patch

from layout import publish as pub

# This existing commit contains both modules and is not a reserved release ID.
BASE = '55e1ef9bfa39e902574451a818c5597402778bae'
ORIGIN = 'https://test.invalid'


class Publish(unittest.TestCase):
    def test_historical_bytes(self):
        for mode, count in [('replacement', 64), ('independent', 65)]:
            rows = list(pub._assemble(mode, BASE, ORIGIN))
            self.assertEqual(len(rows), count)
            self.assertEqual(len({r[2] for r in rows}), count)
            for old, before, key, data in rows[:-1]:
                self.assertEqual(before, data)
                self.assertTrue(key.startswith(f'release/v1/{mode}/{BASE}/'))
            _, original, _, module = rows[-1]
            self.assertEqual(pub.pkg.REF.sub(b'', original), pub.pkg.REF.sub(b'', module))
            self.assertEqual(set(pub.pkg.REF.findall(module)),
                             {(ORIGIN+'/'+r[2]).encode() for r in rows[:-1]})

    def test_reserved_versions(self):
        for mode, lock in pub.DEFAULTS.items():
            self.assertEqual(list(pub._assemble(mode, lock['version'], ORIGIN)),
                             list(pub.pkg.release(mode, ORIGIN)))

    def test_reject_paths_and_refs(self):
        for path in ['../dist/independent-unified.module', 'shadowrocket/subtitles.module',
                     'independent/../../dist/independent-unified.module']:
            with self.assertRaises(ValueError):
                list(pub.generate('independent', BASE, ORIGIN, path))
        for pin in ['main', BASE[:10], '--help']:
            with self.assertRaises(ValueError):
                list(pub.generate('replacement', pin, ORIGIN))
        raw = pub.pkg.RAW
        for url in [raw+'main/a.js', raw+BASE+'/../a.js', 'https://other.invalid/'+BASE+'/a.js',
                    raw.replace('subtitles/', 'other/')+BASE+'/a.js']:
            with self.assertRaises(ValueError):
                list(pub.rules(('[Script]\na = type=http-request,b,script-path='+url).encode()))

    def test_swapped_or_repeated(self):
        for mode in pub.pkg.MODES:
            path = pub.DEFAULTS[mode]['module']
            module = pub.Tree(BASE).read(path)
            refs = pub.pkg.REF.findall(module)
            original = pub.Tree.read
            for bad in [module.replace(refs[-1], refs[-2]), module + b'\nscript-path=extra',
                        module.replace(refs[0], refs[0]+b'?query')]:
                def read(tree, key):
                    return bad if key == path else original(tree, key)
                with patch.object(pub.Tree, 'read', read), self.assertRaises(ValueError):
                    list(pub._assemble(mode, BASE, ORIGIN))
