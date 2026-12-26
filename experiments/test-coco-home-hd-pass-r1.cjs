// Node 18+ only. All client, clock, storage and network calls are simulated.
// No actual upstream requests. Optional local verification reads snapshots without printing them.
'use strict'
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto').webcrypto
const name='coco-home-hd-pass-r1', read=ext=>fs.readFileSync(path.join(__dirname,name+'.'+ext),'utf8')
const script=new vm.Script(read('js')), rules=read('module').split(/\r?\n/)
const rx=kind=>new RegExp(rules.find(l=>l.includes('.R1.'+kind+' =')).split('pattern=')[1].split(',requires-body')[0])
const home='https://uts-api.itunes.apple.com/uts/v3/canvases/Roots/watchNow'
const base='https://hls-amt.itunes.apple.com/__coco_home_hd_r1/',control=base+'control'
const plain='https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/playlist.m3u8?cc=ZZ&a=1307301491&id=1362880914&aec=HD&l=test'
const personal=plain+'&dsid=TEST_ONLY', flags='?supportsInterstitials=true&useInterstitialForFirstPlaySequenceItem=false'
const lines=['#EXTM3U','#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="1307301491"',
 '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="g",LANGUAGE="es-419",URI="https://example.invalid/es.m3u8"',
 '#EXT-X-CONTENT-STEERING:SERVER-URI="data:application/json,e30=",PATHWAY-ID="ap"',
 '#EXT-X-STREAM-INF:BANDWIDTH=111,SUBTITLES="g",PATHWAY-ID="ap"',
 'https://vod-ap-amt.tv.apple.com/fixture/P1362880914_A1307301491_video.m3u8?fixture=LOCAL_SIM']
