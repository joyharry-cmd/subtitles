(function(){
'use strict';
const films=[{"slug": "1995-braveheart", "asset": "270007336", "program": "527204996", "language": "fr-FR", "directory": "HLSVideo122/v4/fb/64/e0/fb64e076-5fae-5bc4-bf69-b6df7cc12605", "segment": "P527204996_A270007336_fr-FR_subtitles-"}, {"slug": "2017-coco", "asset": "1307301491", "program": "1362880914", "segment": "P1362880914_A1307301491_es-419_subtitles_V2-", "language": "es-419"}, {"slug": "2022-the-menu", "asset": "1656921428", "program": "529868770", "language": "fr-CA", "directory": "HLSVideo123/v4/dc/43/c0/dc43c079-893a-42d5-1d20-5182f5c87a23", "segment": "P529868770_A1656921428_fr-CA_subtitles-"}];
const captionHost='https://hls-amt.itunes.apple.com';
const REV='itunes-zh-v2';
function runMovie(MOVIE,$response,$done){
const CAPTIONS=captionHost+'/__apple_movie_zh/'+MOVIE.slug+'/';
const MASTER=captionHost+'/__apple_movie_master/'+MOVIE.slug+'/';
const url=$request.url||'';
let completed=false;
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

function fail(reason,status=502){send(status,'Master unavailable');}
const purchase = /^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?(.+)$/;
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
if (!name || /[\s&=#]/.test(name) || /[\x00-\x1f\x7f]/.test(name + value) || name in result) return null;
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

function handleUTS(){
 if(!$response||Number($response.status||$response.statusCode)!==200)return done({});
 const text=$response.body;
 if(typeof text!=='string'||text.length>4194304)return done({});
 JSON.parse(text);
 const body=text.replace(/([,{]\s*"hlsUrl"\s*:\s*)("(?:[^"\\]|\\.)*")/g,(all,key,literal)=>{
  const src=JSON.parse(literal);
  if(!purchaseParams(src))return all;
  return key+JSON.stringify(MASTER+'index.m3u8?rev='+REV+'&src='+encodeURIComponent(src));
 });
 return done(body===text?{}:{body});
}
function edition(body){
 const seen=new Set();
 for(const line of body.split(/\r?\n/)){
  if(!/^#EXT-X-MEDIA:TYPE=SUBTITLES,/.test(line)||line.includes('FORCED=YES')||attr(line,langAttr)!==MOVIE.language)continue;
  const u=new URL(attr(line, /[:,]URI="([^"]+)"/));
  const base='/itunes-assets/'+(MOVIE.directory?MOVIE.directory+'/':'');
  const file=u.pathname.split('/').pop();
  if(!/^https:\/\/vod-(ap|fa|ak)-amt\.tv\.apple\.com$/.test(u.origin)||u.username||u.password||
     !u.pathname.startsWith(base)||(MOVIE.directory&&u.pathname!==base+file)||
     file.replace(/_B\d+\.m3u8$/,'-')!==MOVIE.segment||!file.endsWith('.m3u8'))return false;
  seen.add(attr(line,pathwayAttr)+'/'+attr(line,groupAttr));
 }
 return seen;
}
function spanMaster(body, source) {
  const absolute=value=>/^[a-z][a-z0-9+.-]*:/i.test(value)?value:new URL(value,source).href;
  return body.split(/\r?\n/).map(line=>!line?line:line[0]!=='#'?absolute(line):
    line.replace(/([A-Z0-9-]*URI)="([^"]*)"/g,(_,key,value)=>key+'="'+absolute(value)+'"')).join(body.includes('\r\n')?'\r\n':'\n');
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
const t={language:'zh-Hans',label:'简体中文',assocLanguage:'zh'};
return '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + group + '",LANGUAGE="' + t.language +
'",NAME="' + t.label + '",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="' + t.assocLanguage +
'",STABLE-RENDITION-ID="' + MOVIE.slug + '-zh-hans-' + wire +
'",PATHWAY-ID="' + pathway + '",URI="' + CAPTIONS + 'index.m3u8?rev=' + wire + '"';
}
function injectMaster(body, source, wire, verified) {
if (typeof body !== 'string' || body.length > 4194304 || !/^#EXTM3U\r?\n/.test(body) ||
/^#EXTINF:/m.test(body) || body.includes('\x00')) throw Error();
const eol = body.includes('\r\n') ? '\r\n' : '\n';
const lines = body.split(/\r?\n/);
const groups = Object.create(null), subPaths = Object.create(null);
const missing = [], paths = ['ap','fa','ak'];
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
if (/^#EXT-X-(?:STREAM-INF|MEDIA|SESSION-DATA):/.test(line)) {
 const fields=new Set();
 const attrs=line.slice(line.indexOf(':')+1);
 const rx=/([A-Z0-9-]+)=("[^"]*"|[^,"\s]+)(?:,|$)/y;
 let offset=0;
 while(offset<attrs.length){
  rx.lastIndex=offset;
  const match=rx.exec(attrs);
  if(!match||fields.has(match[1]))throw Error();
  fields.add(match[1]);offset=rx.lastIndex;
 }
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
if (attr(line, langAttr).toLowerCase() === 'zh-Hans'.toLowerCase()) existing = true;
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
if (!named || !verified.has(path+'/'+named)) throw Error();
if (named && subPaths[named] !== '*' && subPaths[named] !== path) throw Error();
const group = named;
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

if(!q||q.rev!==REV||!purchaseParams(q.src))return fail('invalid',400);
const flags=['supportsInterstitials','useInterstitialForFirstPlaySequenceItem'];
if(Object.keys(q).some(k=>k!=='src'&&k!=='rev'&&(!flags.includes(k)||!/^(?:true|false|0|1)$/.test(q[k]))))
 return fail('invalid',400);
const route={source:q.src,params:purchaseParams(q.src)};
let source = route.source;
for (const key of flags) {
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

if (error || status !== 200) return fail(error ? 'network' : 'upstream_status');
try {

if(typeof body!=='string'||body.length>4194304||!/^#EXTM3U\r?\n/.test(body))return fail('invalid');
let output;
try{
 output=injectMaster(body,source,REV,edition(body)).body;
}catch(_){output=spanMaster(body,source);}
return send(200,output,'application/vnd.apple.mpegurl');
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
const isUTS = /^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url);
try {
if (isUTS) return handleUTS();

const path = MASTER + 'index.m3u8?';
if (url.startsWith(path) && $request.method === 'GET') return handleMaster(url.slice(path.length));
if (url.startsWith(MASTER)) return fail('request', 400);
return done({});
} catch (_) {
if (isUTS) {

return done({});
}
return fail('runtime');
}
}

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
