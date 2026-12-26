// Run from this directory with Node >=18. Network is always mocked.
// Optional args: private snapshot folder, then local dual-track vtt folder.
'use strict'
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto').webcrypto
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8')
const core=new vm.Script(read('coco-store-dual-r1.js')), zh=new vm.Script(read('coco-store-dual-zh-r1.js'))
const mod=read('coco-store-dual-r1.module'), rules=mod.split('\n').filter(l=>l.includes('pattern=')).map(l=>({
  target:l.split(' =')[0].split('.').pop(), re:new RegExp(l.split('pattern=')[1].split(',requires-body')[0]),
  script:l.split('script-path=')[1].trim()}))
const uts='https://uts-api.itunes.apple.com/uts/v3/canvases/Roots/watchNow', host='https://hls-amt.itunes.apple.com'
const master=host+'/__apple_movie_master/2017-coco/', control=master+'clear'
const origin='https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/'
const source=origin+'playlist.m3u8?cc=ZZ&a=1307301491&id=1362880914&aec=HD&l=test'
const personal=source+'&dsid=TEST_ONLY', sd=s=>s.replace('=HD','=SD')
const values=[source,sd(source),source,sd(source),personal,sd(personal)]
const other=[source.replace('1362880914','49671218'),source.replace('1307301491','5'),source.replace('/hls/','/hls/subscription/'),source.replace('play-edge','another'),source+'&id=1362880914',source+'&mainAssetAdamId=3',source+'#no',source.replace('itunes.apple.com','itunes.apple.com.example'),source.replace('HD','%0d'),source.replace('?cc','?%61=1&cc')]
const seed={title:'Fixture',n:12345,offers:values.slice(0,4).map(hlsUrl=>({hlsUrl})),personalizedOffers:values.slice(4).map(hlsUrl=>({hlsUrl})),extra:other.map(hlsUrl=>({hlsUrl})),notHls:source}
const fixture=JSON.stringify({data:{canvas:{shelves:[{items:[{playable:{itunesMediaApiData:seed}}]}]}}}).replace('12345','900719925474099312345')
const paths=['ap','fa','ak']
const simple=['#EXTM3U','#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="1307301491"',
  '#EXT-X-CONTENT-STEERING:SERVER-URI="data:application/json,e30=",PATHWAY-ID="ap"',
  ...paths.map(p=>'#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s-'+p+'",LANGUAGE="es-419",FORCED=NO,PATHWAY-ID="'+p+'",URI="https://media.invalid/'+p+'.m3u8"'),
  ...paths.flatMap(p=>['#EXT-X-STREAM-INF:BANDWIDTH=500000,PATHWAY-ID="'+p+'",SUBTITLES="s-'+p+'"','https://media.invalid/'+p+'-video.m3u8']),''].join('\r\n')
