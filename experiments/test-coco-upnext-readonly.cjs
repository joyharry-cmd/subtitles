'use strict';
// Local simulation with synthetic, non-routable data. No HTTP calls or saved state.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), path = require('node:path');
const read = ext => fs.readFileSync(path.join(__dirname,'coco-upnext-readonly.'+ext),'utf8');
const code=read('js'), moduleText=read('module');
const script = new vm.Script(code);
const base='https://uts-api.itunes.apple.com/uts/v3/';
const shelf=base+'shelves/uts.col.UpNext',home=base+'canvases/Roots/watchNow';
const root='https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/';
const u=root+'playlist.m3u8?a=1307301491&id=1362880914&test=PRIVATE_FIXTURE';
const v=u+'&quality=2';
const film='umc.cmc.5y1554je00oslx5xtkxv9uk7s';
const offer=(hlsUrl,kind)=>({hlsUrl,kind});
const box=items=>({id:'uts.col.UpNext',items});
const wrap=items=>({data:{shelf:box(items)}});
const personal=()=>({playable:{itunesMediaApiData:{personalizedOffers:[offer(u,'redownload')]}}});
let passed = 0;
function test(fn){fn();passed++;}
function run(body,url=shelf,status=200,method='GET',requestOnly=false) {
  const lines=[],done=[];
  const request={url,method,headers:{'X-Private':'PRIVATE_FIXTURE'}};
  const response={body:typeof body==='string'?body:JSON.stringify(body),status,headers:{'X-Test':'PRIVATE_FIXTURE'}};
  Object.freeze(request.headers);Object.freeze(request);Object.freeze(response.headers);Object.freeze(response);
  const env={$request:request,$done(result){done.push(JSON.stringify(result));},console:{log(s){lines.push(s);}}};
  if(!requestOnly)env.$response=response;
  script.runInNewContext(env,{timeout:2500});
  assert.deepEqual(done,['{}']);
  assert.ok(lines.length<=1);
  if(!lines.length)return null;
  assert.ok(lines[0].startsWith('[Coco.UpNext] '));
  assert.doesNotMatch(lines[0],/PRIVATE_FIXTURE|https?:|1307301491|1362880914|49671218|cookie|bearer|dsid|umc\.cmc|@/i);
  const out=JSON.parse(lines[0].slice('[Coco.UpNext] '.length));
  assert.equal(out.v,'coco-upnext-20261214-r1');
  if(out.n){
    for(const val of Object.values(out.n))assert.ok(Number.isSafeInteger(val)&&val>=0);
    const n=out.n;
    assert.equal(n.main,n.personal+n.offers+n.videoObjects+n.assets+n.other);
  }
  return out;
}
test(()=>{
  assert.doesNotMatch(code,/\$persistentStore|\$httpClient|\$notify|\$task|fetch\(|XMLHttpRequest|eval\(/);
  assert.equal((moduleText.match(/^\[/gm)||[]).length,2);
  assert.equal(moduleText.trim().split('[MITM]')[1].trim(),'hostname = %APPEND% uts-api.itunes.apple.com');
  assert.doesNotMatch(moduleText,/play-edge|hls-amt|URL Rewrite|http-rewrite/i);
  const lines=moduleText.split('\n').filter(x=>x.startsWith('Coco.UpNext.'));
  assert.equal(lines.length,2);
  assert.ok(lines[0].includes('type=http-request')&&lines[0].includes('requires-body=0'));
  assert.ok(lines[1].includes('type=http-response')&&lines[1].includes('requires-body=1,max-size=4194304'));
  assert.equal(new Set(lines.map(x=>x.split('script-path=')[1])).size,1);
  for(const line of lines)assert.match(line,/script-path=https:\/\/raw\.githubusercontent\.com\/joyharry-cmd\/subtitles\/[a-f0-9]{40}\/experiments\/coco-upnext-readonly\.js$/);
});
const rules=[...moduleText.matchAll(/pattern=([^,]+),/g)].map(m=>new RegExp(m[1]));
assert.equal(rules.length,2);
for(const [urls,ok] of [
  [[shelf,shelf+'?ignore=PRIVATE_FIXTURE',home,home+'?v=65'],true],
  [[base+'movies/'+film,base+'shelves/uts.col.home_epic_stage',base+'canvases/Roots/tahoma_watchnow',
    home+'/',shelf+'2',shelf+'#x',shelf.replace('v3','v2'),shelf.replace('https','http'),
    home.replace('apple.com','apple.com.example.invalid'),shelf.replace('uts.col','utsXcol'),u],false]
])for(const url of urls)test(()=>{
  assert.ok(rules.every(re=>re.test(url)===ok));
  assert.equal(Boolean(run(wrap([]),url)),ok);
  assert.equal(Boolean(run(null,url,200,'GET',true)),ok);
});
test(()=>assert.equal(run(wrap([]),shelf,200,'POST'),null));
test(()=>assert.equal(run(null,home,0,'GET',true).event,'request'));
const sample={playable:{canonicalId:film,itunesMediaApiData:{
  offers:[offer(u),offer(v),offer(u),offer(v)],
  personalizedOffers:[offer(u,'redownload'),offer(v,'Redownload')]
}}};
test(()=>{
  const a=run(wrap([sample]));
  assert.equal(a.scan,'complete');assert.equal(a.route,'upNext');
  assert.deepEqual([a.n.main,a.n.unique,a.n.offers,a.n.personal,a.n.redownload,a.n.movieItems],[6,2,4,2,2,1]);
});
test(()=>{
  const a=run({data:{canvas:{shelves:[{id:'other',items:[sample]},box([sample])]}}},home);
  assert.equal(a.route,'watchNow');assert.equal(a.n.main,6);assert.equal(a.n.shelves,1);
});
test(()=>assert.equal(run({data:{canvas:{shelves:[{id:'other',items:[sample]}]}}},home).scan,'no_target_shelf'));
test(()=>assert.equal(run({data:{shelf:{id:'uts.col.UpNext'}}}).scan,'items_unavailable'));
test(()=>assert.equal(run(wrap([{canonicalID:film}])).n.movieItems,1));
test(()=>assert.equal(run(wrap([offer(u.replace('1362880914','49671218'))])).n.trailer,1));
for(const bad of [u.replace('1307301491','0'),u.replace('1362880914','0'),u+'&a=1307301491',
  u+'&%69d=1362880914',u+'&id',u.replace('play-edge.','play-edge-cdn.'),u.replace('.com/','.com.invalid/'),
  u.replace('/hls/','/hls/subscription/'),u+'#x',u.replace('https','http'),u.replace('?a=','?%G1='),u+'x'.repeat(17000)])
  test(()=>assert.equal(run(wrap([offer(bad)])).n.main,0));
test(()=>assert.equal(run(wrap([offer(u.replace('a=','%61%3D='))])).n.main,0));
test(()=>assert.equal(run(wrap([offer(u.replace('a=','%61='))])).n.main,1));
test(()=>assert.equal(run(wrap([offer(u+'&id=1')])).scan,'partial'));
for (const a of [null,u,v])test(()=>{
  const item={playAction:{contentDescriptor:{items:[personal()]}}};
  if(a)item.playAction.contentDescriptor.items[0].playable.assets=offer(a);
  const n=run(wrap([item])).n;
  assert.equal(n.personal,1);assert.equal(n.actionHls,a?1:0);assert.equal(n.actionPersonalOverlap,a===u?1:0);
});
test(()=>{
  const data=personal();
  data.routerDataSource={playEventDataSource:{actionDataSource:{contextData:{isUpNextPlayback:true,videosPlayables:[offer(u)]}}}};
  const n=run(wrap([data])).n;
  assert.deepEqual([n.videoObjects,n.upNextFlagItems,n.actionHls,n.actionPersonalOverlap],[1,1,1,1]);
});
test(()=>assert.equal(run(wrap([personal(),{playAction:offer(u)}])).n.actionPersonalOverlap,0));
for(const status of [301,304,403,500])test(()=>assert.equal(run(wrap([sample]),shelf,status).scan,'non_200'));
test(()=>assert.equal(run('{}').scan,'shape_unknown'));
test(()=>assert.equal(run(undefined).scan,'body_unavailable'));
test(()=>assert.equal(run('<html>PRIVATE_FIXTURE</html>').scan,'invalid_json'));
test(()=>assert.equal(run('x'.repeat(4194305)).scan,'oversize'));
test(()=>assert.equal(run(wrap([Array(65000).fill('test')])).scan,'limited'));
test(()=>assert.equal(run(wrap([{PRIVATE_FIXTURE:offer(v)}])).n.other,1));
test(()=>assert.equal(run(wrap([sample])).n.main,6));
console.log('PASS '+passed+' synthetic checks');
