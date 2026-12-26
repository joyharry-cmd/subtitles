// Built locally by build.cjs. Edit src/ and coco.json instead.
(function () {
  'use strict';
const REV = "coco-d2", CAPTIONS = "https://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/";
const MASTER = "https://hls-amt.itunes.apple.com/__apple_movie_master/2017-coco/";
const MOVIE = {"slug":"2017-coco","asset":"1307301491","program":"1362880914","revision":"coco-d2","storeKey":"Coco.Store.D2.routes","ttlMs":10800000,"refreshMs":60000,"maxBody":4194304,"maxDistinct":48,"maxRoutes":64,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh","targetDuration":601,"durations":[{"count":1,"seconds":"120.00000"},{"count":93,"seconds":"60.00000"},{"count":1,"seconds":"601.47800"},{"count":1,"seconds":"3.17000","discontinuity":true,"empty":true}],"captionRevision":"coco-d1"}};
const url = $request.url || '';
let completed = false;
function log(event, fields) {
try {
console.log('[Coco.Direct] ' + JSON.stringify({event, v: REV, ...fields}));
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
send(status, 'Coco D2 unavailable. Disable the experimental module.');
}
function validRevision(query) {
const fields = query.split('&');
let seen = false;
for (const field of fields) {
if (!field.startsWith('rev=')) continue;
if (seen || field !== 'rev=' + REV) return false;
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
function readRoutes(now) {
const stored = JSON.parse($persistentStore.read(MOVIE.storeKey) || '[]');
if (!Array.isArray(stored) || stored.length > MOVIE.maxRoutes) throw Error();
const rows = stored.filter(row =>
row && typeof row.ts === 'number' && row.ts <= now && now - row.ts < MOVIE.ttlMs &&
typeof row.id === 'string' && validId.test(row.id) && typeof row.src === 'string' &&
row.src.length <= 16384 && purchase.test(row.src)
);
return {rows, dirty: stored.length !== rows.length};
}
function resolveRoute(id) {
const {rows, dirty} = readRoutes(Date.now());
if (dirty) saveRoutes(rows);
const row = rows.find(item => item.id === id);
if (!row) return null;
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
function trackLine(pathway, group) {
const t = MOVIE.track;
return '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + group + '",LANGUAGE="' + t.language +
'",NAME="' + t.label + '",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="' + t.assocLanguage +
'",STABLE-RENDITION-ID="' + MOVIE.slug + '-zh-hans-' + REV +
'",PATHWAY-ID="' + pathway + '",URI="' + CAPTIONS + 'index.m3u8?rev=' + REV + '"';
}
function injectMaster(body, source) {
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
return trackLine(path, group);
});
for (const {i, path} of missing) lines[i] += ',SUBTITLES="' + groups[path] + '"';
lines.splice(at, 0, ...additions);
return {body: lines.join(eol), added: additions.length, variants};
}
function handleMaster(query) {
log('bridge_hit');
const q = queryParams(query);
if (!q || q.rev !== REV || !validId.test(q.src || '')) return fail('invalid_reference', 400);
const route = resolveRoute(q.src);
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
const result = injectMaster(body, source);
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
'<h2>Coco D2</h2><p>请先退出 Apple TV。清除后关闭 D2，避免生成新映射。</p>' +
'<form method="post" action="' + page + '/' + nonce + '"><button>清除 D2 映射</button></form>',
'text/html; charset=utf-8');
}
const nonce = url.slice(page.length + 1);
if ($request.method !== 'POST' || !url.startsWith(page + '/') ||
!validId.test(nonce) || nonce !== $persistentStore.read(key)) return send(403, 'Invalid request.');
saveRoutes([]);
$persistentStore.write('', key);
log('cleared');
return send(200, 'D2 本机映射已清除。请关闭 D2 模块。');
}
function handlePlaylist() {
const parts = url.slice(CAPTIONS.length).split('?');
if ($request.method !== 'GET' || parts.length !== 2 || parts[0] !== 'index.m3u8' ||
!validRevision(parts[1])) return send(400, 'Invalid revision.');
let body = '#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:' + MOVIE.track.targetDuration +
'\n#EXT-X-PLAYLIST-TYPE:VOD\n';
let index = 0;
const start = CAPTIONS + 'coco-';
const suffix = '.webvtt?rev=' + MOVIE.track.captionRevision;
for (const block of MOVIE.track.durations) {
if (block.discontinuity) body += '#EXT-X-DISCONTINUITY\n';
const inf = '#EXTINF:' + block.seconds + ',\t\n' + start;
for (let j = 0; j < block.count; j++) {
body += inf + index++ + suffix + '\n';
}
}
body += '#EXT-X-ENDLIST\n';
log('zh_playlist', {n:index});
return send(200, body, 'application/vnd.apple.mpegurl');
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
