"""Offline independent subtitle compiler."""
import argparse, json, re, sys
from decimal import Decimal
from math import ceil
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REV = 'itunes-zh-full1'
MODULE = 'independent-unified.module'
BASE = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/'
HEADER = 'WEBVTT\r\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\r\n\r\n'


def movie_slug(path):
    return path.parent.name.lower().replace('.', '').removeprefix('itunes-movie-')


def movie_catalog(configs):
    records = {}
    for path in sorted(configs.glob('*/config.json')):
        cfg = json.loads(path.read_text(encoding='utf-8'))
        slug = movie_slug(path)
        program, asset = re.fullmatch(r'P([0-9]+)_A([0-9]+)', cfg['resource']).groups()
        assert slug not in records and re.fullmatch('[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*', slug)
        records[slug] = (dict(slug=slug, program=program, asset=asset, language=cfg['language']), cfg)
    return records


def segment_stem_pattern(film):
    base = f"P{film['program']}_A{film['asset']}_{film['language']}_subtitles"
    return re.escape(base) + r'(?:_V[1-9][0-9]*)?'


def caption_list(captions):
    return isinstance(captions, list) and bool(captions) and all(isinstance(body, str) for body in captions)


def read_film(path, spec):
    film = json.loads(path.read_text(encoding='utf-8'))
    assert set(film) == set(spec) | {'segment', 'timeline', 'captions'}, path.stem
    assert all(film[key] == value for key, value in spec.items()), path.stem
    assert re.fullmatch(segment_stem_pattern(spec)+'-', film['segment']), path.stem
    assert isinstance(film['timeline'], list) and all(isinstance(tag, str) for tag in film['timeline']), path.stem
    assert caption_list(film['captions']), path.stem
    return film


def ms(time):
    h, m, s, frac = map(int, re.split('[:.]', time))
    return ((h*60 + m)*60 + s)*1000 + frac


def timeline(tags, parts, slug):
    v3 = tags[2] == '#EXT-X-VERSION:3'
    offset = 5 if v3 else 4
    assert tags[0] == '#EXTM3U' and tags[-1] == '#EXT-X-ENDLIST'
    if v3:
        assert tags[3] == '#EXT-X-MEDIA-SEQUENCE:0'
    else:
        assert tags[1] == '#EXT-X-VERSION:7'
    target = int(re.fullmatch(r'#EXT-X-TARGETDURATION:(\d+)', tags[1 if v3 else 2])[1])
    assert tags[offset-1] == '#EXT-X-PLAYLIST-TYPE:VOD'
    assert target == int(max(float(t[8:-1]) for t in tags[offset:] if t.startswith('#EXTINF:')) + 0.5)
    elapsed = Decimal(0)
    i = tails = 0
    unique = {}
    header = HEADER.replace('\r', '').rstrip()
    stamp = r'\d{2,}:[0-5]\d:[0-5]\d\.\d{3}'
    timing = re.compile(rf'({stamp}) --> ({stamp})(?:[ \t].*)?')
    cut = False
    for tag in tags[offset:-1]:
        if tag == '#EXT-X-DISCONTINUITY':
            assert i == len(parts) and not cut
            cut = True
            continue
        duration = Decimal(re.fullmatch(r'#EXTINF:(\d+\.\d{1,6}),', tag)[1])
        assert 0 < duration < target + Decimal('0.5')
        if cut:
            assert duration == Decimal('3.170') and tails < 2
            tails += 1
            cut = False
        else:
            assert i < len(parts)
            text = parts[i].replace('\r\n', '\n').rstrip('\n')
            assert '\r' not in text and '\0' not in text
            blocks = re.split(r'\n{2,}', text)
            assert blocks[0] == header, (slug, i)
            for block in blocks[1:]:
                lines = block.split('\n')
                # An optional cue identifier belongs to the block, as do settings and payload.
                index = 0 if '-->' in lines[0] else 1
                assert len(lines) > index + 1 and block.count('-->') == 1, (slug, i)
                match = timing.fullmatch(lines[index])
                assert match, (slug, i)
                start, end = map(ms, match.groups())
                assert start < end and start < (elapsed+duration)*1000+2 and end > elapsed*1000-2, (slug, i)
                unique[block] = (start, end)
            i += 1
        elapsed += duration
    assert i == len(parts) and (not tails if v3 else tails in (1, 2)) and not cut and unique
    assert max(end for _, end in unique.values()) <= elapsed * 1000
    # Times are already absolute. Stable sorting preserves simultaneous distinct cues.
    ordered = sorted(unique, key=lambda block: unique[block][0])
    body = HEADER + '\n\n'.join(ordered).replace('\n', '\r\n') + '\r\n\r\n'
    playlist = '\n'.join([
        '#EXTM3U', '#EXT-X-VERSION:7', f'#EXT-X-TARGETDURATION:{ceil(elapsed)}',
        '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-MEDIA-SEQUENCE:0', f'#EXTINF:{elapsed},',
        f'{BASE}{slug}/full.webvtt?rev={REV}', '#EXT-X-ENDLIST', '',
    ])
    return playlist, body


