'use strict';
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const vm = require('node:vm');
const {performance} = require('node:perf_hooks');
process.chdir(__dirname);

const git = (ref, file) => cp.execFileSync('git', ['show', ref + ':' + file], {encoding: 'utf8'});
// Segmented stateless scripts referenced by 281936a.
const pinned = 'f7413e4f318fff90099271b754c7f36508822268';
const base = 'independent/v2/dist/';
if (process.argv[2] === '--pass') {
  const [, , , slug, mode] = process.argv;
  const read = file => mode === 'Segmented' ? git(pinned, base + file) : fs.readFileSync('dist/' + file, 'utf8');
  const rev = mode === 'Segmented' ? 'itunes-zh-u2' : 'itunes-zh-full1';
  const url = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/' + slug + '/index.m3u8?rev=' + rev;
  const playlist = new vm.Script(read('playlist.js'));
  const caption = new vm.Script(read(slug + '.caption.js'));
  const request = {method: 'GET'};
  let body;
  const context = vm.createContext({URL, $request: request, $done: result => {
    assert.equal(result.response.status, 200);
    body = result.response.body;
  }});
  function serve(script, address) {
    request.url = address;
    script.runInContext(context);
    return body;
  }
  const links = serve(playlist, url).split('\n').filter(line => line.startsWith('https://'));
  const sizes = links.map(link => Buffer.byteLength(serve(caption, link)));
  function pass() {
    serve(playlist, url);
    for (const link of links) serve(caption, link);
  }
  for (let i = 0; i < 10; i++) pass();
  // Accumulate enough CPU ticks for the short single-file case on Windows.
  const repeats = Math.ceil(100000 / (links.length + 1));
  global.gc();
  const cpu = process.cpuUsage();
  for (let i = 0; i < repeats; i++) pass();
  const used = process.cpuUsage(cpu);
  body = null;
  global.gc();
  const before = process.memoryUsage().heapUsed;
  let peak = before;
  serve(playlist, url);
  for (const link of links) {
    serve(caption, link);
    peak = Math.max(peak, process.memoryUsage().heapUsed);
  }
  console.log(JSON.stringify({slug, mode, repeats, captionCalls: links.length, maxBodyBytes: Math.max(...sizes),
    totalBodyBytes: sizes.reduce((a,b) => a+b), cpuUs: (used.user + used.system) / repeats,
    sampledHeapGrowth: peak - before, processPeakKiB: process.resourceUsage().maxRSS}));
  process.exit(0);
}

const films = fs.readdirSync('.').filter(name => /^\d.*\.json$/.test(name))
  .map(name => JSON.parse(fs.readFileSync(name, 'utf8')));
function version(name, read) {
  return {
    name,
    master: read('master.js'),
    playlist: read('playlist.js'),
    captions: films.map(f => read(f.slug + '.caption.js')),
  };
}
const previous = version('Segmented', file => git(pinned, base + file));
const rebuilt = version('Single', file => fs.readFileSync('dist/' + file, 'utf8'));
const versions = [previous, rebuilt];
const playlistRoot = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/';
const utsUrl = 'https://uts-api.itunes.apple.com/uts/v2/home';

function runner(code, url, response, upstream) {
  const script = new vm.Script(code);
  let result, requestedUrl, requests = 0, stores = 0, completions = 0;
  const context = vm.createContext({
    URL, $request: {url, method: 'GET'}, $response: response,
    $done: value => {
      completions++;
      result = value.response || value;
    },
    $httpClient: {get: (options, callback) => {
      requests++;
      requestedUrl = options.url;
      callback(null, {status: 200}, upstream);
    }},
    $persistentStore: {read: () => { stores++; }, write: () => { stores++; }},
  });
  return {
    run: () => script.runInContext(context),
    check: (expectedUrl, check) => {
      script.runInContext(context);
      assert.equal(completions, 1);
      assert.equal(requests, expectedUrl ? 1 : 0);
      assert.equal(requestedUrl, expectedUrl);
      assert.equal(stores, 0);
      check(result);
      return result;
    },
    counts: operations => {
      assert.equal(completions, operations);
      assert.equal(stores, 0);
      assert.equal(requests, upstream ? operations : 0);
      return [requests / operations, stores / operations];
    },
  };
}

