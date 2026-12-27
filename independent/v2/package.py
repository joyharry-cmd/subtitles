"""Verify fixed script references and optionally create a portable release archive."""
import argparse
import re
import subprocess
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from build import HERE, MODULE, OUT


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify-github', action='store_true')
    parser.add_argument('--refresh-checksums', action='store_true')
    parser.add_argument('--cos-base', help='Confirmed public HTTPS version directory including trailing slash')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.cos_base and (not args.output or not re.fullmatch(
            r'https://[a-z0-9.-]+/(?:[\w-][\w.-]*/)+', args.cos_base)):
        parser.error('--cos-base requires a public HTTPS version directory and --output')

    module = (OUT/MODULE).read_bytes().decode('utf-8')
    urls = re.findall(r'script-path=(\S+)$', module, re.M)
    pin = re.compile(r'https://raw\.githubusercontent\.com/joyharry-cmd/subtitles/'
                     r'([a-f0-9]{40})/independent/v2/dist/([\w.-]+\.js)')
    if len(urls) < 4 or len(urls) != module.count('script-path=') or not all(pin.fullmatch(u) for u in urls):
        raise ValueError('Module requires fixed GitHub script references')
    refs = {pin.fullmatch(url)[1] for url in urls}
    if len(refs) != 1 or len(set(urls)) != len(urls)-1:
        raise ValueError('Expected one script commit and only the shared UTS/Master reference repeated')

    items = {}
    for url in sorted(set(urls)):
        ref, filename = pin.fullmatch(url).groups()
        body = (OUT/filename).read_bytes()
        pinned = subprocess.check_output(['git', 'show', f'{ref}:independent/v2/dist/{filename}'], cwd=HERE)
        if body != pinned:
            raise ValueError(f'Pinned commit differs for {filename}')
        if args.verify_github:
            wire = subprocess.check_output(['curl', '--compressed', '--fail', '--silent', '--show-error',
                                            '--retry', '5', '--retry-all-errors', '--retry-delay', '1',
                                            '--connect-timeout', '5', '--max-time', '25',
                                            '--write-out', '%{http_code}', url])
            if wire != body+b'200':
                raise ValueError(f'GitHub Raw differs for {filename}')
            print('HTTP 200 verified', filename)
        items[filename] = body

    def checksums(files):
        return ''.join(f'{sha256(body).hexdigest()}  {name}\n' for name, body in files.items()).encode('ascii')

    items[MODULE] = module.encode('utf-8')
    manifest = HERE/'SHA256SUMS'
    expected = checksums(items)
    if args.refresh_checksums:
        manifest.write_bytes(expected)
    if manifest.read_bytes() != expected:
        raise ValueError('SHA256SUMS differs from the fixed module and scripts')
    print(f'Verified {len(items)} release objects')

    if args.output:
        if args.cos_base:
            for url in set(urls):
                module = module.replace('script-path='+url, 'script-path='+args.cos_base+url.rsplit('/',1)[1])
            items[MODULE] = module.encode('utf-8')
        with ZipFile(args.output, 'x') as bundle:
            for name, body in [*items.items(), ('SHA256SUMS', checksums(items))]:
                bundle.writestr(ZipInfo(name), body, compress_type=ZIP_DEFLATED)


if __name__ == '__main__':
    main()
