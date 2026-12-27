(function(){
const films={"2017-coco":{"slug":"2017-coco","asset":"1307301491","program":"1362880914","maxBody":4194304,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh"}},"2022-the-menu":{"slug":"2022-the-menu","asset":"1656921428","program":"529868770","maxBody":4194304,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh"}},"1995-braveheart":{"slug":"1995-braveheart","asset":"270007336","program":"527204996","maxBody":4194304,"pathways":["ap","fa","ak"],"track":{"language":"zh-Hans","label":"简体中文","assocLanguage":"zh"}}}, host="https://hls-amt.itunes.apple.com", wire='itunes-zh-v2';
function identify(url) {
 if(typeof url!=='string'||url.length>16384||/[\x00-\x20\x7f\\#]/.test(url)||!/^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?/.test(url))return null;
 const q=new URL(url).searchParams;
 const ids=[...q.getAll('a'),...q.getAll('mainAssetAdamId')];
 return ids.length===1&&q.getAll('id').length===1?Object.values(films).find(f=>f.asset===ids[0]&&f.program===q.get('id')):null;
}
const url=$request.url||'';
if(/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url)){
 const body=$response.body;
 if(Number($response.status||$response.statusCode)!==200||typeof body!=='string'||body.length>4194304||!Object.values(films).some(f=>body.includes(f.program)))return $done({});
 try{
  const result=body.replace(/([,{]\s*"hlsUrl"\s*:\s*)("(?:[^"\\]|\\.)*")/g,(all,prefix,value)=>{
   const src=JSON.parse(value),film=identify(src);
   return film?prefix+JSON.stringify(host+'/__apple_movie_master/'+film.slug+'/index.m3u8?rev='+wire+'&src='+encodeURIComponent(src)):all;
  });
  if(result===body)return $done({});
  JSON.parse(body);return $done({body:result});
 }catch(_){return $done({});}
}
const error=()=> $done({response:{status:502,body:'Invalid movie response'}});
try{
 if($request.method!=='GET'||!url.startsWith(host+'/__apple_movie_master/'))return error();
 const u=new URL(url),slug=u.pathname.split('/')[2],q=u.searchParams,src=q.get('src'),MOVIE=films[slug];
 if(!Object.prototype.hasOwnProperty.call(films,slug)||u.pathname!=='/__apple_movie_master/'+slug+'/index.m3u8'||q.getAll('rev').length!==1||q.get('rev')!==wire||q.getAll('src').length!==1||identify(src)!==MOVIE)return error();
 const CAPTIONS=host+'/__apple_movie_zh/'+slug+'/';
 let source=src;
 for(const name of ['supportsInterstitials','useInterstitialForFirstPlaySequenceItem']){
  if(q.getAll(name).length===1&&/^(true|false|1|0)$/.test(q.get(name))&&!new URL(src).searchParams.has(name))source+='&'+name+'='+q.get(name);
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

 $httpClient.get({url:source,headers:{Accept:'application/vnd.apple.mpegurl'},timeout:10000,'auto-redirect':false},(err,r,body)=>{
  try{
   if(err||Number(r&&(r.status||r.statusCode))!==200)return error();
   return $done({response:{status:200,headers:{'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-store'},body:injectMaster(body,source,wire).body}});
  }catch(_){return error();}
 });
}catch(_){return error();}
})();