const source = f => 'https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/playlist.m3u8?id=' +
  f.program + '&mainAssetAdamId=' + f.asset + '&test=%2B%26%3D';
const offers = films.map(f => ({hlsUrl: source(f), type: 'buy'}));
const small = JSON.stringify({data: {shelves: [{items: offers}]}});
const filler = Array.from({length: 320}, (_, i) => ({
  hlsUrl: 'https://store.example.invalid/preview/' + i, description: 'a'.repeat(230),
}));
const large = JSON.stringify({data: {shelves: [{items: [...filler, ...offers]}]}});
const other = JSON.stringify({data: {shelves: [{items: filler}]}});
const film = films[0];
const variants = ['ap', 'fa', 'ak'].flatMap(path => {
  const directory = 'test';
  const native = 'https://vod-' + path + '-amt.tv.apple.com/itunes-assets/' +
    directory + '/' + film.segment.slice(0, -1) + '_B3.m3u8';
  return [
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + path + '",LANGUAGE="' + film.language +
      '",PATHWAY-ID="' + path + '",URI="' + native + '"',
    ...Array.from({length: 12}, (_, i) => [
      '#EXT-X-STREAM-INF:BANDWIDTH=' + (i + 1) + ',PATHWAY-ID="' + path + '",SUBTITLES="' + path + '"',
      i % 2 ? 'v' + i + '.m3u8' : 'https://video.example.invalid/' + i + '.m3u8',
    ]).flat(),
  ];
});
const master = ['#EXTM3U', '#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="' + film.asset + '"',
  '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="skd://example/key"', ...variants].join('\n');

const warmup = 150, batches = 31;
const client = '&client=example&supportsInterstitials=YES&useInterstitialForFirstPlaySequenceItem=0';
const measure = [
  {name: 'UTS 3 films', body: small, repeats: 250},
  {name: 'UTS large hit', body: large, repeats: 60},
  {name: 'UTS large miss', body: other, repeats: 100},
  {name: 'Master 36 variants', body: master, repeats: 80},
  {name: 'Master + params', body: master, extra: client, repeats: 80},
  {name: 'Playlist', repeats: 2000},
  {name: 'Playlist + params', extra: client, repeats: 1000},
  {name: 'Caption', repeats: 2000},
  {name: 'Caption + params', extra: client, repeats: 1000},
];
console.log(JSON.stringify({node: process.version, os: os.platform(), cpu: os.cpus()[0].model,
  warmup, batches, fixtures: measure.map(x => ({name: x.name, bytes: Buffer.byteLength(x.body || ''), repeats: x.repeats}))}));
console.log('Version,Master.js bytes,Playlist.js bytes,All captions bytes,Total bytes');
for (const v of versions) {
  const sizes = [Buffer.byteLength(v.master), Buffer.byteLength(v.playlist),
    v.captions.reduce((sum, code) => sum + Buffer.byteLength(code), 0)];
  console.log([v.name, ...sizes, sizes.reduce((a, b) => a + b)].join(','));
}

