"""Export or check the disposable v1 source view from its single source index."""
import argparse
from pathlib import Path

from . import package as pkg


def view(directory, export=False):
    files = dict(pkg.sources())
    if export:
        directory.mkdir(parents=True, exist_ok=False)
        for name, data in files.items():
            pkg.write(directory / name, data)
    pkg.require(directory.is_dir() and not directory.is_symlink(), 'missing or linked view')
    paths = list(directory.rglob('*'))
    pkg.require(not any(p.is_symlink() for p in paths), 'linked input')
    pkg.require(set(files) == {p.relative_to(directory).as_posix() for p in paths if p.is_file()},
                'missing or unexpected file')
    for name, data in files.items():
        pkg.require((directory / name).read_bytes() == data, 'different source: '+name)
    print('Source view verified:', len(files), 'files')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(allow_abbrev=False)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--export', type=Path)
    action.add_argument('--check', type=Path)
    args = parser.parse_args()
    view(args.export or args.check, args.export is not None)
