// Built locally by build.cjs. Edit src/ and coco.json instead.
(function () {
  'use strict';
const REV = "coco-d2", CAPTIONS = "https://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/";
const MASTER = "https://hls-amt.itunes.apple.com/__apple_movie_master/2017-coco/";
const MOVIE = {"slug":"2017-coco","asset":"1307301491","program":"1362880914","revision":"coco-d2","storeKey":"Coco.Store.D2.routes","ttlMs":10800000,"refreshMs":60000,"maxBody":4194304,"maxDistinct":48,"maxRoutes":64,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh","targetDuration":601,"durations":[{"count":1,"seconds":"120.00000"},{"count":93,"seconds":"60.00000"},{"count":1,"seconds":"601.47800"},{"count":1,"seconds":"3.17000","discontinuity":true,"empty":true}],"captionRevision":"coco-d1"}};
const RELEASE = 'coco-d2.1', LEGACY = 'coco-d1';
const supported = rev => rev === LEGACY || rev === REV;
const url = $request.url || '';
let completed = false;
function log(event, fields) {

try {
console.log('[Coco.Direct] ' + JSON.stringify({event, v: RELEASE, ...fields}));
} catch (_) {}
}
function done(result) {
if (completed) return;
completed = true;
$done(result);
}
function send(status, body, type = 'text/plain; charset=utf-8') {
done({response: {status, body, headers: {
'Content-Type': type,
'Cache-Control': 'private, no-store',
'Referrer-Policy': 'no-referrer',
'X-Frame-Options': 'DENY',
'X-Content-Type-Options': 'nosniff'
}}});
}
function fail(reason, status = 502) {
log('failed', {reason});
send(status, 'Coco D2.1 unavailable. Disable the experimental module.');
}
function validRevision(query) {
const fields = query.split('&');
let seen = false;
for (const field of fields) {
if (!field.startsWith('rev=')) continue;
if (seen || !supported(field.slice(4))) return false;
seen = true;
}
return seen;
}
const purchase = /^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?(.+)$/;
const validId = /^[a-f0-9]{32}$/;
function queryParams(query) {
const result = Object.create(null);
const pairs = query.split('&');
if (pairs.length > 128) return null;
try {
for (const pair of pairs) {
const at = pair.indexOf('=');
if (at < 1) return null;
const name = decodeURIComponent(pair.slice(0, at));
const value = decodeURIComponent(pair.slice(at + 1));
if (!name || /[\x00-\x1f\x7f]/.test(name + value) || name in result) return null;
result[name] = value;
}
return result;
} catch (_) {
return null;
}
}
function purchaseParams(source) {
if (typeof source !== 'string' || source.length > 16384 || /[\x00-\x20\x7f\\#]/.test(source)) return null;
const match = purchase.exec(source);
if (!match) return null;
const params = queryParams(match[1]);
if (!params || params.id !== MOVIE.program || ('a' in params) === ('mainAssetAdamId' in params)) return null;
return (params.a || params.mainAssetAdamId) === MOVIE.asset ? params : null;
}
function newId() {
const bytes = new Uint8Array(16);
crypto.getRandomValues(bytes);
let id = '';
for (const b of bytes) id += ('0' + b.toString(16)).slice(-2);
if (/^0+$/.test(id)) throw Error();
return id;
}
function saveRoutes(rows) {
const value = JSON.stringify(rows);
if ($persistentStore.write(value, MOVIE.storeKey) !== true ||
$persistentStore.read(MOVIE.storeKey) !== value) throw Error();
}
function readRoutes(now, revision = REV) {
if (!supported(revision)) throw Error();
const key = revision === LEGACY ? 'Coco.Store.D1.routes' : MOVIE.storeKey;
const stored = JSON.parse($persistentStore.read(key) || '[]');
if (!Array.isArray(stored) || stored.length > MOVIE.maxRoutes) throw Error();
const rows = stored.filter(row =>
row && typeof row.ts === 'number' && row.ts <= now && now - row.ts < MOVIE.ttlMs &&
typeof row.id === 'string' && validId.test(row.id) && typeof row.src === 'string' &&
row.src.length <= 16384 && purchase.test(row.src)
);
return {rows, dirty: stored.length !== rows.length};
}
function resolveRoute(id, revision) {
const {rows, dirty} = readRoutes(Date.now(), revision);
if (dirty && revision === REV) saveRoutes(rows);
const exact = rows.filter(item => item.id === id);
if (exact.length !== 1) return null;
const row = exact[0];
const params = purchaseParams(row.src);
return params ? {source: row.src, params} : null;
}
function bindRoutes(matches) {
const now = Date.now();
let {rows, dirty} = readRoutes(now);
const bySource = new Map(rows.map(row => [row.src, row]));
const used = new Set(rows.map(row => row.id));
for (const [src, item] of matches) {
let entry = bySource.get(src);
if (!entry) {
if (rows.length >= MOVIE.maxRoutes) return false;
const id = newId();
if (used.has(id)) throw Error();
used.add(id);
entry = {id, src, ts: now};
rows.push(entry);
dirty = true;
} else if (now - entry.ts >= MOVIE.refreshMs) {
entry.ts = now;
dirty = true;
}
item.replacement = JSON.stringify(MASTER + 'index.m3u8?rev=' + REV + '&src=' + entry.id);
}
if (dirty) saveRoutes(rows);
return true;
}
function offers(text) {
const field = /[,{]\s*"hlsUrl"\s*:\s*("(?:[^"\\]|\\.)*")/g;
const unique = new Map();
const edits = [];
let personal = 0;
let hit;
while ((hit = field.exec(text))) {
const literal = hit[1];
if (!literal.includes(MOVIE.program) && !literal.includes('%') && !literal.includes('\\u')) continue;
const src = JSON.parse(literal);
let item = unique.get(src);
if (!item) {
const params = purchaseParams(src);
if (!params) continue;
if (unique.size >= MOVIE.maxDistinct) return null;
item = {personal: !!params.dsid};
unique.set(src, item);
}
if (item.personal) personal++;
edits.push({start: field.lastIndex - literal.length, end: field.lastIndex, item});
}
return {unique, edits, personal};
}
function handleUTS() {
if (typeof $response === 'undefined' || !$response ||
Number($response.status || $response.statusCode) !== 200) return done({});
const text = $response.body;
if (typeof text !== 'string' || text.length > MOVIE.maxBody ||
!text.includes(MOVIE.program) || !text.includes('"hlsUrl"')) return done({});
const plan = offers(text);
if (!plan) { log('capacity'); return done({}); }
const {unique, edits, personal} = plan;
if (!edits.length) return done({});
JSON.parse(text);
if (!bindRoutes(unique)) { log('capacity'); return done({}); }
const chunks = [];
let pos = 0;
for (const {start, end, item} of edits) {
chunks.push(text.slice(pos, start), item.replacement);
pos = end;
}
chunks.push(text.slice(pos));
log('rewritten', {fields: edits.length, distinct: unique.size, personal});
return done({body: chunks.join('')});
}
const pathwayAttr = /[:,]PATHWAY-ID="([^"]*)"/;
const subtitleAttr = /[:,]SUBTITLES="([^"]*)"/;
const groupAttr = /[:,]GROUP-ID="([^"]*)"/;
const langAttr = /[:,]LANGUAGE="([^"]*)"/;
const dataIdAttr = /[:,]DATA-ID="([^"]*)"/;
const valueAttr = /[:,]VALUE="([^"]*)"/;
function attr(line, expression) {
const match = expression.exec(line);
return match ? match[1] : '';
}
function absolute(ref, source) {
if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref)) return ref;
if (!ref || /[\\\x00-\x20]/.test(ref)) throw Error();
const result = new URL(ref, source);
if (result.protocol !== 'https:') throw Error();
return result.href;
}
function trackLine(pathway, group, wire) {
const t = MOVIE.track;
return '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + group + '",LANGUAGE="' + t.language +
'",NAME="' + t.label + '",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="' + t.assocLanguage +
'",STABLE-RENDITION-ID="' + MOVIE.slug + '-zh-hans-' + wire +
'",PATHWAY-ID="' + pathway + '",URI="' + CAPTIONS + 'index.m3u8?rev=' + wire + '"';
}
function injectMaster(body, source, wire) {
if (typeof body !== 'string' || body.length > MOVIE.maxBody || !/^#EXTM3U\r?\n/.test(body) ||
/^#EXTINF:/m.test(body) || body.includes('\x00')) throw Error();
const eol = body.includes('\r\n') ? '\r\n' : '\n';
const lines = body.split(/\r?\n/);
const groups = Object.create(null), subPaths = Object.create(null);
const missing = [], paths = MOVIE.pathways;
let features = 0, variants = 0, at = -1, existing = false;
for (let i = 0; i < lines.length; i++) {
const line = lines[i];
if (!line) continue;
if (line[0] !== '#') {
if (!line.startsWith('https://')) lines[i] = absolute(line, source);
continue;
}
if (line.includes('URI="')) {
lines[i] = line.replace(/([A-Z0-9-]*URI)="([^"]*)"/g, (all, key, value) =>
value.startsWith('https://') ? all : key + '="' + absolute(value, source) + '"');
}
if (line.startsWith('#EXT-X-STREAM-INF:')) {
if (at < 0) at = i;
if (!lines[i+1] || lines[i+1][0] === '#') throw Error();
variants++;
const path = attr(line, pathwayAttr), group = attr(line, subtitleAttr);
if (!paths.includes(path)) throw Error();
if (!group) { missing.push({i, path}); continue; }
if (groups[path] && groups[path] !== group) throw Error();
groups[path] = group;
} else if (line.startsWith('#EXT-X-MEDIA:') && /[:,]TYPE=SUBTITLES(?:,|$)/.test(line)) {
if (at < 0) at = i;
if (attr(line, langAttr).toLowerCase() === MOVIE.track.language.toLowerCase()) existing = true;
const group = attr(line, groupAttr), path = attr(line, pathwayAttr);
if (path && !paths.includes(path)) throw Error();
if (subPaths[group] && path && subPaths[group] !== path) throw Error();
subPaths[group] = path || subPaths[group] || '*';
} else if (line.startsWith('#EXT-X-SESSION-DATA:') &&
attr(line, dataIdAttr) === 'com.apple.hls.feature.adam-id') {
if (attr(line, valueAttr) !== MOVIE.asset) throw Error();
features++;
}
}
if (features !== 1 || !variants) throw Error();
if (existing) return {body: lines.join(eol), added: 0, variants};
const used = new Set();
const additions = paths.map(path => {
const named = groups[path];
if (!named && !missing.some(m => m.path === path)) throw Error();
if (named && subPaths[named] !== '*' && subPaths[named] !== path) throw Error();
const group = named || 'subtitles_vod-' + path + '-amt.tv.apple.com';
if (used.has(group) || /[\x00-\x1f"]/.test(group)) throw Error();
used.add(group);
groups[path] = group;
return trackLine(path, group, wire);
});
for (const {i, path} of missing) lines[i] += ',SUBTITLES="' + groups[path] + '"';
lines.splice(at, 0, ...additions);
return {body: lines.join(eol), added: additions.length, variants};
}
function handleMaster(query) {
const q = queryParams(query);
log('bridge_hit', {wire: !q || !supported(q.rev) ? 0 : q.rev === LEGACY ? 1 : 2});
if (!q || !supported(q.rev) || !validId.test(q.src || '')) return fail('invalid_reference', 400);
const route = resolveRoute(q.src, q.rev);
if (!route) return fail('missing_mapping', 410);
let source = route.source;
for (const key of ['supportsInterstitials','useInterstitialForFirstPlaySequenceItem']) {
if (!(key in route.params) && key in q && /^(?:true|false|0|1)$/.test(q[key])) {
source += '&' + key + '=' + q[key];
}
}
const headers = {Accept:'application/vnd.apple.mpegurl', 'Accept-Encoding':'identity'};
const incoming = $request.headers || {};
for (const key of Object.keys(incoming)) {
if (/^(user-agent|accept-language)$/i.test(key) && typeof incoming[key] === 'string' && !/[\r\n]/.test(incoming[key]))
headers[key] = incoming[key];
}
let timer;
function finish(error, response, body) {
if (completed) return;
if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
const status = Number(response && (response.status || response.statusCode));
log('upstream', {status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0});
if (error || status !== 200) return fail(error ? 'network' : 'upstream_status');
try {
const result = injectMaster(body, source, q.rev);
log('master', {variants: result.variants, added: result.added});
return send(200, result.body, 'application/vnd.apple.mpegurl');
} catch (_) {
return fail('master_check');
}
}
if (typeof setTimeout === 'function') {
timer = setTimeout(() => { if (!completed) fail('timeout', 504); }, 15000);
}
try {
$httpClient.get({url:source, headers, timeout:10000, 'auto-redirect':false}, finish);
} catch (_) {
finish(true);
}
}
function cleanup() {
const key = MOVIE.storeKey + '.form';
const page = MASTER + 'clear';
if (url === page && $request.method === 'GET') {
const nonce = newId();
if (!$persistentStore.write(nonce, key)) throw Error();
return send(200, '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
'<h2>Coco D2.1</h2><p>请先退出 Apple TV。此操作会清除 D2 和 D2.1 共用的映射，不会清除 D1。</p>' +
'<form method="post" action="' + page + '/' + nonce + '"><button>清除 D2 / D2.1 映射</button></form>',
'text/html; charset=utf-8');
}
const nonce = url.slice(page.length + 1);
if ($request.method !== 'POST' || !url.startsWith(page + '/') ||
!validId.test(nonce) || nonce !== $persistentStore.read(key)) return send(403, 'Invalid request.');
saveRoutes([]);
$persistentStore.write('', key);
log('cleared');
return send(200, '已清除 D2 及 D2.1 的本机映射。请关闭 D2.1 模块。');
}
function handlePlaylist() {
const parts = url.slice(CAPTIONS.length).split('?');
if ($request.method !== 'GET' || parts.length !== 2 || parts[0] !== 'index.m3u8' ||
!validRevision(parts[1])) return fail('playlist_revision', 400);
log("zh_playlist", {n:96,wire:parts[1].split("&").includes("rev="+LEGACY)?1:2});
return send(200,"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:601\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:120.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-0.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-1.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-2.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-3.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-4.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-5.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-6.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-7.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-8.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-9.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-10.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-11.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-12.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-13.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-14.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-15.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-16.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-17.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-18.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-19.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-20.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-21.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-22.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-23.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-24.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-25.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-26.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-27.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-28.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-29.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-30.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-31.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-32.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-33.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-34.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-35.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-36.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-37.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-38.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-39.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-40.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-41.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-42.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-43.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-44.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-45.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-46.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-47.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-48.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-49.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-50.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-51.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-52.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-53.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-54.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-55.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-56.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-57.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-58.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-59.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-60.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-61.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-62.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-63.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-64.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-65.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-66.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-67.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-68.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-69.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-70.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-71.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-72.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-73.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-74.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-75.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-76.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-77.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-78.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-79.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-80.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-81.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-82.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-83.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-84.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-85.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-86.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-87.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-88.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-89.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-90.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-91.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-92.webvtt?rev=coco-d1\n#EXTINF:60.00000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-93.webvtt?rev=coco-d1\n#EXTINF:601.47800,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-94.webvtt?rev=coco-d1\n#EXT-X-DISCONTINUITY\n#EXTINF:3.17000,\t\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/coco-95.webvtt?rev=coco-d1\n#EXT-X-ENDLIST\n","application/vnd.apple.mpegurl");
}
const markers = ['home','rewritten','bridge_hit','upstream','master','zh_playlist','failure'];
const labels = ['首页、待播或详情响应','改写正片报价','收到主清单请求','取回上游清单','主清单处理','中文清单请求','最近异常'];
const errors = ['unknown','invalid_reference','missing_mapping','network','upstream_status',
'master_check','timeout','request','runtime','playlist_revision','capacity','unchanged'];
const explanations = ['其他','版本或代号不符','找不到有效映射','上游网络错误','上游状态异常',
'主清单校验未通过','超时','请求格式异常','运行环境异常','中文清单版本不符','映射已满','报价未改写，检查存储或响应'];
const reportKey = 'Coco.Store.D21.result.';
function number(x) { return Number.isInteger(x) && x >= 0 && x <= 100000 ? x : 0; }
function observe(event, info) {
try {
if (event === 'cleared') {
for (const key of markers) $persistentStore.write('', reportKey + key);
return;
}
const bad = event === 'failed' || event === 'capacity' || event === 'unchanged';
const key = bad ? 'failure' : event;
if (!markers.includes(key)) return;
const code = bad ? errors.indexOf(info.reason && event === 'failed' ? info.reason : event) : 0;
const row = [Date.now(),number(info.status),number(info.fields),number(info.wire),
number(info.variants),number(info.added),number(code)];
$persistentStore.write(JSON.stringify(row),reportKey + key);
} catch (_) { /* Diagnostics cannot block playback. */ }
}
function details(key, values) {
const [status, fields, wire, variants, added, error] = values;
switch (key) {
case 'rewritten': return fields + ' 个字段';
case 'bridge_hit':
case 'zh_playlist': return wire === 1 ? 'D1 地址' : wire === 2 ? 'D2 地址' : '版本未知';
case 'home':
case 'upstream': return status ? 'HTTP ' + status : '未取得状态码';
case 'master': return variants + ' 个变体，新增 ' + added + ' 条声明';
case 'failure': return explanations[error] || explanations[0];
default: return '';
}
}
function report() {
const now = Date.now();
const history = [];
let unavailable = false;
for (let i=0; i<markers.length; i++) {
const key = markers[i];
try {
const raw = $persistentStore.read(reportKey + key);
if (!raw) continue;
const row = JSON.parse(raw);
if (!Array.isArray(row) || row.length !== 7 || !Number.isSafeInteger(row[0])) continue;
const age = now - row[0];
if (age < 0 || age > 15 * 60 * 1000) continue;
const value = details(key,row.slice(1).map(number));
history.push({age, i, value});
} catch (_) { unavailable=true; }
}
history.sort((a,b) => b.age-a.age || a.i-b.i);
const list = history.map(x => '<li><b>' + labels[x.i] + '</b> · ' + x.value +
'<br><small>' + Math.floor(x.age/1000) + ' 秒前</small></li>').join('');
function count(rev) {
try { return readRoutes(now,rev).rows.length; } catch (_) { return '不可读'; }
}
const available = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function';
const message = unavailable ? '部分状态不可读。' : list ? '' : '尚未记录到本版的相关事件。';
const body = '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
'<meta name="viewport" content="width=device-width,initial-scale=1"><title>Coco D2.1</title>' +
'<style>body{margin:22px auto;padding:0 18px;max-width:34em;font:16px/1.48 system-ui;color:#173146}' +
'li{padding:9px 0;border-bottom:1px solid #dae3e8}small{color:#516579}ul{list-style:none;padding:0}</style>' +
'<h2>Coco D2.1 · 本机状态</h2><p>最近 15 分钟，每步只显示最后一次。'+message+'</p>' +
'<ul>' + list + '</ul><p>有效映射　D1 ' + count(LEGACY) + '　D2 ' + count(REV) + '</p>' +
'<p>本机代号生成接口' + (available?'可用':'不可用') + '。</p><a href="status">刷新状态</a>' +
'<p><small>映射数量不能证明实际使用。多个请求可能属于不同播放或预载。此页不清除映射。</small></p></html>';
return send(200,body,'text/html; charset=utf-8');
}
const isUTS = /^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url);
try {
if (isUTS) return handleUTS();
if (url.startsWith(CAPTIONS + 'index.m3u8')) return handlePlaylist();

if (url.startsWith(MASTER + 'clear')) return cleanup();
const path = MASTER + 'index.m3u8?';
if (url.startsWith(path) && $request.method === 'GET') return handleMaster(url.slice(path.length));
if (url.startsWith(MASTER)) return fail('request', 400);
return done({});
} catch (_) {
if (isUTS) {
log('unchanged', {reason:'json_or_storage'});
return done({});
}
return fail('runtime');
}
})();