const good=lines.join('\r\n')+'\r\n'
let pass=0, current='setup'
function ok(v){if(!v)throw Error('failed')}
function test(label,fn){current=label;fn();pass++}
function data(){
  const part=(kind,hlsUrl)=>({kind,hlsUrl})
  const p={isEntitledToPlay:true,isEntitledToPlayOnDevice:true,itunesMediaApiData:{
    offers:[part('buy',plain),part('rent',plain),part('buy',plain.replace('HD','SD')),part('rent',plain.replace('HD','SD'))],
    personalizedOffers:[part('redownload',personal.replace('HD','SD')),part('redownload',personal)]}}
  return {data:{canvas:{shelves:[{id:'uts.col.UpNext',items:[{card:{playable:p},title:'测试'}]}]}},
    untouched:{hlsUrl:plain.replace('1362880914','49671218'),marker:'TEST_ONLY'}}
}
const p=x=>x.data.canvas.shelves[0].items[0].card.playable
const offers=x=>p(x).itunesMediaApiData.personalizedOffers
const src=x=>offers(x)[1].hlsUrl
function env(){
  const store={},logs=[],calls=[]
  const state={t:1e10,store,logs,calls}
  function invoke(url,opt={}){
    const done=[],timers=[]
    const context={
      $request:{url,method:opt.method||'GET',headers:{Cookie:'TEST_ONLY',Authorization:'TEST_ONLY'}},
      $done:x=>done.push(JSON.parse(JSON.stringify(x))),
      $persistentStore:{read:k=>store[k],write:(v,k)=>{if(state.writeFail)return false;store[k]=v;return true}},
      $httpClient:{get:(params,reply)=>{calls.push(params);if(opt.pending){state.reply=reply;return}
        if(opt.throws)throw Error('TEST_ONLY')
        reply(opt.error||null,{statusCode:opt.code||200},opt.reply??good)}},
      console:{log:s=>{ok(s.startsWith('[Coco.HomeHD] '));ok(!/TEST_ONLY|LOCAL_SIM|dsid|https?:|authorization|cookie|[a-f0-9]{32}/i.test(s));logs.push(JSON.parse(s.slice(s.indexOf('{'))))}},
      Date:{now:()=>state.t},crypto:opt.noCrypto?undefined:crypto,
      setTimeout:f=>{timers.push(f);return timers.length},clearTimeout:id=>timers[id-1]=null
    }
    if(opt.body!==undefined)context.$response={status:opt.status||200,body:opt.body,headers:{'Content-Encoding':'gzip','content-length':'5',ETag:'marker','Content-Type':'application/json'}}
    script.runInNewContext(context,{timeout:2000})
    if(opt.pending)return {done,timeout:timers[0]}
    ok(done.length===1)
    return done[0]
  }
  const click=verb=>{
    const page=invoke(control).response
    ok(page.status===200 && !/TEST_ONLY|dsid|LOCAL_SIM|play-edge/i.test(page.body))
    const url=page.body.match(new RegExp('action="([^"]+/'+verb+'/[a-f0-9]{32})"'))[1]
    ok(rx('Local').test(url))
    const reply=invoke(url,{method:'POST'}).response
    ok(reply.status===200 && !/TEST_ONLY/.test(reply.body))
    return url
  }
  function ready(){
    click('arm')
    const v=invoke(home+'?fixture=yes',{body:JSON.stringify(data())})
    const url=src(JSON.parse(v.body))
    ok(url.startsWith(base+'master/')&&rx('Local').test(url+flags)&&!/[?&]|TEST_ONLY|dsid/i.test(url))
    return url
  }
  return Object.assign(state,{invoke,click,ready})
}
function main(){
  test('fixed rules',()=>{
    const pins=rules.filter(l=>l.includes('script-path=')).map(l=>l.split('script-path=')[1])
    ok(pins.length===2&&pins[0]===pins[1]&&/^https:\/\/raw\.githubusercontent\.com\/joyharry-cmd\/subtitles\/[0-9a-f]{40}\/experiments\/coco-home-hd-pass-r1\.js$/.test(pins[0]))
    ok(rules.filter(l=>l.startsWith('hostname')).join()==='hostname = %APPEND% uts-api.itunes.apple.com, hls-amt.itunes.apple.com')
    ok(!read('module').includes('play-edge')&&rx('Local').test(control)&&rx('Home').test(home+'?a=b'))
    for(const s of [home+'More',home.replace('watchNow','other'),home.replace('uts-api','x'),base+'other'])ok(!rx('Home').test(s)&&!rx('Local').test(s))
  })
  test('off until explicit POST, nonce expires, replays blocked',()=>{
    const e=env()
    ok(!e.invoke(home,{body:JSON.stringify(data())}).body)
    ok(e.invoke(control,{noCrypto:true}).response.status===503)
    ok(e.invoke(base+'arm/'+'0'.repeat(32),{method:'POST'}).response.status===403)
    const first=e.click('arm')
    ok(e.invoke(first,{method:'POST'}).response.status===403)
    e.t+=90000
    ok(!e.invoke(home,{body:JSON.stringify(data())}).body)
  })
  test('unique literal edit with escaped slashes, nested item and large integer',()=>{
    const e=env();e.click('arm')
    const body=JSON.stringify(data()).replace('"测试"','900719925474099312345').replaceAll('/','\\/')
    const out=e.invoke(home,{body})
    const url=src(JSON.parse(out.body))
    ok(out.body.replace(JSON.stringify(url),JSON.stringify(personal).replaceAll('/','\\/'))===body)
    ok(!out.headers.ETag&&!out.headers['Content-Encoding']&&!out.headers['content-length']&&out.headers['Cache-Control'].includes('no-store'))
    ok(!e.invoke(home,{body}).body && !e.calls.length)
    ok(!JSON.stringify(e.store).match(/Cookie|Authorization|untouched/i))
  })
  const negatives={
    'no entitlement':x=>delete p(x).isEntitledToPlay,'off-device':x=>p(x).isEntitledToPlayOnDevice=false,
    'same address twice':x=>offers(x).push({...offers(x)[1]}),
    'elsewhere':x=>x.another={hlsUrl:personal},
    'other shelf':x=>x.data.canvas.shelves[0].id='other',
    'action subtree':x=>{const i=x.data.canvas.shelves[0].items[0];i.playAction=i.card;delete i.card},
    'unpaired':x=>p(x).itunesMediaApiData.offers=[],
    'ordinary only':x=>offers(x).pop(),
    'bad type':x=>offers(x)[1].kind='buy',
    'nonmatching parent':x=>{const i=x.data.canvas.shelves[0].items[0].card;i.playables=[i.playable];delete i.playable},
    'too deep':x=>{let a=x.data.canvas.shelves[0].items[0];for(let j=0;j<40;j++)a=a.inner={}}
  }
  for(const [n,f] of Object.entries(negatives))test(n,()=>{
    const e=env();e.click('arm');const x=data();f(x)
    ok(!e.invoke(home,{body:JSON.stringify(x)}).body&&!e.calls.length)
  })
  for(const [i,url] of [personal.replace('1362880914','49671218'),personal.replace('1307301491','1'),
    personal.replace('/hls/','/hls/subscription/'),personal.replace('HD','UHD'),plain,personal+'&id=1',
    personal+'&t=TEST_ONLY',personal.replace('play-edge','other'),personal.replace('TEST_ONLY',''),
    personal.replace('cc=ZZ','cc=%5A%5A'),personal.replace('itunes.apple.com/','itunes.apple.com.example/'),
    personal.replace('aec=HD&l=test','l=test&aec=HD'),personal+'#x'].entries())test('source guard '+i,()=>{
    const e=env();e.click('arm');const x=data();offers(x)[1].hlsUrl=url
    ok(!e.invoke(home,{body:JSON.stringify(x)}).body)
  })
  test('JSON, status, method, storage',()=>{
    const e=env();e.click('arm');const body=JSON.stringify(data())
    for(const opts of [{body:'{'},{body,status:304},{body,method:'POST'},{body:'{}'},{body:'A'.repeat(4194305)}])ok(!e.invoke(home,opts).body)
    e.writeFail=true;ok(!e.invoke(home,{body}).body)
  })
  function verify(text) {
    const e=env(), url=e.ready(), r=e.invoke(url+flags,{reply:text}).response
    ok(r.status===200&&r.body===text&&r.headers['Content-Type']==='application/vnd.apple.mpegurl')
    const opts=e.calls[0]
    ok(opts.url===personal+'&'+flags.slice(1)&&opts['auto-redirect']===false)
    ok(Object.keys(opts.headers).sort().join(',')==='Accept,Accept-Encoding')
    ok(e.logs.slice(-3).map(l=>l.event).join()==='bridge_hit,upstream,returned')
    ok(e.invoke(control).response.body.includes('已向小火箭提交'))
    e.click('reset')
    ok(!JSON.stringify(e.store).includes('TEST_ONLY')&&e.invoke(url).response.status===410&&e.calls.length===1)
  }
  test('CRLF passthrough, extra flags, cleanup',()=>verify(good))
  for(const [i,opt] of [{reply:'<html>bad</html>'},{reply:'{"error":0}'},{reply:''},
    {reply:'#EXTM3U\n#EXTINF:3,\ns.ts'},{code:302},{code:401},{code:403},{code:500},{throws:true},{error:'TEST_ONLY'},
    {reply:good.replace('1307301491','2')},{reply:good.replace('P1362880914','P49671218')},
    {reply:good.replace('https://example.invalid/','')},{reply:good.replace('#EXT-X-STREAM-INF:','#no:')}].entries())
    test('upstream rejection '+i,()=>{
      const e=env(), url=e.ready(),r=e.invoke(url,opt).response
      ok(r.status===502&&!e.logs.some(x=>x.event==='returned')&&!r.body.includes('TEST_ONLY'))
    })
  test('outer extras, duplicate query keys, stale slots',()=>{
    const e=env(), url=e.ready()
    for(const q of ['?src=x',flags+'&supportsInterstitials=1','?unknown=TEST_ONLY','?supportsInterstitials=bogus']){
      ok(e.invoke(url+q).response.status===400)
    }
    ok(e.invoke(url.replace(/\/[a-f0-9]{32}\./,'/'+'0'.repeat(32)+'.')).response.status===410)
    e.t+=180001
    ok(e.invoke(url).response.status===410&&!e.calls.length&&!JSON.stringify(e.store).includes('TEST_ONLY'))
  })
  test('timeout then late success only finishes once',()=>{
    const e=env(),url=e.ready(),job=e.invoke(url,{pending:true})
    job.timeout();e.reply(null,{status:200},good)
    ok(job.done.length===1&&job.done[0].response.status===502)
  })
  test('reset during callback',()=>{
    const e=env(),url=e.ready(),job=e.invoke(url,{pending:true})
    e.click('reset');e.reply(null,{status:200},good)
    ok(job.done.length===1 && job.done[0].response.status===410 && !JSON.stringify(e.store).includes('TEST_ONLY'))
  })
  console.log('Synthetic checks passed:',pass)
  if(process.argv[2]){
    for(const n of ['coco_playlist_3.m3u8','playlist_coco.m3u8']){
      test('private offline text equality',()=>verify(fs.readFileSync(path.join(process.argv[2],n),'utf8')))
    }
    console.log('Two local Master texts returned unchanged by the mocked client.')
  }
}
try{main()}catch(_){console.error('Failed check:',current);process.exitCode=1}