function workload(v, item) {
  if (item.name.startsWith('UTS')) {
    const run = runner(v.master, utsUrl, {status: 200, body: item.body});
    run.check(undefined, result => {
      if (item.body === other) return assert.equal(result.body, undefined);
      const items = JSON.parse(result.body).data.shelves[0].items;
      assert.equal(items.filter(x => x.hlsUrl.includes('/__apple_movie_master/')).length, films.length);
    });
    return run;
  }
  const routed = runner(v.master, utsUrl, {status: 200, body: small}).check(undefined, () => {});
  const masterUrl = JSON.parse(routed.body).data.shelves[0].items[0].hlsUrl;
  const extra = item.extra || '';
  const run = runner(v.master, masterUrl + extra, undefined, master);
  const origin = source(film) + (extra ? '&useInterstitialForFirstPlaySequenceItem=0' : '');
  const output = run.check(origin, r => {
    assert.equal(r.status, 200);
    assert.equal((r.body.match(/LANGUAGE="zh-Hans"/g) || []).length, 3);
  });
  if (item.name.startsWith('Master')) return run;
  const url = output.body.split('\n').find(l => l.includes('LANGUAGE="zh-Hans"')).match(/URI="([^"]+)"/)[1];
  const playlist = runner(v.playlist, url + extra);
  const list = playlist.check(undefined, r => {
    assert.equal(r.status, 200);
    assert(r.body.endsWith('#EXT-X-ENDLIST\n'));
  });
  if (item.name.startsWith('Playlist')) return playlist;
  const first = list.body.split('\n').find(line => line.startsWith(playlistRoot));
  const caption = runner(v.captions[0], first + extra);
  caption.check(undefined, r => {
    assert.equal(r.status, 200);
    assert(r.body.startsWith('WEBVTT'));
    if (v === previous) assert.equal(r.body, film.captions[0]);
    else assert.equal(first.split('?')[0].split('/').pop(), 'full.webvtt');
  });
  return caption;
}

console.log('Workload,Version,CPU us/op,Median elapsed us/op,p95 elapsed us/op,Origin requests,Store calls');
for (const item of measure) {
  const {repeats} = item;
  const runs = versions.map(v => ({name: v.name, ...workload(v, item), elapsed: [], cpu: 0}));
  for (const r of runs) for (let i = 0; i < warmup; i++) r.run();
  for (let batch = 0; batch < batches; batch++) {
    for (let v = 0; v < runs.length; v++) {
      const r = runs[(batch + v) % runs.length];
      const start = performance.now();
      const cpu = process.cpuUsage();
      for (let i = 0; i < repeats; i++) r.run();
      const used = process.cpuUsage(cpu);
      r.cpu += used.user + used.system;
      r.elapsed.push((performance.now() - start) * 1000 / repeats);
    }
  }
  for (const r of runs) {
    r.elapsed.sort((a, b) => a - b);
    console.log([item.name, r.name, (r.cpu / (batches * repeats)).toFixed(2),
      r.elapsed[Math.floor(batches / 2)].toFixed(2), r.elapsed[Math.ceil(batches * .95) - 1].toFixed(2),
      ...r.counts(1 + warmup + batches * repeats)].join(','));
  }
}

// Compare response bodies against the actual segmented scripts and profile each in a fresh process.
for (const [i, f] of films.entries()) {
  const root = playlistRoot + f.slug + '/';
  function collect(v, rev) {
    const ok = r => assert.equal(r.status, 200);
    const list = runner(v.playlist, root + 'index.m3u8?rev=' + rev).check(undefined, ok).body;
    const links = list.split('\n').filter(line => line.startsWith('https://'));
    if (v === rebuilt) assert.equal(links.length, 1);
    const duration = [...list.matchAll(/^#EXTINF:([0-9.]+),/gm)]
      .reduce((sum, m) => sum + Math.round(Number(m[1])*1e6), 0);
    const cues = links.flatMap(link => runner(v.captions[i], link).check(undefined, ok)
      .body.replaceAll('\r','').trimEnd().split(/\n{2,}/).slice(1));
    return {duration, cues};
  }
  const old = collect(previous, 'itunes-zh-u2');
  const single = collect(rebuilt, 'itunes-zh-full1');
  assert.equal(single.duration, old.duration);
  assert.deepEqual(single.cues, [...new Set(old.cues)]);
  for (const v of versions) {
    const row = cp.execFileSync(process.execPath, ['--expose-gc', __filename, '--pass', f.slug, v.name], {encoding:'utf8'});
    console.log(row.trim());
  }
}
