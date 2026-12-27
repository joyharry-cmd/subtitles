"""Explicit standard-library-only acceptance. Never discover the subtitle build suite."""
from pathlib import Path
import sys
import unittest


def run():
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root/'tests'))
    suite = unittest.TestSuite()
    for module in ('test_preflight', 'test_metadata_ci', 'test_upload', 'test_public_copy'):
        suite.addTests(unittest.defaultTestLoader.loadTestsFromName(module))
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    optional = {'test_optional_sdk_header', 'test_real_sdk_transport'}
    if any(test._testMethodName not in optional for test, _ in result.skipped):
        raise SystemExit('Unexpected skip')
    if not result.wasSuccessful() or result.testsRun - len(result.skipped) < 29:
        raise SystemExit('Metadata acceptance incomplete')


if __name__ == '__main__':
    run()
