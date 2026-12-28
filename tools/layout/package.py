"""Materialize immutable subscriptions from pinned Git objects. No COS writes."""
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RAW = 'https://raw.githubusercontent.com/joyharry-cmd/subtitles/'
REF = re.compile(rb'script-path=([^,\s]+)')
MODES = ('replacement', 'independent')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, label):
    if not ok:
        raise ValueError(label)


def load(name):
    return json.loads((HERE/name).read_bytes())


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as out:
        out.write(data)


def check_origin(origin):
    require(digest(origin.encode()) ==
            'f57cc2a8918aeba23f804e7a6bcb04e699d1a40958095d026fdcc75cbaf374d5',
            'unexpected COS origin')


def manifest_bytes(rows):
    manifest = [dict(old=old, old_sha256=digest(before), key=key,
                     sha256=digest(data), size=len(data)) for old, before, key, data in rows]
    return (json.dumps(manifest, indent=2)+'\n').encode()


def save(out, rows):
    for _, _, key, data in rows:
        write(out/'objects'/key, data)
    write(out/'upload.json', manifest_bytes(rows))
    print('Prepared', len(rows), 'objects. No uploads.')
