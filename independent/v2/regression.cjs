'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
process.chdir(__dirname);
const script=new vm.Script(fs.readFileSync('dist/master.js','utf8'));
const previous=new vm.Script(execFileSync('git',['show','d4bed16:independent/v2/dist/master.js'],{encoding:'utf8'}));
const deviceBaseline=new vm.Script(execFileSync('git',
 ['show','c9acd0d:movies/iTunes-Movie-2017-Coco/coco_zh_track.js'],{encoding:'utf8'}));
// Count actual whole-body replacements and parses inside the sandbox.
const instrument=new vm.Script(`
 const replace = String.prototype.replace;
 String.prototype.replace = function (pattern, callback) {
   if (pattern.source?.includes('hlsUrl')) work.scans++;
   return replace.call(this, pattern, callback);
 };
 const parse = JSON.parse;
 JSON.parse = function (text) {
   if (text === responseText) work.parses++;
   return parse(text);
 };`);
const films=fs.readdirSync('.').filter(x=>/^\d.*json$/.test(x)).map(x=>JSON.parse(fs.readFileSync(x)));
const source=f=>'https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/playlist.m3u8?id='+f.program+'&mainAssetAdamId='+f.asset+'&test=%2B%26%3D';
const detail=f=>({data:{playables:{movie:{offers:[{hlsUrl:source(f),type:'buy'}]}}}});
const home={data:{shelves:[{items:films.map(f=>detail(f).data)},{items:[{hlsUrl:'https://invalid.example/ignore'}]}]}};
function execute(url,response,upstream,expected=0,mode='ok',measure=false,options={}){
 const done=[],requests=[],logs=[],reads=[];
 const work={scans:0,parses:0};
 let timer;
 const context=vm.createContext({URL,work,responseText:response?.body,
  $request:{url,method:'GET',headers:{Cookie:'skip',Authorization:'skip','User-Agent':'offline'}},
  $response:response,$done:x=>done.push(x),setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{timer=null;},
  console:{log:line=>logs.push(line)},
  $persistentStore:{read:key=>{reads.push(key);return options.store?.[key];},write:()=>assert.fail('Unexpected store write')},
  $httpClient:{get:(opts,cb)=>{
   requests.push(opts);
   if(mode==='timeout')timer();
   if(mode==='throw')throw Error();
   cb(mode==='error',{status:mode==='denied'?403:200},upstream);
   cb(false,{status:200},upstream);
  }}});
 if(measure)instrument.runInContext(context);
 (options.script||script).runInContext(context);
 assert.equal(done.length,1);
 assert.equal(requests.length,expected);
 for(const req of requests){
  assert(!req.headers.Cookie&&!req.headers.Authorization);
  assert.equal(req.headers['User-Agent'],'offline');
  assert.equal(req['auto-redirect'],false);
 }
 assert(!logs.some(x=>/https:|test=|src=|Cookie|Authorization/.test(x)));
 return {value:done[0].response||done[0],requests,work,logs,reads};
}
function uts(body,status=200){
 return execute('https://uts-api.itunes.apple.com/uts/v2/home',{status,body}).value.body;
}
const homeText=JSON.stringify(home);
const measured=execute('https://uts-api.itunes.apple.com/uts/v2/home',{status:200,body:homeText},undefined,0,'ok',true);
const rewritten=JSON.parse(measured.value.body);
assert.deepEqual(measured.work,{scans:1,parses:1});
const unrelated=JSON.stringify({program:films[0].program,description:'例，"hlsUrl": "ignore"',value:42});
const unchanged=execute('https://uts-api.itunes.apple.com/uts/v2/home',{status:200,body:unrelated},undefined,0,'ok',true);
assert.equal(unchanged.value.body,undefined);
assert.deepEqual(unchanged.work,{scans:1,parses:0});
assert.equal(rewritten.data.shelves[1].items[0].hlsUrl,'https://invalid.example/ignore');
assert.equal(uts(JSON.stringify(rewritten)),undefined);
assert.equal(uts(homeText,404),undefined);
assert.equal(uts(homeText.slice(1)),undefined);
assert.equal(uts(homeText+' '.repeat(4194304)),undefined);
const sourceOf=o=>o.playables.movie.offers[0].hlsUrl;
for(const [i,f] of films.entries()){
 const url=sourceOf(rewritten.data.shelves[0].items[i]);
 assert.equal(sourceOf(JSON.parse(uts(JSON.stringify(detail(f)))).data),url);
 const escaped=JSON.stringify(detail(f)).replaceAll('/','\\/').replace('https:', '\\u0068ttps:');
 assert.equal(sourceOf(JSON.parse(uts(escaped)).data),url);
 assert.equal(new URL(url).searchParams.get('src'),source(f));
 for(const extra of ['&%69d=1','&a=1','&test=x','&x=%00','&bad%26name=x','&xx=%ZZ','#bad']){
  assert.equal(uts(JSON.stringify({hlsUrl:source(f)+extra})),undefined);
 }
 for(const extra of ['&%73rc=1','&rev=x','&=x']){
  assert.equal(execute(url+extra).value.status,400);
 }
 const lines=['#EXTM3U','#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="'+f.asset+'"',
 '#EXT-X-CONTENT-STEERING:SERVER-URI="steering.json",PATHWAY-ID="ap"',
 '#EXT-X-SESSION-DATA:DATA-ID="example",VALUE="literal URI=not-a-resource"',
 '# an operator comment,URI="leave-as-written"',
 '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="skd://example/key",KEYFORMAT="com.apple.streamingkeydelivery"'];
 for(const p of ['ap','fa','ak']){
  const path='PATHWAY-ID="'+p+'"';
  const uri='https://vod-'+p+'-amt.tv.apple.com/itunes-assets/test/'+f.segment.slice(0,-1)+'_B3.m3u8';
  lines.push('#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s'+p+'",LANGUAGE="'+f.language+'",'+path+',URI="'+uri+'"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s'+p+'",LANGUAGE="de",'+path+',URI="de.m3u8"');
  for(const k of [1,2]){
   lines.push('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a'+p+k+'",NAME="A, '+k+'",'+path+',URI="audio'+k+'.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH='+k+','+path+',AUDIO="a'+p+k+'",SUBTITLES="s'+p+'"','v'+k+'.m3u8');
  }
 }
 const master=lines.join('\r\n');
 const extra=url+'&unexpected=client&supportsInterstitials=YES&useInterstitialForFirstPlaySequenceItem=0';
 const cached=url.replace('rev=itunes-zh-u2','rev=itunes-zh-u1');
 for(const address of [extra,cached]){
  assert.equal(execute(address,null,master,0,'ok',false,{script:previous}).value.status,400);
 }
 const withExtras=execute(extra,null,master,1);
 assert.equal(withExtras.value.status,200);
 assert.deepEqual(withExtras.reads,[]);
 assert.equal(withExtras.requests[0].url,source(f)+'&useInterstitialForFirstPlaySequenceItem=0');
 for(const version of ['itunes-zh-u1','itunes-zh-v1','itunes-zh-v2']){
  const recovered=execute(url.replace('itunes-zh-u2',version),null,master,1);
  assert.equal(recovered.value.status,200);
  assert.deepEqual(recovered.reads,[]);
  assert.equal(recovered.requests[0].url,source(f));
 }
 for(const [wire,key] of [['coco-d1','Coco.Store.D1.routes'],['coco-d2','Coco.Store.D2.routes'],
    ['itunes-zh-v1','Store.Tracks.'+f.slug]]){
  const token='1234567890abcdef1234567890abcdef';
  const opaque=url.split('?')[0]+'?rev='+wire+'&src='+token+'&supportsInterstitials=0';
  const row={id:token,src:source(f),ts:Date.now()};
  const invoke=(rows,expected)=>execute(opaque,null,master,expected,'ok',false,{store:{[key]:JSON.stringify(rows)}});
  const recovered=invoke([row],1);
  assert.deepEqual(recovered.reads,[key]);
  assert.equal(recovered.value.status,200);
  assert.equal(recovered.requests[0].url,source(f)+'&supportsInterstitials=0');
  if(f.slug==='2017-coco'&&wire==='coco-d2'){
   const withClient=opaque+'&unused=client&useInterstitialForFirstPlaySequenceItem=YES';
   const options={store:{[key]:JSON.stringify([row])}};
   const device=execute(withClient,null,master,1,'ok',false,{...options,script:deviceBaseline});
   const fixed=execute(withClient,null,master,1,'ok',false,options);
   assert.equal(device.value.status,200);
   assert.equal(fixed.value.status,200);
   assert.equal(fixed.requests[0].url,device.requests[0].url);
  }
  for (const missing of [[],[row,row],[{...row,ts:Date.now()-10800001}]]){
   const gone=invoke(missing,0);
   assert.equal(gone.value.status,410);
   assert(gone.logs[0].includes('cached_route_missing'));
  }
  assert.equal(invoke([{...row,src:source(f).replace(f.asset,'0')}],0).value.status,400);
 }
 const absolute=body=>body.replace(/"((?:de|audio[12])\.m3u8|steering\.json)"/g,(_,x)=>'"'+new URL(x,source(f)).href+'"')
    .replace(/"\/\/vod-ap/g,'"https://vod-ap')
    .replace(/^v[12]\.m3u8/gm,x=>new URL(x,source(f)).href);
 const test=execute(url+'&supportsInterstitials=1',null,master,1);
 assert.equal(test.requests[0].url,source(f)+'&supportsInterstitials=1');
 const original=source(f)+'&supportsInterstitials=false&opaque=%252B+%2B';
 const bridged=JSON.parse(uts(JSON.stringify({hlsUrl:original}))).hlsUrl;
 const exact=execute(bridged+'&supportsInterstitials=true&unused=1',null,master,1);
 assert.equal(exact.requests[0].url,original);
 const output=test.value.body.split('\r\n');
 assert.equal(output.length,lines.length+3);
 assert.equal(output.filter(x=>!x.includes('LANGUAGE="zh-Hans"')).join('\r\n'),absolute(master));
 assert.equal(test.value.headers['Cache-Control'],'private, no-store');
 for(const compatible of [
   master.replace('_B3','_V3_B3').replace('/itunes-assets/','/alternate-directory/'),
   master.replace('vod-ap','vod-fa').replace('https://vod-fa','//vod-fa'),
   master.replace(',NAME="A, 1"',',NAME="A, 1",UNFAMILIAR FIELD,DUP=1,DUP=2'),
   master.replaceAll('PATHWAY-ID="ap",URI=', 'URI='),
   master.replace(f.language,'fr-CA'),
 ]){
  const merged=execute(url,null,compatible,1).value.body.split('\r\n');
  assert.equal(merged.length,lines.length+3);
  assert.equal(merged.filter(x=>!x.includes('LANGUAGE="zh-Hans"')).join('\r\n'),
    absolute(compatible).replace(/"\/\/vod-fa/g,'"https://vod-fa'));
 }
 for(const bad of [master.replace(f.asset,'999'),
   master.replace('SUBTITLES="sap"','SUBTITLES="other"'),master.replace('GROUP-ID="sap"','GROUP-ID="sap",GROUP-ID="other"'),
   master.replace('SUBTITLES="sap"','SUBTITLES="sap",SUBTITLES="sap"'),
   master.replace('SUBTITLES="sap"','SUBTITLES="sap"junk'),
   master.replace('GROUP-ID="sap"','X="prefix,GROUP-ID=sap"'),
   master.replace('GROUP-ID="sap"','GROUP-ID="sap",LANGUAGE="zh-Hans"'),
   master.replace('PATHWAY-ID="ap",URI="https://vod-ap','PATHWAY-ID="fa",URI="https://vod-ap'),
   master.replace('LANGUAGE="de"','LANGUAGE="zh-Hans"'),master.replaceAll('TYPE=SUBTITLES','TYPE=AUDIO')]){
  assert.equal(execute(url,null,bad,1).value.body,absolute(bad));
 }
 for(const mode of ['timeout','throw','denied','error']){
  assert.equal(execute(url,null,master,1,mode).value.status,mode==='timeout'?504:502);
 }
 for(const invalid of ['invalid','#EXTM3U\n#EXTINF:10,\nsegment.ts','#EXTM3U\n\x00']){
  assert.equal(execute(url,null,invalid,1).value.status,502);
 }
 console.log(f.slug,'UTS, 6 variants, 6 audio groups, fallback, request guards OK');
}
