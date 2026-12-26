// Coco, purchased HD, iPhone home Up Next. Isolated opt-in pass-through, no subtitle changes.
// Never log input strings, exception messages, request headers, URLs or identifiers.
(function () {
  'use strict';
  var version = 'home-hd-r1', key = 'Coco.HomeHD.R1.session', formKey = 'Coco.HomeHD.R1.form';
  var base = 'https://hls-amt.itunes.apple.com/__coco_home_hd_r1/';
  var route = /^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v3\/canvases\/Roots\/watchNow(?:\?[^#\s]*)?$/;
  var raw = String($request.url || ''), isHome = route.test(raw), finished = false;
  var controlPath = raw.indexOf(base) === 0 ? raw.slice(base.length) : '';
  var validID = /^[a-f0-9]{32}$/;
  var srcPattern = /^https:\/\/play-edge\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?cc=[A-Za-z]{2}&a=1307301491&id=1362880914&aec=HD&l=[a-zA-Z0-9_-]{1,32}&dsid=[a-zA-Z0-9._-]{1,64}$/;
  function validSource(s) { return typeof s === 'string' && srcPattern.test(s) && !/\s/.test(s); }
  function obj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function log(event, data) {
    var r = data || {};
    r.event=event; r.v=version; r.at=Date.now();
    try { console.log('[Coco.HomeHD] ' + JSON.stringify(r)); } catch (_) {}
  }
  function done(o) { if (!finished) { finished=true; $done(o); } }
  function send(status,body,type) {
    done({response:{status:status, headers:{
      'Content-Type':type || 'text/plain; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
      'Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
    },body:body}});
  }
  function fail(code,status) {
    log('failed',{reason:code});
    send(status || 502,'Coco experiment stopped. Open the control page to reset.');
  }
  function skip(why) { log('unchanged',{reason:why}); done({}); }
  function save(name,record) {
    var value=JSON.stringify(record);
    if ($persistentStore.write(value,name)!==true || $persistentStore.read(name)!==value) throw Error();
  }
  function read(name) {
    var data=$persistentStore.read(name);
    if (!data) return {};
    var r=JSON.parse(data);
    if (!obj(r)) throw Error();
    return r;
  }
  function load() {
    var s=read(key), t=Date.now();
    if (!s.mode) return {};
    var duration=s.mode==='armed'?90000:s.mode==='mapped'?180000:0;
    if (!duration || typeof s.id!=='string' || !validID.test(s.id) || typeof s.start!=='number' ||
        s.start>t || s.start+duration<=t || (s.mode==='mapped' && !validSource(s.src))) {
      save(key,{}); return {};
    }
    return s;
  }
  function randomID() {
    var a=new Uint8Array(16), out='';
    crypto.getRandomValues(a);
    for (var i=0;i<a.length;i++) out+=('0'+a[i].toString(16)).slice(-2);
    if (!validID.test(out) || /^0+$/.test(out)) throw Error();
    return out;
  }
  function form(label,action,nonce) {
    return '<form method="post" action="'+base+action+'/'+nonce+'"><button type="submit">'+label+'</button></form>';
  }
  function page(note) {
    var nonce=randomID();
    save(formKey,{nonce:nonce,start:Date.now()});
    var s=load(), text='未开启，首页不改写。';
    if (s.mode==='armed') text='已开启。90 秒内从 Apple TV 首页待播卡片直接播放《Coco》。';
    if (s.mode==='mapped') text='已选中一次 HD 报价。地址映射最多有效 3 分钟。';
    var end=s.mode==='mapped' && s.stage==='returned'?'已向小火箭提交原样主清单，请另核对实际播放。':
      s.mode==='mapped' && s.stage==='hit'?'已收到桥接请求。':
      s.mode==='mapped' && s.stage==='failed'?'上游验证失败，请停止并清除。':'';
    log('control',{state:s.mode||'off'});
    send(200,'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<title>Coco HD</title><h2>Coco · '+version+'</h2><p>'+note+'</p><p>'+text+'</p><p>'+end+'</p>'+
      '<p>仅限本机实验。临时地址可能被 Apple TV 缓存。小火箭本地暂存含账户参数的源地址，测试结束请先清除。</p>'+
      (!s.mode?form('开启一次（90 秒）','arm',nonce):'')+
      '<p><a href="'+base+'control">刷新状态</a></p>'+form('停止并清除映射','reset',nonce)+
      '<p>请勿分享完整请求或截图中的播放地址。</p></html>','text/html; charset=utf-8');
  }
  function controls() {
    var method=$request.method;
    if (method==='GET' && controlPath==='control') return page('本地控制页已响应');
    var m=/^(arm|reset)\/([a-f0-9]{32})$/.exec(controlPath);
    if (!m || method!=='POST') return send(405,'Open the control page.');
    var f=read(formKey), now=Date.now();
    if (f.nonce!==m[2] || typeof f.start!=='number' || now<f.start || now-f.start>300000)
      return send(403,'Refresh the control page.');
    save(formKey,{});
    if (m[1]==='reset') {
      save(key,{}); log('reset'); return page('本机实验映射已清除，未清除 Apple TV 自身的缓存。');
    }
    if (typeof $httpClient==='undefined' || typeof $httpClient.get!=='function') return send(503,'HTTP client unavailable. Test remains off.');
    if (load().mode) return page('已有测试，请先清除。');
    save(key,{mode:'armed',start:now,id:randomID()});
    log('armed'); return page('已准备好一次测试');
  }
  // The earlier read-only trace proves a path suffix, not the depth inside an item.
  function locate(root) {
    var canvas=root && root.data && root.data.canvas;
    if (!canvas || !Array.isArray(canvas.shelves)) return {why:'shape'};
    var shelves=canvas.shelves.filter(function(s){return obj(s)&&s.id==='uts.col.UpNext';});
    if (shelves.length!==1 || !Array.isArray(shelves[0].items)) return {why:'shelf'};
    var seen=0, limit=false, hits=[];
    function walk(x,d,blocked) {
      if (++seen>60000 || d>32) {limit=true;return;}
      if (!x || typeof x!=='object' || limit) return;
      var keys=Object.keys(x);
      for (var j=0;j<keys.length && !limit;j++) {
        var k=keys[j], v=x[k];
        var reject=blocked || /^(playAction|playEventDataSource|videosPlayables|offers|personalizedOffers|trailers?|backgroundVideo|previews?)$/.test(k);
        if (k==='playable' && obj(v) && obj(v.itunesMediaApiData)) {
          var box=v.itunesMediaApiData;
          if (Array.isArray(box.personalizedOffers)) {
            for(var i=0;i<box.personalizedOffers.length;i++) {
              var offer=box.personalizedOffers[i];
              if (!obj(offer) || !validSource(offer.hlsUrl)) continue;
              var plain=offer.hlsUrl.split('&dsid=')[0];
              var paired=Array.isArray(box.offers) && box.offers.some(function(other) {
                return obj(other) && (other.kind==='buy'||other.kind==='rent') && other.hlsUrl===plain;
              });
              hits.push({offer:offer,ok:!reject && v.isEntitledToPlay===true && v.isEntitledToPlayOnDevice===true &&
                typeof offer.kind==='string' && /^redownload$/i.test(offer.kind) && paired});
              if (hits.length>1) return;
            }
          }
        }
        if (hits.length>1) return;
        walk(v,d+1,reject);
      }
    }
    walk(shelves[0].items,0,false);
    if (limit) return {why:'limit'};
    if (hits.length!==1) return {why:hits.length?'ambiguous':'no_hd'};
    return hits[0].ok?hits[0]:{why:'context'};
  }
  // Preserve unrelated bytes, including integer literals beyond JS safe precision.
  function replaceOne(body,root,offer,bridge) {
    var re=/"hlsUrl"\s*:\s*("(?:[^"\\]|\\.)*")/g, m, start=-1, end;
    while ((m=re.exec(body))) {
      if (JSON.parse(m[1])!==offer.hlsUrl) continue;
      if (start!==-1) return null;
      start=re.lastIndex-m[1].length; end=re.lastIndex;
    }
    if (start<0) return null;
    var changed=body.slice(0,start)+JSON.stringify(bridge)+body.slice(end);
    offer.hlsUrl=bridge;
    if (JSON.stringify(JSON.parse(changed))!==JSON.stringify(root)) return null;
    return changed;
  }
  function home() {
    if ($request.method!=='GET' || typeof $response==='undefined') return done({});
    var s=load();
    if (s.mode!=='armed') return done({});
    var code=Number($response.status||$response.statusCode);
    log('home',{status:code>=100&&code<=599?code:0});
    if (code!==200) return skip('status');
    var body=$response.body;
    if (typeof body!=='string'||!body||body.length>4194304) return skip('body');
    var root=JSON.parse(body), selected=locate(root);
    if (selected.why) return skip(selected.why);
    var slot=randomID(), address=selected.offer.hlsUrl;
    var result=replaceOne(body,root,selected.offer,base+'master/'+slot+'.m3u8');
    if (!result) return skip('not_unique');
    var current=load();
    if (current.mode!=='armed'||s.id!==current.id) return skip('closed');
    var headers={}, original=$response.headers || {};
    Object.keys(original).forEach(function(k) {
      if (!/^(?:content-length|content-encoding|transfer-encoding|etag|last-modified|age|expires|cache-control|content-md5|digest)$/i.test(k))
        headers[k]=original[k];
    });
    headers['Cache-Control']='private, no-store, max-age=0';
    save(key,{mode:'mapped',id:slot,src:address,start:Date.now(),stage:'ready'});
    log('rewritten',{fields:1});
    return done({body:result,headers:headers});
  }
  function forwarded(q) {
    if (!q) return '';
    var seen=Object.create(null), parts=q.split('&');
    if (parts.length>2) return null;
    for (var i=0;i<parts.length;i++) {
      var match=/^(supportsInterstitials|useInterstitialForFirstPlaySequenceItem)=(?:true|false|1|0)$/.exec(parts[i]);
      if (!match || seen[match[1]]) return null;
      seen[match[1]]=true;
    }
    return '&'+q;
  }
  function inspect(body) {
    if (typeof body!=='string'||!body.length||body.length>4194304) return 'body';
    if (!/^#EXTM3U\r?\n/.test(body)||/^#EXTINF:/m.test(body)||/\x00/.test(body)) return 'not_master';
    var lines=body.split(/\r?\n/), count=0, feature=0;
    for (var i=0;i<lines.length;i++) {
      var l=lines[i];
      if (!l) continue;
      if (l[0]!=='#') {
        if (!/^https:\/\/[^\s]+$/.test(l)) return 'relative_uri';
        continue;
      }
      if (/^#EXT-X-SESSION-DATA:/.test(l) && /[:,]DATA-ID="com\.apple\.hls\.feature\.adam-id"(?:,|$)/.test(l)) {
        if (!/[:,]VALUE="1307301491"(?:,|$)/.test(l)) return 'wrong_movie';
        feature++;
      }
      if (/^#EXT-X-STREAM-INF:/.test(l)) {
        if (!lines[i+1] || !/^https:\/\/vod-(?:ap|fa|ak)-amt\.tv\.apple\.com\/[^?#\s]*\/P1362880914_A1307301491[^/?#\s]*\.m3u8(?:\?[^\s#]*)?$/.test(lines[i+1]))
          return 'unexpected_variant';
        count++;
      }
      var re=/(?:^|[:, ])(?:[A-Z0-9-]*URI)="([^"]*)"/g,m;
      while ((m=re.exec(l))) if (!/^(?:https:\/\/|data:|skd:)/i.test(m[1])) return 'relative_uri';
    }
    return feature===1 && count>0 ? '' : 'missing_identity';
  }
  function mark(id,stage) {
    var s=load();
    if (s.mode!=='mapped'||s.id!==id) return false;
    s.stage=stage; save(key,s); return true;
  }
  function bridge() {
    log('bridge_hit');
    var m=/^master\/([a-f0-9]{32})\.m3u8(?:\?([^#\s]*))?$/.exec(controlPath);
    if (!m || $request.method!=='GET') return fail('method_or_path',400);
    var s=load();
    if (s.mode!=='mapped' || s.id!==m[1]) return fail('inactive',410);
    var extra=forwarded(m[2]);
    if (extra===null) {mark(s.id,'failed');return fail('unexpected_query',400);}
    if (!mark(s.id,'hit')) return fail('inactive',410);
    var timer;
    function result(error,resp,body,timeout) {
      if (finished) return;
      try {
        if (timer && typeof clearTimeout==='function') clearTimeout(timer);
        var status=Number(resp && (resp.status||resp.statusCode));
        if (!(status>=100&&status<=599&&status%1===0)) status=0;
        var reason=timeout?'timeout':error?'fetch_error':status!==200?'http_status':inspect(body);
        log('upstream',{status:status,verified:!reason,chars:typeof body==='string'?body.length:0});
        if (!mark(s.id,reason?'failed':'returned')) return fail('inactive',410);
        if (reason) return fail(reason);
        log('returned',{unchanged:true});
        return send(200,body,'application/vnd.apple.mpegurl');
      } catch (_) { return fail('completion_error'); }
    }
    if (typeof setTimeout==='function') timer=setTimeout(function(){result(true,null,null,true);},12000);
    try {
      // Keep the original authorized candidate on this device. No header copying.
      $httpClient.get({url:s.src+extra,timeout:10000,'auto-redirect':false,
        headers:{Accept:'application/vnd.apple.mpegurl','Accept-Encoding':'identity'}},
        function(err,resp,body){result(err,resp,body,false);});
    } catch (_) {result(true,null,null,false);}
  }
  try {
    if (isHome) return home();
    if (!controlPath) return done({});
    if (controlPath.indexOf('master/')===0) return bridge();
    return controls();
  } catch (_) {
    if (isHome) return skip('parse_or_storage');
    log('failed',{reason:'runtime'});
    return send(503,'Coco home-hd-r1: runtime or device storage unavailable. Do not start playback. Disable this test.');
  }
})();
