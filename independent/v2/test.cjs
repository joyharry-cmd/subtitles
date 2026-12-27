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
  assert(Object.entries(table).every(([key,body])=>/^[a-z0-9-]+$/.test(key)&&typeof body==='string'));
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
 for(const bad of [hlsUrl+'&src=x',hlsUrl.replace(f.asset,'0'),hlsUrl.replace('rev=itunes-zh-full1','rev=invalid')])assert.equal(run(bad).status,400);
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
 // Simulate native embedded English CC with no SUBTITLES association.
 const cc=pathways=>pathways.flatMap(p=>[
   '#EXT-X-MEDIA:TYPE=CLOSED-CAPTIONS,GROUP-ID="cc'+p+'",LANGUAGE="en",NAME="English CC",INSTREAM-ID="CC1",DEFAULT=YES,AUTOSELECT=YES',
   ...[1,2].flatMap(n=>['#EXT-X-STREAM-INF:BANDWIDTH='+n+',PATHWAY-ID="'+p+'",CLOSED-CAPTIONS="cc'+p+'"','https://example.invalid/'+p+'/'+n])
 ]);
 const masterHeader=master.split('\n').slice(0,3);
 const paths=['ap','fa','ak'];
 const ccOnly=[...masterHeader,...cc(paths)].join('\n');
 function checkGroups(native, expected, created){
  const out=run(hlsUrl,null,native).body;
  const result=out.split('\n'), additions=result.filter(l=>l.startsWith('#EXT-X-MEDIA:TYPE=SUBTITLES')&&l.includes('LANGUAGE="zh-Hans"'));
  assert.equal(additions.length, expected.length, f.slug);
  const field=(l,k)=>l.match(new RegExp('(?:^|,)'+k+'="([^"]+)"'))?.[1];
  const groups=new Map(additions.map(l=>[field(l,'GROUP-ID'),l]));
  assert.equal(groups.size,expected.length);
  assert.deepEqual(additions.map(l=>field(l,'PATHWAY-ID')||''), expected);
  const variants=result.filter(l=>l.startsWith('#EXT-X-STREAM-INF:'));
  for(const line of variants){
   const id=field(line,'SUBTITLES'),p=field(line,'PATHWAY-ID')||'';
   assert(groups.has(id),line);
   assert.equal(field(groups.get(id),'PATHWAY-ID')||'',p);
   assert.equal(field(groups.get(id),'URI'),playlist);
  }
  const original=native.split('\n');
  const outputNative=result.filter(l=>!additions.includes(l));
  assert.equal(outputNative.length,original.length);
  for(const [i,line] of original.entries()){
   if(line.startsWith('#EXT-X-STREAM-INF:')&&!line.includes(',SUBTITLES=')){
    assert.equal(outputNative[i].replace(/,SUBTITLES="[^"]+"$/,''),line);
    if(created)assert.match(field(outputNative[i],'SUBTITLES'),/^itunes-zh-hans-/);
   }else assert.equal(outputNative[i],line);
  }
  assert.equal(run(hlsUrl,null,out).body,out,'idempotence');
  for(const l of additions)assert.equal(run(field(l,'URI')).status,200);
  return out;
 }
 checkGroups(ccOnly,paths,true);
 const noCC=ccOnly.split('\n').filter(l=>!l.startsWith('#EXT-X-MEDIA:TYPE=CLOSED-CAPTIONS')).join('\n');
 checkGroups(noCC.replace(/,CLOSED-CAPTIONS="[^"]+"/g,',CLOSED-CAPTIONS=NONE'),paths,true);
 checkGroups(noCC.replace(/,CLOSED-CAPTIONS="[^"]+"/g,''),paths,true);
 // Still supports a single pathway (and standard HLS without any PATHWAY-ID).
 checkGroups([...masterHeader,...cc(['fa'])].join('\n'),['fa'],true);
 checkGroups([...masterHeader,...cc(['ap'])].join('\n').replaceAll(',PATHWAY-ID="ap"',''),[''],true);
 // Existing audio/CC identifiers cannot collide with generated group IDs.
 const collision=ccOnly.replaceAll('ccap','itunes-zh-hans-ap');
 assert.match(checkGroups(collision,paths,true),/GROUP-ID="itunes-zh-hans-ap-1"/);
 // Mixed native groups and absent groups. Retain the native group in ap, create others.
 const subAp='#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="original-ap",LANGUAGE="en",PATHWAY-ID="ap",URI="https://example.invalid/english.m3u8"';
 const mixed=[...masterHeader,subAp,...cc(paths)].join('\n').replace('PATHWAY-ID="ap",CLOSED-CAPTIONS="ccap"','PATHWAY-ID="ap",CLOSED-CAPTIONS="ccap",SUBTITLES="original-ap"');
 const mixedResult=checkGroups(mixed,paths,false);
 assert.equal(mixedResult.split('\n').filter(l=>l.startsWith('#EXT-X-STREAM-INF:')&&l.includes('SUBTITLES="original-ap"')).length,2);
 // If a unique native group is declared but not referenced, it is safe to reuse.
 const unlinked=[...masterHeader,subAp,...cc(paths)].join('\n');
 assert.match(checkGroups(unlinked,paths,false),/GROUP-ID="original-ap",LANGUAGE="zh-Hans"/);
 // A true absence differs from a dangling, duplicate, or malformed reference.
 for(const invalid of [
  ccOnly.replace(f.asset,'0'),ccOnly.replace(masterHeader[1],'# identity missing'),
  ccOnly.replace(masterHeader[1],masterHeader[1]+'\n'+masterHeader[1]),
  ccOnly.replace('CLOSED-CAPTIONS="ccap"','CLOSED-CAPTIONS="ccap",SUBTITLES="absent"'),
  ccOnly.replace('CLOSED-CAPTIONS="ccap"','CLOSED-CAPTIONS="ccap",SUBTITLES=""'),
  ccOnly.replace('CLOSED-CAPTIONS="ccap"','CLOSED-CAPTIONS="ccap",SUBTITLES="x",SUBTITLES="x"'),
  ccOnly.replace('PATHWAY-ID="ap"','PATHWAY-ID="unknown"'),
  ccOnly.replace(',PATHWAY-ID="ap"','')
 ])assert.equal(run(hlsUrl,null,invalid).body,invalid);

 assert(!playlist.includes('src='));
 const lines = run(playlist).body.trim().split('\n');
 const duration = f.timeline.filter(tag => tag.startsWith('#EXTINF:'))
   .reduce((sum, tag) => sum + Math.round(Number(tag.slice(8, -1)) * 1e6), 0);
 const full = playlist.replace('/index.m3u8?', '/full.webvtt?');
 assert.equal(lines.length, 8);
 assert.deepEqual(lines.slice(0, 5), ['#EXTM3U', '#EXT-X-VERSION:7',
   '#EXT-X-TARGETDURATION:' + Math.ceil(duration / 1e6), '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-MEDIA-SEQUENCE:0']);
 assert.match(lines[5], /^#EXTINF:\d+\.\d+,$/);
 assert.equal(Math.round(Number(lines[5].slice(8, -1)) * 1e6), duration);
 assert.deepEqual(lines.slice(6), [full, '#EXT-X-ENDLIST']);
 for (const url of [playlist, full]) {
  const current = run(url);
  assert.equal(current.status, 200);
  assert.equal(run(url + '&extra=1&supportsInterstitials=YES').body, current.body);
  assert.equal(run(url.replace('?', '?client=1&')).body, current.body);
  for (const bad of ['&rev=itunes-zh-full1', '&%72ev=wrong']) {
   assert.equal(run(url + bad).status, 404);
  }
  assert.equal(run(url.replace('rev=', 'unused=')).status, 404);
  for (const version of ['itunes-zh-u2', 'itunes-zh-u1', 'itunes-zh-v1', 'itunes-zh-v2', 'coco-d1', 'coco-d2']) {
   assert.equal(run(url.replace('itunes-zh-full1', version) + '&extra=1').status, 404);
  }
 }
 const caption = run(full);
 assert.equal(caption.headers['Content-Type'], 'text/vtt; charset=utf-8');
 const blocks = text => text.replaceAll('\r', '').replace(/\n+$/, '').split(/\n{2,}/);
 const [header, ...cues] = blocks(caption.body);
 assert.equal(header, 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000');
 const source = f.captions.flatMap(part => blocks(part).slice(1));
 const expected = [...new Set(source)];
 const start = block => block.split('\n').find(line => line.includes('-->')).split(' ')[0];
 expected.sort((a,b) => start(a).localeCompare(start(b)));
 assert.deepEqual(cues, expected);
 assert.equal(run(full, null, null, 'POST').status, 404);
 for (const old of ['0', 'empty', '999']) {
   assert(!rules.some(rule => rule.pattern.test(full.replace('/full.', '/' + old + '.'))));
 }
 console.log(f.slug, duration / 1e6, 'seconds,', cues.length, 'cues,', source.length - cues.length, 'duplicates removed; CC / mixed / no-path cases OK');
}