const attr=(l,k)=>l.match(new RegExp('(?:^|[:,])'+k+'="([^"]*)"'))?.[1]
let current='setup',checks=0
function ok(v){if(!v)throw Error('check')}
function test(name,f){current=name;f();checks++}
function env(){
  const store={},logs=[],calls=[]
  const e={now:1e10,logs,calls,store}
  function invoke(url,opt={}){
    let responses=[],timer
    const ctx={URL,crypto,Date:{now:()=>e.now},$request:{url,method:opt.method||'GET',
      headers:{'User-Agent':'test','Accept-Language':'en',Cookie:'TEST_ONLY','X-Apple-ID':'TEST_ONLY',Authorization:'TEST_ONLY',Range:'bytes=0-1'}},
      $done:x=>responses.push(JSON.parse(JSON.stringify(x))),
      console:{log:s=>{logs.push(s)}},$persistentStore:{read:k=>store[k],write:(v,k)=>{if(opt.failWrite)return false;store[k]=v;return true}},
      setTimeout:f=>{timer=f;return 1},clearTimeout:()=>{timer=null},
      $httpClient:{get:(p,cb)=>{calls.push(p);if(opt.pending){e.reply=cb;return}
        if(opt.throws)throw Error('TEST_ONLY')
        cb(opt.error||null,{statusCode:opt.code||200},opt.upstream??simple)}}}
    if(opt.body!==undefined)ctx.$response={status:opt.code||200,body:opt.body}
    const act=rules.filter(r=>r.re.test(url))
    ok(act.length===1)
    const selected=act[0].script.endsWith('-zh-r1.js')?zh:core
    selected.runInNewContext(ctx,{timeout:2000})
    ok(!logs.some(s=>!s.startsWith('[Coco.Direct] ')||/TEST_ONLY|https?:|[a-f0-9]{32}|cookie|authorization|dsid|token/i.test(s)))
    if(opt.pending)return {timer,responses}
    ok(responses.length===1)
    return responses[0]
  }
  function rewrite(){
    const r=invoke(uts,{body:fixture})
    ok(r.body.includes('900719925474099312345'))
    const x=JSON.parse(r.body).data.canvas.shelves[0].items[0].playable.itunesMediaApiData
    ok(JSON.stringify(x.extra)===JSON.stringify(seed.extra)&&x.notHls===source)
    const urls=[...x.offers,...x.personalizedOffers].map(o=>o.hlsUrl)
    ok(urls.length===6&&new Set(urls).size===4&&urls.every(u=>u.startsWith(master)&&!/dsid|TEST_ONLY|play-edge/.test(u)))
    ok(!invoke(uts,{body:r.body}).body)
    return urls
  }
  return Object.assign(e,{invoke,rewrite})
}
function dual(input,expected){
  const e=env(),u=e.rewrite()[4]
  const r=e.invoke(u,{upstream:input}).response
  ok(r.status===200&&r.headers['Content-Type']==='application/vnd.apple.mpegurl')
  const rows=r.body.split(/\r?\n/),added=rows.filter(l=>attr(l,'LANGUAGE')==='zh-Hans')
  ok(added.length===3&&rows.filter(l=>!added.includes(l)).join('\n')===input.replace(/\r/g,''))
  ok(new Set(added.map(l=>attr(l,'STABLE-RENDITION-ID'))).size===1&&attr(added[0],'STABLE-RENDITION-ID'))
  ok(new Set(added.map(l=>attr(l,'URI'))).size===1)
  for(const p of paths){
    const videos=rows.filter(l=>l.startsWith('#EXT-X-STREAM-INF:')&&attr(l,'PATHWAY-ID')===p)
    const z=added.find(l=>attr(l,'PATHWAY-ID')===p)
    ok(z&&videos.length===expected&&videos.every(l=>attr(l,'SUBTITLES')===attr(z,'GROUP-ID')))
    ok(rows.some(l=>attr(l,'LANGUAGE')==='es-419'&&attr(l,'GROUP-ID')===attr(z,'GROUP-ID')&&attr(l,'URI')!==attr(z,'URI')))
    ok(z.includes('NAME="简体中文"')&&z.includes('FORCED=NO'))
  }
  ok(e.invoke(u,{upstream:r.body}).response.body===r.body)
  const playlist=e.invoke(attr(added[0],'URI')).response
  ok(playlist.status===200&&playlist.headers['Content-Type']==='application/vnd.apple.mpegurl')
  const pl=playlist.body.split('\n')
  const parts=pl.filter(l=>l&&!l.startsWith('#'))
  ok(parts.length===96&&new Set(parts).size===96&&pl.includes('#EXT-X-TARGETDURATION:601'))
  ok(pl.filter(l=>l==='#EXT-X-DISCONTINUITY').length===1&&pl[pl.indexOf(parts[95])-2]==='#EXT-X-DISCONTINUITY')
  const times=pl.filter(l=>l.startsWith('#EXTINF:')).map(l=>Math.round(parseFloat(l.slice(8))*1000))
  ok(times.reduce((a,b)=>a+b,0)===6304648)
  if(process.argv[2]){
    const v=fs.readFileSync(path.join(process.argv[2],'P1362880914_A1307301491_es-419_subtitles_V2_B24780398.m3u8'),'utf8')
    const tags=s=>s.split(/\r?\n/).filter(l=>l.startsWith('#')).join('\n')
    ok(tags(v)===tags(playlist.body))
  }
  for(let i=0;i<96;i++){
    const sub=e.invoke(parts[i]).response
    ok(sub.status===200&&sub.headers['Content-Type'].startsWith('text/vtt')&&sub.body.startsWith('WEBVTT'))
    if(i<95&&process.argv[3])ok(sub.body===fs.readFileSync(path.join(process.argv[3],'zh-'+i+'.vtt'),'utf8'))
    if(i===95)ok(!sub.body.includes('-->'))
  }
  ok(e.invoke(parts[0].replace('coco-0','coco-96')).response.status===404)
  ok(e.invoke(parts[0].replace('coco-d1','other')).response.status===400)
}
function main(){
  test('rules and pins',()=>{
    ok(rules.length===5&&rules.every(r=>/^https:\/\/raw\.githubusercontent\.com\/joyharry-cmd\/subtitles\/[a-f0-9]{40}\/experiments\/coco-store-dual(?:-zh)?-r1\.js$/.test(r.script)))
    ok(new Set(rules.map(r=>r.script)).size===2)
    ok(!/play-edge|URL Rewrite|vod-.+-amt/.test(mod))
    ok(mod.split('\n').filter(l=>l.startsWith('hostname')).join()==='hostname = %APPEND% uts-api.itunes.apple.com, hls-amt.itunes.apple.com')
  })
  for(const n of [1,2,3]){
    test('UTS v'+n,()=>{
      const e=env(),body=fixture.replaceAll('/','\\/')
      const u=uts.replace('/v3/','/v'+n+'/')
      const r=e.invoke(u,{body})
      ok(r.body&&r.body.includes('900719925474099312345'))
    })
  }
  test('all offers, same sources reuse IDs, no header transfer',()=>{
    const e=env(),urls=e.rewrite()
    ok(JSON.stringify(urls)===JSON.stringify(e.rewrite()))
    for(let i=0;i<6;i++){
      ok(e.invoke(urls[i]+'&supportsInterstitials=true&useInterstitialForFirstPlaySequenceItem=false&other=TEST_ONLY').response.status===200)
      const call=e.calls[i]
      ok(call.url===values[i]+'&supportsInterstitials=true&useInterstitialForFirstPlaySequenceItem=false')
      ok(!JSON.stringify(call.headers).includes('TEST_ONLY')&&!call.headers.Range)
    }
    ok(e.invoke(urls[0]+'&src=bad').response.status===400)
    e.now+=10800001
    ok(e.invoke(urls[4]).response.status===410)
    ok(!JSON.stringify(e.store).includes('TEST_ONLY'))
  })
  test('alternate asset ID and host',()=>{
    const e=env(),s=source.replace('play-edge','play').replace('&a=','&mainAssetAdamId=')
    const u=JSON.parse(e.invoke(uts,{body:JSON.stringify({hlsUrl:s})}).body).hlsUrl
    ok(e.invoke(u).response.status===200&&e.calls[0].url===s)
  })
  test('no changes on untargeted, bad response or write error',()=>{
    const e=env()
    for(const options of [{body:'{'},{body:'{"hlsUrl":1362880914'},{body:fixture,code:304},{body:fixture,failWrite:true},
      {body:JSON.stringify(seed.extra)},{body:JSON.stringify({url:source})}])ok(!e.invoke(uts,options).body)
    ok(!e.calls.length)
  })
  test('synthetic full playback route',()=>dual(simple,1))
  test('relative paths',()=>{
    const e=env(),u=e.rewrite()[0]
    const r=e.invoke(u,{upstream:simple.replace('https://media.invalid/ap-video.m3u8','ap-video.m3u8')}).response
    ok(r.body.includes(origin+'ap-video.m3u8'))
  })
  test('reset tool',()=>{
    const e=env(),u=e.rewrite()[0]
    const action=e.invoke(control).response.body.match(/action="([^"]+)"/)[1]
    ok(e.invoke(action,{method:'POST'}).response.status===200)
    ok(e.invoke(action,{method:'POST'}).response.status===403)
    ok(e.invoke(u).response.status===410)
    ok(!JSON.stringify(e.store).includes('TEST_ONLY'))
  })
  const errors=[{code:401},{code:302},{code:500},{error:'TEST_ONLY'},{throws:true},{upstream:'<html>'},
    {upstream:'{}'},{upstream:'#EXTM3U\n#EXTINF:1,\np.ts'},{upstream:simple.replace('1307301491','1')},
    {upstream:simple.replace('PATHWAY-ID="fa"','PATHWAY-ID="no"')}]
  errors.forEach((opt,i)=>test('upstream failure '+i,()=>{
    const e=env(),r=e.invoke(e.rewrite()[0],opt).response
    ok(r.status===502&&!r.body.includes('TEST_ONLY'))
  }))
  test('timeout with late callback',()=>{
    const e=env(),r=e.invoke(e.rewrite()[0],{pending:true})
    r.timer();e.reply(null,{status:200},simple)
    ok(r.responses.length===1&&r.responses[0].response.status===504)
  })
  console.log('Offline tests passed:',checks)
  if(process.argv[2]){
    for(const file of ['coco_playlist_3.m3u8','playlist_coco.m3u8']){
      test('local input '+file,()=>dual(fs.readFileSync(path.join(process.argv[2],file),'utf8'),92))
    }
    console.log('Two local Masters and V2 playlist tags matched. No HTTP requests.')
    if(process.argv[3])console.log('All 95 VTT bodies matched the local files byte for byte.')
  }
}
try{main()}catch(_){console.error('Failed check:',current);process.exitCode=1}
