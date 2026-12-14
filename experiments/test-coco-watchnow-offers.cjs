'use strict';
// Synthetic inputs for Node vm. Never connects to a host.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=ext=>fs.readFileSync(path.join(__dirname,'coco-watchnow-offers.'+ext),'utf8');
const src=read('js'), mod=read('module'), script=new vm.Script(src);
const home='https://uts-api.itunes.apple.com/uts/v3/canvases/Roots/watchNow';
const base='https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/';
const prefix=base+'playlist.m3u8?cc=ZZ&a=1307301491&id=1362880914&aec=';
const o=prefix+'HD&l=test', p=o+'&dsid=FAKE_ONLY', s=p.replace('HD','SD'), u=p.replace('HD','UHD');
const offer=(hlsUrl,kind)=>({hlsUrl,kind});
const item=(ordinary=[],personal=[])=>({playable:{itunesMediaApiData:{
  offers:ordinary.map((v,i)=>offer(v,i<2?'buy':'rent')),
  personalizedOffers:personal.map(v=>offer(v,'redownload'))}}});
const box=items=>({id:'uts.col.UpNext',items});
const body=items=>({data:{canvas:{shelves:[box(items)]}}});
const sample=item([o,o.replace('HD','SD'),o,o.replace('HD','SD')],[p,s]);
let passed=0;
function test(f){f();passed++;}
function run(b,url=home,method='GET',status=200,request=false) {
  const out=[],done=[];
  const env={$request:Object.freeze({url,method,headers:Object.freeze({'X-Test':'FAKE_ONLY'})}),
    console:{log:x=>out.push(x)},$done:r=>done.push(JSON.stringify(r))};
  if(!request)env.$response=Object.freeze({body:typeof b==='string'?b:JSON.stringify(b),status,headers:Object.freeze({})});
  script.runInNewContext(env,{timeout:2000});
  assert.deepEqual(done,['{}']);
  if(out.length===0)return null;
  assert.equal(out.length,1);
  assert.match(out[0],/^\[Coco\.Offers\] /);
  assert.doesNotMatch(out[0],/FAKE_ONLY|https?:|1307301491|1362880914|49671218|cookie|bearer|dsid|token|signature|umc\.cmc|@|[a-f0-9]{24}/i);
  const r=JSON.parse(out[0].slice('[Coco.Offers] '.length));
  assert.equal(r.v,'coco-watchnow-20261214-r2');
  if(r.n){
    for(const group of [r.n,r.ordinary,r.personal,r.redownload,r.link,r.owner])
      for(const val of Object.values(group))assert.ok(Number.isSafeInteger(val)&&val>=0);
    for(const g of [r.ordinary,r.personal,r.redownload]){
      assert.equal(g.unique,g.sd+g.hd+g.uhd+g.unknown);
      assert.ok(g.unique<=g.fields && g.ordered<=g.hd6 && g.hd6<=g.hd);
    }
    assert.equal(r.n.main,r.ordinary.fields+r.personal.fields+r.n.other);
    assert.ok(r.redownload.fields<=r.personal.fields);
    if(r.scan==='complete')assert.equal(r.owner.boxes,r.owner.item+r.owner.playables+r.owner.playable+r.owner.other);
  }
  return r;
}
const check=items=>run(body(items));
const rules=[...mod.matchAll(/pattern=([^,]+),/g)].map(m=>new RegExp(m[1]));
test(()=>{
  assert.doesNotMatch(src,/\$persistentStore|\$httpClient|\$notify|\$task|fetch\(|XMLHttpRequest|eval\(|localStorage|document\./);
  assert.equal((mod.match(/^\[/gm)||[]).length,2);
  assert.equal(mod.trim().split('[MITM]')[1].trim(),'hostname = %APPEND% uts-api.itunes.apple.com');
  assert.doesNotMatch(mod,/play-edge|hls-amt|URL Rewrite|http-rewrite|shelves|cma\./i);
  const lines=mod.split('\n').filter(x=>x.startsWith('Coco.Offers.'));
  assert.equal(lines.length,2);assert.equal(rules.length,2);
  assert.ok(lines[0].includes('type=http-request')&&lines[0].includes('requires-body=0'));
  assert.ok(lines[1].includes('type=http-response')&&lines[1].includes('requires-body=1,max-size=4194304'));
  assert.equal(new Set(lines.map(x=>x.split('script-path=')[1])).size,1);
  for(const l of lines)assert.match(l,/script-path=https:\/\/raw\.githubusercontent\.com\/joyharry-cmd\/subtitles\/[a-f0-9]{40}\/experiments\/coco-watchnow-offers\.js$/);
});
for(const url of [home,home+'?v=1&x=FAKE_ONLY',home+'/',home+'#x',home+'2',home.replace('https','http'),
  home.replace('watchNow','tahoma_watchnow'),home.replace('.com','.com.invalid'),home.replace('v3','v2'),
  home.replace('canvases/Roots/watchNow','shelves/uts.col.UpNext'),home.replace('canvases/Roots/watchNow','movies/test'),p])
  test(()=>{
    const ok=url===home||url.startsWith(home+'?');
    assert.ok(rules.every(re=>re.test(url)===ok));
    assert.equal(Boolean(run(body([]),url)),ok);
    assert.equal(Boolean(run(null,url,'GET',200,true)),ok);
  });
test(()=>assert.equal(run(null,home,'GET',200,true).event,'request'));
test(()=>assert.equal(run(body([sample]),home,'POST'),null));
test(()=>{
  const r=check([sample]);
  assert.equal(r.scan,'complete');
  assert.deepEqual([r.n.items,r.n.matched,r.n.main,r.n.unique,r.n.buy,r.n.rent],[1,1,6,4,2,2]);
  assert.deepEqual([r.ordinary.fields,r.ordinary.unique,r.ordinary.account,r.ordinary.hd6],[4,2,0,0]);
  assert.deepEqual([r.personal.fields,r.redownload.unique,r.redownload.account,r.redownload.hd6,r.redownload.ordered],[2,2,2,1,1]);
  assert.deepEqual([r.link.both,r.link.shared,r.link.same,r.link.accountOnly,r.link.accountOrLang,r.link.different],[1,0,0,2,0,0]);
  assert.equal(r.owner.playable,1);
});
test(()=>{const r=check([item([p,p],[p,p])]);assert.equal(r.link.same,1);assert.equal(r.link.shared,1);assert.equal(r.redownload.fields,2);});
test(()=>{const r=check([item([o.replace('l=test','l=other')],[p,s])]);assert.equal(r.link.accountOrLang,1);assert.equal(r.link.different,1);});
test(()=>{const r=check([item([p]),item([],[p])]);assert.equal(r.link.both,0);assert.equal(r.link.shared,0);});
test(()=>{const r=check([{x:item([p]),y:item([],[p])}]);assert.equal(r.link.both,0);assert.equal(r.link.shared,1);assert.equal(r.link.same,0);});
test(()=>{const r=check([item([],[p,s,u,p.replace('HD','FAKE_ONLY')])]);assert.deepEqual([r.personal.hd,r.personal.sd,r.personal.uhd,r.personal.unknown],[1,1,1,1]);});
test(()=>{const r=check([item([],[p+'&token=FAKE_ONLY'])]);assert.deepEqual([r.personal.hint,r.personal.hd6],[1,0]);});
test(()=>{const r=check([item([],[p.replace('dsid=FAKE_ONLY','dsid=')])]);assert.deepEqual([r.personal.account,r.personal.hd6],[0,0]);});
test(()=>{const r=check([item([],[p.replace('l=test&dsid=FAKE_ONLY','dsid=FAKE_ONLY&l=test')])]);assert.deepEqual([r.personal.hd6,r.personal.ordered],[1,0]);});
test(()=>{const r=check([item([],[p.replace('dsid=','%64sid=')])]);assert.deepEqual([r.personal.hd6,r.personal.ordered],[1,0]);});
test(()=>{const a=item([],[p]);a.playable.itunesMediaApiData.personalizedOffers[0].kind='other';assert.equal(check([a]).redownload.fields,0);});
test(()=>{const a=item([],[p]);a.playable.isEntitledToPlay=true;a.playable.isEntitledToPlayOnDevice=false;
  const r=check([{playAction:a}]);assert.deepEqual([r.owner.action,r.owner.entitledYes,r.owner.deviceNo,r.link.actions],[1,1,1,0]);});
test(()=>assert.equal(check([{playables:{FAKE_ONLY:sample.playable}}]).owner.playables,1));
test(()=>assert.equal(check([sample.playable]).owner.item,1));
test(()=>assert.equal(check([{playAction:offer(p)},sample]).link.actionRed,0));
test(()=>assert.equal(check([{...sample,playAction:{playable:{assets:offer(p)}}}]).link.actionRed,1));
test(()=>assert.equal(check([{...sample,playEventDataSource:{contextData:{videosPlayables:[offer(p)]}}}]).link.actionRed,1));
test(()=>assert.equal(check([item([],[p.replace('1362880914','49671218')])]).n.trailer,1));
test(()=>assert.equal(check([{FAKE_ONLY:offer(p)}]).n.other,1));
for(const v of [p.replace('https','http'),p.replace('play-edge.','play-edge-cdn.'),p.replace('.com/','.com.invalid/'),
  p.replace('/hls/','/hls/subscription/'),p.replace('1307301491','0'),p.replace('1362880914','0'),p+'#x'])
  test(()=>assert.equal(check([item([],[v])]).n.main,0));
for(const v of [p+'&%61=1',p+'&id=1362880914',p+'&aec=HD',p+'&dsid=x',p+'&bad%',p+'&x=%xx',p+'x'.repeat(16500)])
  test(()=>{const r=check([item([],[v])]);assert.equal(r.scan,'partial');assert.equal(r.n.main,0);});
for(const code of [304,401,500,0])test(()=>assert.equal(run(body([sample]),home,'GET',code).scan,'non_200'));
test(()=>assert.equal(run({data:{shelf:box([sample])}}).scan,'shape_unknown'));
test(()=>assert.equal(run({data:{canvas:{shelves:[{id:'uts.col.UpNext'}]}}}).scan,'items_unavailable'));
test(()=>assert.equal(run({data:{canvas:{shelves:[{id:'other',items:[sample]}]}}}).scan,'no_target_shelf'));
test(()=>assert.equal(run(undefined).scan,'body_unavailable'));
test(()=>assert.equal(run('x'.repeat(4194305)).scan,'oversize'));
test(()=>assert.equal(run('<html>FAKE_ONLY</html>').scan,'invalid_json'));
test(()=>assert.equal(check([Array(61000).fill('x')]).scan,'limited'));
test(()=>assert.equal(check([item([],Array(260).fill(p))]).scan,'limited'));
test(()=>assert.equal(check([sample]).n.main,6));
console.log('PASS '+passed+' synthetic checks');
