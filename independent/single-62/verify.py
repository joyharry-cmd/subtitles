from pathlib import Path
import json, shutil, subprocess, sys, tempfile

HERE = Path(__file__).resolve().parent
BASE = HERE.parent/'v2'
PIN = '4504921849f3612a67e100e57e98af6530afea06'
DIST = HERE/'dist'
MODULE = 'independent-unified.module'
PREFIX = 'https://raw.githubusercontent.com/joyharry-cmd/subtitles/'


def verify():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        compiler = root/'independent/v2'
        compiler.mkdir(parents=True)
        for path in [BASE/'build.py', BASE/'master.in', BASE/'test.cjs', *BASE.glob('[0-9]*.json')]:
            shutil.copyfile(path, compiler/path.name)
        for path in (BASE.parents[1]/'movies').glob('*/config.json'):
            folder = root/'movies'/path.parent.name
            folder.mkdir(parents=True)
            shutil.copyfile(path, folder/'config.json')
        for path in HERE.glob('*.config.json'):
            folder = root/'movies'/path.name.removesuffix('.config.json')
            folder.mkdir()
            shutil.copyfile(path, folder/'config.json')
        sys.path.insert(0, str(compiler))
        from build import build
        shutil.copytree(HERE/'inputs', root/'inputs')
        preview = root/'preview'
        build('LOCAL', list((root/'inputs').glob('*.json')), preview)
        scripts = sorted(preview.glob('*.js'))
        assert len(scripts) == 64
        assert {p.name for p in preview.iterdir()} == {p.name for p in DIST.iterdir()}
        for path in scripts:
            blob = subprocess.check_output(['git','show',f'{PIN}:independent/single-62/dist/{path.name}'],cwd=HERE)
            assert path.read_bytes() == (DIST/path.name).read_bytes() == blob
        data = (preview/MODULE).read_bytes().replace(
            (PREFIX+'LOCAL/independent/v2/dist/').encode(),
            (PREFIX+PIN+'/independent/single-62/dist/').encode())
        assert data == (DIST/MODULE).read_bytes()
        (preview/MODULE).write_bytes(data)
        subprocess.run(['node',compiler/'test.cjs',root],check=True)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Use normal Python mode')
    verify()
