'use strict';
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const vm = require('node:vm');
const {performance} = require('node:perf_hooks');
process.chdir(__dirname);

const git = (ref, file) => cp.execFileSync('git', ['show', ref + ':' + file], {encoding: 'utf8'});
const pinned = 'c8f3093f3d0764622667d4b58d678d4942bf7839';
const base = 'independent/v2/dist/';
const films = fs.readdirSync('.').filter(name => /^\d.*\.json$/.test(name))
  .map(name => JSON.parse(fs.readFileSync(name, 'utf8')));
const stateless = {
  name: 'Stateless',
  master: git('d3283fe3eb6ebf0f403cce0752bae0a34974f80b', 'movies/itunes_store_master.js'),
  playlist: git('2a3df357d3001ea466581cd3a990317568e00f0e', 'movies/itunes_store_playlist.js'),
};
const v2 = {name: 'V2', master: git(pinned, base + 'master.js'), playlist: git(pinned, base + 'playlist.js')};
const unified = {name: 'Unified', master: fs.readFileSync('dist/master.js', 'utf8'),
  playlist: fs.readFileSync('dist/playlist.js', 'utf8')};
const versions = [stateless, v2, unified];
const playlistRoot = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/';
const utsUrl = 'https://uts-api.itunes.apple.com/uts/v2/home';

function runner(code, url, response, upstream) {
  const script = new vm.Script(code);
  let result, requests = 0, stores = 0;
  const context = vm.createContext({
    URL, $request: {url, method: 'GET'}, $response: response,
    $done: value => { result = value.response || value; },
    $httpClient: {get: (_, callback) => {
      requests++;
      callback(null, {status: 200}, upstream);
    }},
    $persistentStore: {read: () => { stores++; }, write: () => { stores++; }},
  });
  return {
    run: () => script.runInContext(context),
    check: (expectedRequests, check) => {
      requests = stores = 0;
      script.runInContext(context);
      assert.equal(requests, expectedRequests);
      assert.equal(stores, 0);
      check(result);
      return result;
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
  const directory = film.directory || 'test';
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
const measure = [{name: 'UTS 3 films', body: small, repeats: 250}, {name: 'UTS large hit', body: large, repeats: 60},
  {name: 'UTS large miss', body: other, repeats: 100}, {name: 'Master 36 variants', body: master, repeats: 80},
  {name: 'Playlist', repeats: 2000}];
console.log(JSON.stringify({node: process.version, os: os.platform(), cpu: os.cpus()[0].model,
  warmup, batches, fixtures: measure.map(x => ({name: x.name, bytes: Buffer.byteLength(x.body || ''), repeats: x.repeats}))}));
console.log('Version,Master.js bytes,Playlist.js bytes');
for (const v of versions) console.log([v.name, Buffer.byteLength(v.master), Buffer.byteLength(v.playlist)].join(','));

function workload(v, item) {
  if (item.name.startsWith('UTS')) {
    const run = runner(v.master, utsUrl, {status: 200, body: item.body});
    run.check(0, result => {
      if (item.body === other) return assert.equal(result.body, undefined);
      const items = JSON.parse(result.body).data.shelves[0].items;
      assert.equal(items.filter(x => x.hlsUrl.includes('/__apple_movie_master/')).length, films.length);
    });
    return run;
  }
  const routed = runner(v.master, utsUrl, {status: 200, body: small}).check(0, () => {});
  const masterUrl = JSON.parse(routed.body).data.shelves[0].items[0].hlsUrl;
  const run = runner(v.master, masterUrl, undefined, master);
  const output = run.check(1, r => {
    assert.equal(r.status, 200);
    assert.equal((r.body.match(/LANGUAGE="zh-Hans"/g) || []).length, 3);
  });
  if (item.name.startsWith('Master')) return run;
  const url = output.body.split('\n').find(l => l.includes('LANGUAGE="zh-Hans"')).match(/URI="([^"]+)"/)[1];
  const playlist = runner(v.playlist, url);
  playlist.check(0, r => {
    assert.equal(r.status, 200);
    assert(r.body.endsWith('#EXT-X-ENDLIST\n'));
  });
  return playlist;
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
      item.name.startsWith('Master') ? 1 : 0, 0].join(','));
  }
}

// Compare full generated timelines and each served WebVTT to the pinned V2 release.
let numbered = 0, tails = 0;
for (const f of films) {
  const root = playlistRoot + f.slug + '/';
  const list = (v, rev) => runner(v.playlist, root + 'index.m3u8?rev=' + rev).check(0, r => assert.equal(r.status, 200)).body;
  const oldList = list(v2, 'itunes-zh-v2'), newList = list(unified, 'itunes-zh-u1');
  assert.equal(newList.replaceAll('?rev=itunes-zh-u1', '?rev=itunes-zh-v2'), oldList);
  const filename = f.slug + '.caption.js';
  const oldScript = git(pinned, base + filename), newScript = fs.readFileSync('dist/' + filename, 'utf8');
  for (const url of newList.split('\n').filter(line => line.startsWith('https://'))) {
    const caption = (code, uri) => runner(code, uri).check(0, r => assert.equal(r.status, 200)).body;
    assert.equal(caption(newScript, url), caption(oldScript, url.replace('itunes-zh-u1', 'itunes-zh-v2')));
    if (url.includes('/empty.webvtt')) tails++;
    else numbered++;
  }
}
console.log('Compared to pinned V2: ' + numbered + ' numbered segments and ' + tails + ' tail entries.');
