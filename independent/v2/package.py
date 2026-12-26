"""Prepare a separate upload bundle; never contacts COS or writes credentials."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess
import argparse, re

here = Path(__file__).resolve().parent
dist = here/'dist'
name = 'independent-v2.module'
parser = argparse.ArgumentParser()
parser.add_argument('--verify-github', action='store_true')
parser.add_argument('--cos-base', help='Confirmed public HTTPS version directory including trailing slash')
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
module = (dist/name).read_text()
urls = re.findall(r'script-path=(https://raw\.githubusercontent\.com/joyharry-cmd/subtitles/[a-f0-9]{40}/independent/v2/dist/[\w.-]+\.js)$', module, re.M)
assert len(urls)==6 and len(set(urls))==5
items = {}
for url in sorted(set(urls)):
    filename=url.split('/')[-1]
    body=(dist/filename).read_bytes()
    if args.verify_github:
        wire=subprocess.check_output(['curl','--fail','--silent','--show-error','--retry','5','--retry-delay','1',
                                      '--max-time','25','--write-out','%{http_code}',url])
        assert wire==body+b'200'
        print('HTTP 200 verified',filename)
    items[filename]=body
    if args.cos_base:
        assert re.fullmatch(r'https://[a-z0-9.-]+/(?:[\w-][\w.-]*/)+',args.cos_base)
        module=module.replace('script-path='+url,'script-path='+args.cos_base+filename)
items[name]=module.encode()
with ZipFile(args.output,'x',ZIP_DEFLATED) as bundle:
    for filename,body in items.items():
        bundle.writestr(filename,body)
    bundle.writestr('SHA256SUMS',''.join(sha256(body).hexdigest()+'  '+filename+'\n' for filename,body in items.items()))
