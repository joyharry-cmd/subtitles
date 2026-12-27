const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const staging=process.argv[2]?path.resolve(process.argv[2]):null;
process.chdir(__dirname);
const dist=staging?path.join(staging,'preview'):'dist';
const inputs=[__dirname,...(staging?[path.join(staging,'inputs')]:[])].flatMap(folder=>
 fs.readdirSync(folder).filter(x=>/^\d.*json$/.test(x)).map(file=>path.join(folder,file)));
const read=f=>fs.readFileSync(f,'utf8');
const moduleText=read(path.join(dist,'independent-unified.module'));
assert(moduleText.endsWith('[MITM]\nhostname = %APPEND% uts-api.itunes.apple.com, hls-amt.itunes.apple.com\n'));
const rules=moduleText.split(/\r?\n/).filter(x=>x.includes('script-path=')).map(line=>({
 pattern:new RegExp(line.split('pattern=')[1].split(',requires-body')[0]),
 file:line.split('/').pop()
}));
assert.equal(rules.length,3+inputs.length);
const scripts=new Map();
for(const {file} of rules){
 const code=read(path.join(dist,file));
 // Dialogue can contain words like "console." Only exclude a pure JSON caption table.
 const logic=file.endsWith('.caption.js')?code.replace(/^const table = (.+);$/m,(_,json)=>{
  const table=JSON.parse(json);
  assert(Object.entries(table).every(([key,body])=>/^(?:\d+|empty)$/.test(key)&&typeof body==='string'));
  return 'const table = {};';
 }):code;
 assert.doesNotMatch(logic, /\$persistentStore|\$prefs\b|console\s*\.|getRandomValues|Independent\.Playback/);
 assert.doesNotMatch(logic, /coco-d[12]|itunes-zh-(?:u1|v[12])|Store\.Tracks/);
 if(file!=='master.js')assert(!logic.includes('$httpClient'));
 scripts.set(file,new vm.Script(code));
}
function run(url,response,upstream,method='GET'){
 const matches=rules.filter(r=>r.pattern.test(url));
 assert.equal(matches.length,1);
 const results=[],calls=[];
 scripts.get(matches[0].file).runInNewContext({URL,$request:{url,method,headers:{Cookie:'skip'}},
 $response:response,$done:r=>results.push(r),$httpClient:{get:(opts,cb)=>{
  calls.push(opts);cb(null,{status:200},upstream);cb(true);
 }}});
 assert.equal(results.length,1);
 assert.equal(calls.length,upstream?1:0);
 if(upstream){
  assert.equal(calls[0].headers.Cookie,undefined);
  assert.equal(calls[0]['auto-redirect'],false);
  assert.equal(calls[0].url,new URL(url).searchParams.get('src'));
 }
 return results[0].response||results[0];
}
const uts=src=>run('https://uts-api.itunes.apple.com/uts/v3/test',{status:200,body:JSON.stringify({hlsUrl:src,untouched:src})});
for(const file of inputs){
 const f=JSON.parse(read(file));
 const src='https://play.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/playlist.m3u8?id='+f.program+'&a='+f.asset+'&test=a%26b';
 for(const bad of [src+'&id=2',src.replace(f.asset,'0'),src.replace('play.itunes','evil.itunes'),src+'&mainAssetAdamId=2'])assert(!uts(bad).body);
 const {hlsUrl,untouched}=JSON.parse(uts(src).body);
 assert.equal(untouched,src);
 assert.equal(new URL(hlsUrl).searchParams.get('src'),src);
 for(const bad of [hlsUrl+'&src=x',hlsUrl.replace(f.asset,'0'),hlsUrl.replace('rev=itunes-zh-u2','rev=invalid')])assert.equal(run(bad).status,400);
 const master=['#EXTM3U','#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="'+f.asset+'"',
 '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="skd://test"',
 ...['ak','fa','ap'].flatMap(p=>[
 '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="'+p+'",LANGUAGE="'+f.language+'",PATHWAY-ID="'+p+'",URI="https://vod-'+p+'-amt.tv.apple.com/itunes-assets/test/'+f.segment.slice(0,-1)+'_B1.m3u8"',
 '#EXT-X-STREAM-INF:BANDWIDTH=1,PATHWAY-ID="'+p+'",SUBTITLES="'+p+'"','https://example.invalid/'+p
 ])].join('\n');
 for(const bad of [master.replace(f.asset,'0'),master.replaceAll(f.language,'zh-Hans')])assert.equal(run(hlsUrl,null,bad).body,bad);
 const output=run(hlsUrl,null,master).body.split('\n');
 assert.equal(output.filter(l=>!l.includes('LANGUAGE="zh-Hans"')).join('\n'),master);
 const added=output.filter(l=>l.includes('LANGUAGE="zh-Hans"'));
 assert.equal(added.length,3);
 const playlist=added[0].match(/URI="([^"]+)"/)[1];
 assert(!playlist.includes('src='));
 const lines = run(playlist).body.trim().split('\n');
 assert.deepEqual(lines.filter(l=>l.startsWith('#')),f.timeline);
 const links = lines.filter(line => line.startsWith('https'));
 for (const url of [playlist, links[0], links.at(-1)]) {
  const current = run(url);
  assert.equal(current.status, 200);
  assert.equal(run(url + '&extra=1&supportsInterstitials=YES').body, current.body);
  assert.equal(run(url.replace('?', '?client=1&')).body, current.body);
  for (const bad of ['&rev=itunes-zh-u2', '&%72ev=wrong']) {
   assert.equal(run(url + bad).status, 404);
  }
  assert.equal(run(url.replace('rev=', 'unused=')).status, 404);
  for (const version of ['itunes-zh-u1', 'itunes-zh-v1', 'itunes-zh-v2', 'coco-d1', 'coco-d2']) {
   assert.equal(run(url.replace('itunes-zh-u2', version) + '&extra=1').status, 404);
  }
 }
 let count=0;
 for(const link of links){
  const r=run(link);
  assert.equal(r.status,200);
  assert(r.body.startsWith('WEBVTT'));
  if (link.includes('empty.')) {
   assert(!r.body.includes('-->'));
  } else {
   assert(link.endsWith('/' + count + '.webvtt?rev=itunes-zh-u2'));
   assert.equal(r.body, f.captions[count]);
   count++;
  }
 }
 assert.equal(count, f.captions.length);
 const first = links[0];
 for (const invalid of ['00', String(count), '999999999999999999999']) {
  assert.equal(run(first.replace('/0.webvtt', '/' + invalid + '.webvtt')).status, 404);
 }
 assert.equal(run(first, null, null, 'POST').status, 404);
 const alias = first.replace('/0.webvtt', '/' + f.slug.slice(5) + '-0.webvtt').replace('itunes-zh-u2', 'coco-d1');
 assert(!rules.some(rule => rule.pattern.test(alias)));
 console.log(f.slug,count,'OK');
}