def responder(root, suffix, data, mime):
    """Serve precomputed bodies under the current revision."""
    return """(function () {
'use strict';
const root = '%s';
const suffix = '%s';
const rev = '%s';
const table = %s;

function lookup(url) {
  if ($request.method !== 'GET' || !url.startsWith(root) || url.includes('#')) return null;
  const at = url.indexOf('?');
  if (at < 0 || !url.endsWith(suffix, at)) return null;
  if (url.slice(at + 1) !== 'rev=' + rev) {
    const versions = new URL(url).searchParams.getAll('rev');
    if (versions.length !== 1 || versions[0] !== rev) return null;
  }
  const key = url.slice(root.length, at - suffix.length);
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
}

const body = lookup($request.url || '');
$done({response: {
  status: body ? 200 : 404,
  headers: {'Content-Type': '%s', 'Cache-Control': 'private, no-store'},
  body: body || ''
}});
})();
""" % (root, suffix, REV, json.dumps(data, ensure_ascii=False, separators=(',', ':')), mime)


def build(inputs, out):
    if not __debug__:
        raise RuntimeError('Validation requires normal Python mode')
    sys.path.insert(0, str(ROOT))
    from tools.layout.preflight import issues
    assets, purchases, playlists, captions = {}, {}, {}, {}
    records = movie_catalog(inputs)
    if not records:
        raise ValueError('No movie configurations found')
    for folder in sorted(inputs.glob('*/config.json')):
        slug = movie_slug(folder)
        path = folder.parent / 'input.json'
        spec, cfg = records[slug]
        if cfg.get('enabled') is not True or issues(cfg):
            raise ValueError('Review required: ' + slug)
        film = read_film(path, spec)
        assert slug not in assets
        purchase = film['program']+':'+film['asset']
        assert purchase not in purchases
        parts = film['captions']
        playlists[slug], body = timeline(film['timeline'], parts, slug)
        name = f'{slug}.caption.js'
        captions[name] = responder(BASE, '/full.webvtt', {slug: body}, 'text/vtt; charset=utf-8')
        purchases[purchase] = slug
        assets[slug] = film['asset']
        print(slug, len(parts), 'segments,', body.count('-->'), 'unique cues')
    catalog = json.dumps(dict(purchases=purchases, assets=assets), separators=(',', ':'))
    template = (HERE/'master.in').read_text(encoding='utf-8-sig')
    prefix = 'https://preview.invalid/'
    hls = r'https:\/\/hls-amt\.itunes\.apple\.com\/'
    slugs = '(?:'+'|'.join(assets)+')'
    rules = [
        ('UTS.response', r'^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\/', 'master.js', 30),
        ('Master.request', rf'^{hls}__apple_movie_master\/{slugs}\/index\.m3u8(?:\?.*)?$', 'master.js', 30),
        ('Playlist.request', rf'^{hls}__apple_movie_zh\/{slugs}\/index\.m3u8\?([^#]+)$', 'playlist.js', 10),
    ]
    module = ['#!name=iTunes 购买版 · 独立简中单段实验', '#!desc='+', '.join(assets), '[Script]']
    for label, pattern, script, timeout in rules:
        response = label.endswith('.response')
        kind = 'response' if response else 'request'
        body = '1,max-size=4194304' if response else '0'
        module.append(f'iTunes.Movie.zh-Hans.Independent.{label} = type=http-{kind},engine=webview,'
                      f'pattern={pattern},requires-body={body},timeout={timeout},script-path={prefix}{script}')
    for slug, script in zip(assets, captions, strict=True):
        module.append(f'iTunes.Movie.{slug}.zh-Hans.Independent.Caption.request = type=http-request,engine=webview,'
                      rf'pattern=^{hls}__apple_movie_zh\/{slug}\/full\.webvtt\?[^#]+$'
                      f',requires-body=0,timeout=15,script-path={prefix}{script}')
    module += ['[MITM]', 'hostname = %APPEND% uts-api.itunes.apple.com, hls-amt.itunes.apple.com', '']
    files = {
        **captions,
        'master.js': template.replace('__FILMS__', catalog).replace('__REV__', REV),
        'playlist.js': responder(BASE, '/index.m3u8', playlists, 'application/vnd.apple.mpegurl'),
        MODULE: '\n'.join(module),
    }
    out.mkdir(parents=True, exist_ok=False)
    for name, content in files.items():
        (out/name).write_bytes(content.encode('utf-8'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Local independent preview only')
    parser.add_argument('--inputs', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    build(args.inputs, args.out)
