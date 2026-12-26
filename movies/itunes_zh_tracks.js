(function(){
// Generated bundle receives FILMS, request, and the HTTP adapter.
const captionHost='https://hls-amt.itunes.apple.com';
function nativeText(body, donor, film, captionRoot) {
  if(typeof body!=='string'||body.length>262144)throw Error('playlist size');
  const lines=body.trim().split(/\r?\n/).map(s=>s.trim());
  if(lines[0]!=='#EXTM3U'||lines.at(-1)!=='#EXT-X-ENDLIST')throw Error('not VOD');
  if(film.timeline&&JSON.stringify(lines.filter(s=>s.startsWith('#')))!==JSON.stringify(film.timeline))
    throw Error('edition timeline mismatch');
  let index=0, tails=0, elapsed=0, duration=null, cut=false;
  const result=[];
  for(const line of lines){
    if(!line)continue;
    if(line.startsWith('#')){
      if(!/^#(?:EXTM3U$|EXTINF:|EXT-X-(?:VERSION:|TARGETDURATION:|PLAYLIST-TYPE:VOD$|MEDIA-SEQUENCE:0$|DISCONTINUITY$|ENDLIST$))/.test(line))throw Error('unsupported subtitle tag');
      if(line==='#EXT-X-DISCONTINUITY')cut=true;
      if(line.startsWith('#EXTINF:')){
        if(duration!==null||!/^#EXTINF:\d+(?:\.\d+)?,/.test(line))throw Error('duration tag');
        duration=Math.round(Number(line.slice(8).split(',')[0])*1000);
      }
      result.push(line);continue;
    }
    const item=new URL(line,donor), base=new URL(donor);
    if(item.origin!==base.origin||duration===null||duration<=0||duration>1800000)throw Error('segment origin or duration');
    const expected='/itunes-assets/'+film.directory+'/'+film.segment;
    if(index<film.windows.length){
      if(cut||item.pathname!==expected+index+'.webvtt')throw Error('segment identity');
      const bounds=film.windows[index];
      if(bounds&&(bounds[0]>=elapsed+duration+2||bounds[1]<=elapsed-2))throw Error('cue outside segment');
      result.push(captionRoot+index+'.webvtt?rev=coco-d2');
      index++;
    }else{
      if(!cut||tails>=2||item.pathname.slice(0,item.pathname.lastIndexOf('/')+1)!==expected.slice(0,expected.lastIndexOf('/')+1)||
          item.pathname.split('/').pop()!=='empty.webvtt'||duration!==3170)throw Error('unknown tail');
      result.push(captionRoot+'empty.webvtt?rev=coco-d2');tails++;
    }
    elapsed+=duration;duration=null;cut=false;
  }
  if(duration!==null||cut||index!==film.windows.length||!lines.includes('#EXT-X-PLAYLIST-TYPE:VOD'))throw Error('incomplete timeline');
  return result.join('\n')+'\n';
}
function donorFrom(master, film) {
  if(typeof master!=='string'||master.length>4194304)return null;
  for(const line of master.split(/\r?\n/)){
    if(!line.startsWith('#EXT-X-MEDIA:TYPE=SUBTITLES,')||!line.includes('LANGUAGE="'+film.language+'"')||line.includes('FORCED=YES'))continue;
    const uri=/\bURI="([^"]+)"/.exec(line)?.[1];
    if(!uri)continue;
    try{
      const u=new URL(uri);
      if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/^vod-(ap|fa|ak)-amt\.tv\.apple\.com$/.test(u.hostname)&&
          u.pathname.startsWith('/itunes-assets/'+film.directory+'/'+film.segment.slice(0,-1)+'_B')&&
          /_B\d+\.m3u8$/.test(u.pathname))return uri;
    }catch(_){}
  }
  return null;
}
function spanMaster(body, source) {
  const absolute=value=>/^[a-z][a-z0-9+.-]*:/i.test(value)?value:new URL(value,source).href;
  return body.split(/\r?\n/).map(line=>!line?line:line[0]!=='#'?absolute(line):
    line.replace(/([A-Z0-9-]*URI)="([^"]*)"/g,(_,key,value)=>key+'="'+absolute(value)+'"')).join('\n');
}

function runMovie(FILM, $response, $done) {
  'use strict';
const REV="coco-d2", CAPTIONS="https://hls-amt.itunes.apple.com/__apple_movie_zh/"+FILM.slug+"/";
const MASTER="https://hls-amt.itunes.apple.com/__apple_movie_master/"+FILM.slug+"/";
const MOVIE=Object.assign({"slug":"2017-coco","asset":"1307301491","program":"1362880914","revision":"coco-d2","storeKey":"Coco.Store.D2.routes","ttlMs":10800000,"refreshMs":60000,"maxBody":4194304,"maxDistinct":48,"maxRoutes":64,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh","targetDuration":601,"durations":[{"count":1,"seconds":"120.00000"},{"count":93,"seconds":"60.00000"},{"count":1,"seconds":"601.47800"},{"count":1,"seconds":"3.17000","discontinuity":true,"empty":true}],"captionRevision":"coco-d1"}},FILM,{storeKey:FILM.slug==="2017-coco"?"Coco.Store.D2.routes":"Store.Tracks."+FILM.slug});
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
if (!supported(revision) || (revision===LEGACY && FILM.slug!=="2017-coco")) throw Error();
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
function injectMaster(body, source, wire, indexSuffix="") {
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
return trackLine(path, group, wire).replace(/"$/, indexSuffix+'"');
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
if(FILM.slug!=="2017-coco"){
 const fallback=()=>send(200,spanMaster(body,source),'application/vnd.apple.mpegurl');
 const donor=donorFrom(body,FILM);
 if(!donor)return fallback();
 let nativeTimer;
 if(typeof setTimeout==='function')nativeTimer=setTimeout(()=>{if(!completed)fallback();},6500);
 try{
  return $httpClient.get({url:donor,headers:{Accept:'application/vnd.apple.mpegurl'},timeout:5000,'auto-redirect':false},(err,res,native)=>{
   if(completed)return;
   if(nativeTimer&&typeof clearTimeout==='function')clearTimeout(nativeTimer);
   try{
    if(err||Number(res&&(res.status||res.statusCode))!==200)throw Error();
    const playlist=nativeText(native,donor,FILM,CAPTIONS);
    const result=injectMaster(body,source,q.rev,'&src='+q.src);
    const key=MOVIE.storeKey+'.playlists', now=Date.now();
    const previous=JSON.parse($persistentStore.read(key)||'[]');
    const kept=previous.filter(x=>Array.isArray(x)&&x[0]!==q.src&&now-x[1]<MOVIE.ttlMs).slice(-15);
    const value=JSON.stringify([...kept,[q.src,now,playlist]]);
    if($persistentStore.write(value,key)!==true||$persistentStore.read(key)!==value)throw Error();
    return send(200,result.body,'application/vnd.apple.mpegurl');
   }catch(_){return fallback();}
  });
 }catch(_){if(nativeTimer&&typeof clearTimeout==='function')clearTimeout(nativeTimer);return fallback();}
}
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
if(FILM.slug!=="2017-coco"){
 const query=queryParams(parts[1]);
 if(!query||query.rev!==REV||!validId.test(query.src||'')||!resolveRoute(query.src,REV))
   return send(410,'Missing subtitle timeline');
 const entries=JSON.parse($persistentStore.read(MOVIE.storeKey+'.playlists')||'[]');
 const entry=entries.find(x=>Array.isArray(x)&&x[0]===query.src);
 if(!entry||Date.now()-entry[1]>MOVIE.ttlMs||typeof entry[2]!=='string')return send(410,'Missing subtitle timeline');
 return send(200,entry[2],'application/vnd.apple.mpegurl');
}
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
}
const films=[{"slug":"2017-coco","asset":"1307301491","program":"1362880914","revision":"coco-d2","storeKey":"Coco.Store.D2.routes","ttlMs":10800000,"refreshMs":60000,"maxBody":4194304,"maxDistinct":48,"maxRoutes":64,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh","targetDuration":601,"durations":[{"count":1,"seconds":"120.00000"},{"count":93,"seconds":"60.00000"},{"count":1,"seconds":"601.47800"},{"count":1,"seconds":"3.17000","discontinuity":true,"empty":true}],"captionRevision":"coco-d1"}},{"slug":"2022-the-menu","asset":"1656921428","program":"529868770","language":"fr-CA","directory":"HLSVideo123/v4/dc/43/c0/dc43c079-893a-42d5-1d20-5182f5c87a23","segment":"P529868770_A1656921428_fr-CA_subtitles-","windows":[[59850,43310],[119670,63070],[181800,124290],[243320,184760],[307470,244130],[369070,308820],[429630,370360],[489820,430750],[550630,490990],[613070,551590],[673790,614190],[742530,675170],[804050,744110],[864690,805970],[945150,867320],[1005540,945980],[1067310,1008420],[1129500,1069570],[1191690,1130920],[1253830,1192690],[1314230,1255960],[1376250,1315310],[1436430,1377660],[1497280,1440140],[1558510,1499120],[1619570,1560470],[1684970,1621530],[1747490,1686600],[1808050,1749160],[1870200,1811640],[1933930,1873040],[1995450,1936640],[2055840,1997030],[2117400,2057050],[2195770,2119320],[2255630,2197110],[2327360,2260880],[2389180,2328530],[2450570,2390050],[2511260,2451780],[2572110,2512720],[2633590,2573110],[2696360,2635130],[2764720,2697360],[2826610,2767180],[2887550,2827610],[2949900,2889550],[3010050,2950900],[3071230,3013970],[3130630,3073740],[3195520,3136670],[3257170,3196610],[3318190,3258500],[3379290,3319400],[3441350,3383130],[3501660,3442560],[3562220,3503500],[3623450,3565520],[3685910,3625220],[3746450,3688700],[3806340,3748160],[3873740,3809560],[3935470,3875450],[3996780,3936850],[4057470,3998990],[4120620,4060010],[4181260,4122200],[4251330,4183760],[4306340,4252330],[4391390,4331660],[4476470,4392930],[4538910,4477720],[4626160,4539910],[4684970,4628000],[4731850,4688140],[4852100,4796810],[4912410,4853020],[4974680,4914410],[5035610,4976100],[5095880,5037070],[5157740,5096880],[5220050,5159860],[5311470,5221090],[5374290,5312930],[5436220,5376290],[5581410,5437350],[5638220,5582620],[5710910,5646100],[5769310,5715290],[5835500,5775440],[5904070,5841500],[5978360,5906250],[5979160,5983450],[6077630,6081010],null],"captionFile":"the-menu_zh_track.js","timeline":["#EXTM3U","#EXT-X-VERSION:7","#EXT-X-TARGETDURATION:344","#EXT-X-PLAYLIST-TYPE:VOD","#EXTINF:60.85300,","#EXTINF:60.97700,","#EXTINF:61.77000,","#EXTINF:60.51900,","#EXTINF:63.35500,","#EXTINF:61.60300,","#EXTINF:60.56100,","#EXTINF:60.18500,","#EXTINF:60.81100,","#EXTINF:62.43700,","#EXTINF:60.72800,","#EXTINF:68.73500,","#EXTINF:61.52000,","#EXTINF:60.64400,","#EXTINF:80.45500,","#EXTINF:60.39400,","#EXTINF:61.77000,","#EXTINF:62.18800,","#EXTINF:62.18700,","#EXTINF:62.14500,","#EXTINF:60.39400,","#EXTINF:62.02000,","#EXTINF:60.18500,","#EXTINF:60.85300,","#EXTINF:61.22800,","#EXTINF:61.06100,","#EXTINF:65.39900,","#EXTINF:62.52000,","#EXTINF:60.56100,","#EXTINF:62.14600,","#EXTINF:63.73000,","#EXTINF:61.52000,","#EXTINF:60.39400,","#EXTINF:61.56100,","#EXTINF:78.37000,","#EXTINF:62.52100,","#EXTINF:69.06900,","#EXTINF:61.81200,","#EXTINF:61.39500,","#EXTINF:60.68500,","#EXTINF:60.85300,","#EXTINF:61.47800,","#EXTINF:62.77100,","#EXTINF:68.36000,","#EXTINF:61.89500,","#EXTINF:60.93600,","#EXTINF:62.35400,","#EXTINF:60.14400,","#EXTINF:61.18600,","#EXTINF:61.81200,","#EXTINF:62.47900,","#EXTINF:61.64500,","#EXTINF:61.01900,","#EXTINF:61.10300,","#EXTINF:62.06200,","#EXTINF:60.31000,","#EXTINF:60.56100,","#EXTINF:61.22800,","#EXTINF:62.56200,","#EXTINF:60.43600,","#EXTINF:61.64500,","#EXTINF:65.64900,","#EXTINF:61.72800,","#EXTINF:61.31100,","#EXTINF:60.68600,","#EXTINF:63.14700,","#EXTINF:60.64400,","#EXTINF:70.07000,","#EXTINF:78.99500,","#EXTINF:61.06100,","#EXTINF:85.08500,","#EXTINF:62.43800,","#EXTINF:87.25400,","#EXTINF:60.60200,","#EXTINF:105.06400,","#EXTINF:60.26800,","#EXTINF:60.31000,","#EXTINF:62.27100,","#EXTINF:60.93600,","#EXTINF:60.26900,","#EXTINF:61.85300,","#EXTINF:62.31200,","#EXTINF:91.42500,","#EXTINF:62.81300,","#EXTINF:61.93700,","#EXTINF:145.18700,","#EXTINF:62.39500,","#EXTINF:67.10900,","#EXTINF:62.52100,","#EXTINF:62.06200,","#EXTINF:68.56900,","#EXTINF:74.74100,","#EXTINF:98.68200,","#EXTINF:344.09400,","#EXTINF:5.97500,","#EXT-X-DISCONTINUITY","#EXTINF:3.17000,","#EXT-X-DISCONTINUITY","#EXTINF:3.17000,","#EXT-X-ENDLIST"]},{"slug":"1995-braveheart","asset":"270007336","program":"527204996","language":"fr-FR","directory":"HLSVideo122/v4/fb/64/e0/fb64e076-5fae-5bc4-bf69-b6df7cc12605","segment":"P527204996_A270007336_fr-FR_subtitles-","windows":[[93893,45963],[144527,96729],[213429,156164],[311402,261894],[368376,331297],[475858,402869],[557690,476901],[654620,558858],[770903,655955],[836552,771987],[897196,838095],[981613,900866],[1047763,982865],[1106321,1049098],[1168133,1113370],[1228568,1177351],[1252551,1235117],[1437402,1389563],[1504761,1452959],[1560900,1522070],[1729652,1595018],[1777075,1730904],[1867540,1810275],[1927600,1871669],[2093683,2001132],[2180853,2096060],[2450289,2183814],[2496168,2452666],[2565779,2515771],[2638894,2579209],[2707254,2640354],[2757805,2712885],[3024279,2817447],[3126047,3027115],[3126047,3128675],[3373378,3212926],[3431853,3375171],[3519857,3438818],[3575955,3521025],[3639852,3583546],[3717388,3644148],[3796717,3742622],[3866954,3806727],[3921801,3869832],[4051347,3942697],[4114118,4052556],[4174303,4116412],[4287958,4176472],[4348227,4290169],[4394064,4361490],[4553599,4457503],[4617162,4554975],[4677472,4619164],[4717304,4680183],[4795090,4742078],[4852731,4803974],[4937691,4866536],[4956626,4941486],[5076329,5017103],[5132844,5078248],[5289334,5210296],[5432018,5291461],[5513683,5433311],[5587423,5514725],[5647274,5589342],[5708836,5653656],[5772191,5713674],[5847349,5773484],[5900986,5851687],[6037748,5947199],[6107025,6039208],[6182559,6110112],[6304348,6184937],[6395730,6305640],[6460462,6397566],[6522065,6463298],[6584628,6523608],[6648817,6587464],[6710712,6650777],[6773233,6713173],[6834669,6774400],[6896564,6835670],[6955456,6899734],[7016392,6960503],[7078621,7022440],[7150526,7082458],[7210419,7153279],[7302011,7212546],[7443694,7305181],[7473724,7445905],[7535619,7512680],[7747247,7623248],[7762346,7750000],[7856356,7825701],[8027319,7969803],[8117075,8029571],[8178720,8118243],[8238113,8180013],[8302761,8243743],[8352644,8303845],[8491407,8387011],[8655613,8492450],[8710293,8658366],[8782073,8724140],[8857565,8785409],[8918709,8859650],[8983649,8921337],[9046337,8985109],[9104478,9049048],[9182973,9120536],[9257506,9184350],[9333999,9258966],[9407489,9335125],[9536201,9408866],[9600140,9539288],[9655153,9601475],[9808557,9699448],[9850599,9810141],[10026983,9880420],[10100431,10028485],[10142765,10102767],[10229394,10189729]],"captionFile":"braveheart_zh_track.js","timeline":["#EXTM3U","#EXT-X-VERSION:7","#EXT-X-TARGETDURATION:473","#EXT-X-PLAYLIST-TYPE:VOD","#EXTINF:93.92700,","#EXTINF:60.68600,","#EXTINF:104.47900,","#EXTINF:69.61200,","#EXTINF:72.53100,","#EXTINF:74.65800,","#EXTINF:81.91500,","#EXTINF:96.84700,","#EXTINF:116.44900,","#EXTINF:65.77500,","#EXTINF:60.35200,","#EXTINF:84.54200,","#EXTINF:66.06700,","#EXTINF:61.64400,","#EXTINF:62.43800,","#EXTINF:61.14400,","#EXTINF:150.94300,","#EXTINF:66.31600,","#EXTINF:69.82000,","#EXTINF:67.69300,","#EXTINF:141.89200,","#EXTINF:79.12100,","#EXTINF:60.68500,","#EXTINF:130.21400,","#EXTINF:93.96900,","#EXTINF:87.50400,","#EXTINF:269.56100,","#EXTINF:63.43900,","#EXTINF:63.31300,","#EXTINF:61.93700,","#EXTINF:67.90100,","#EXTINF:99.39100,","#EXTINF:217.55100,","#EXTINF:101.97700,","#EXTINF:84.96000,","#EXTINF:162.24500,","#EXTINF:62.31300,","#EXTINF:84.16700,","#EXTINF:61.81200,","#EXTINF:61.52000,","#EXTINF:97.97300,","#EXTINF:64.31400,","#EXTINF:61.56200,","#EXTINF:73.03100,","#EXTINF:111.32000,","#EXTINF:62.72900,","#EXTINF:60.10200,","#EXTINF:113.73900,","#EXTINF:72.23900,","#EXTINF:96.01200,","#EXTINF:97.47300,","#EXTINF:63.39700,","#EXTINF:60.56000,","#EXTINF:61.10300,","#EXTINF:63.18800,","#EXTINF:60.93600,","#EXTINF:78.49500,","#EXTINF:74.28300,","#EXTINF:60.64400,","#EXTINF:132.71600,","#EXTINF:80.28800,","#EXTINF:142.93500,","#EXTINF:81.54000,","#EXTINF:73.90700,","#EXTINF:62.85500,","#EXTINF:60.47700,","#EXTINF:61.26900,","#EXTINF:75.03400,","#EXTINF:98.64000,","#EXTINF:91.84200,","#EXTINF:69.40300,","#EXTINF:75.49200,","#EXTINF:121.87200,","#EXTINF:91.13200,","#EXTINF:64.77400,","#EXTINF:61.77000,","#EXTINF:62.43700,","#EXTINF:64.48100,","#EXTINF:61.47800,","#EXTINF:62.60500,","#EXTINF:61.60300,","#EXTINF:61.68700,","#EXTINF:62.10300,","#EXTINF:60.22700,","#EXTINF:61.85400,","#EXTINF:69.73600,","#EXTINF:61.10300,","#EXTINF:91.63300,","#EXTINF:140.64100,","#EXTINF:67.19200,","#EXTINF:110.94400,","#EXTINF:125.29200,","#EXTINF:77.16100,","#EXTINF:143.14300,","#EXTINF:60.93600,","#EXTINF:88.58900,","#EXTINF:61.85300,","#EXTINF:62.77100,","#EXTINF:60.97800,","#EXTINF:82.16500,","#EXTINF:106.64900,","#EXTINF:164.58100,","#EXTINF:65.81600,","#EXTINF:60.06000,","#EXTINF:75.53400,","#EXTINF:61.43600,","#EXTINF:65.06500,","#EXTINF:62.35400,","#EXTINF:72.69800,","#EXTINF:63.93900,","#EXTINF:74.44900,","#EXTINF:76.66000,","#EXTINF:73.49000,","#EXTINF:128.87900,","#EXTINF:63.60600,","#EXTINF:98.22300,","#EXTINF:110.15200,","#EXTINF:68.90200,","#EXTINF:149.52400,","#EXTINF:73.49000,","#EXTINF:84.37700,","#EXTINF:473.29300,","#EXT-X-DISCONTINUITY","#EXTINF:3.17000,","#EXT-X-DISCONTINUITY","#EXTINF:3.17000,","#EXT-X-ENDLIST"]},{"slug":"2016-finding-dory","asset":"1122228373","program":"1389739052","language":"es-419","directory":"HLSVideo221/v4/b4/40/56/b4405680-bbef-2fe4-01e5-e439d0500203","segment":"P1389739052_A1122228373_es-419_subtitles_V2-","windows":[[58750,31347],[118518,61627],[174198,120686],[233883,192759],[292066,244310],[358466,302535],[419152,361302],[478252,421112],[537812,482632],[598623,540022],[652385,600041],[719410,664147],[778928,720953],[839781,781264],[898631,841282],[958775,902802],[1017750,960735],[1079228,1026717],[1131697,1080938],[1198389,1151676],[1259033,1201058],[1319010,1262245],[1379654,1321179],[1439505,1382532],[1495770,1441382],[1558541,1505571],[1619060,1561294],[1677577,1620561],[1738262,1680872],[1799115,1740765],[1857465,1800116],[1918735,1861552],[1979128,1921112],[2039689,1980630],[2096913,2041232],[2157348,2105004],[2218034,2160393],[2276592,2220661],[2339781,2280888],[2399340,2341199],[2454979,2401509],[2514872,2465073],[2579812,2521212],[2638913,2581731],[2699265,2640581],[2759242,2700266],[2818801,2760410],[2879654,2820678],[2937044,2880822],[2999941,2942717],[3059834,3001651],[3117767,3061169],[3177118,3122814],[3238346,3180204],[3296863,3240181],[3358466,3305621],[3419610,3361886],[3479295,3420611],[3537687,3480546],[3597955,3540189],[3658766,3604796],[3719202,3660268],[3779220,3720369],[3839697,3780805],[3894627,3841491],[3959275,3903636],[4006989,3961402],[4046320,4026384],[4137954,4114555],[4198431,4140998],[4258408,4207106],[4318593,4261327],[4378403,4321554],[4439922,4380071],[4499816,4441924],[4559917,4502402],[4619811,4561085],[4678578,4621145],[4739806,4680163],[4797155,4742266],[4859675,4800158],[4919777,4860968],[4976542,4922321],[5039647,4985468],[5090531,5041232],[5155972,5109842],[5219243,5167275],[5755696,5222914]],"captionFile":"finding-dory_zh_track.js","timeline":null}];
const url=$request.url||'';
if(/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url)){
 let response=typeof $response==='undefined'?null:$response,changed=false;
 for(const film of films){
  if(!response||typeof response.body!=='string'||!response.body.includes(film.program))continue;
  runMovie(film,response,result=>{
    if(typeof result.body==='string'){response=Object.assign({},response,{body:result.body});changed=true;}
  });
 }
 return $done(changed?{body:response.body}:{});
}
const film=films.find(f=>url.startsWith(captionHost+'/__apple_movie_master/'+f.slug+'/')||
                        url.startsWith(captionHost+'/__apple_movie_zh/'+f.slug+'/'));
return film?runMovie(film,null,$done):$done({});

})();
