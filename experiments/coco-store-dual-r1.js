// Coco (2017, Store) independent Simplified Chinese. Direct install, no arming step.
// Reference design: rexchen1803/apple-video-subtitles, Shadowrocket v261226a.
// Only the two public Coco IDs are hard-coded. No playback URLs in logs or bridge parameters.
(function () {
  'use strict';
  var rev='coco-d1', asset='1307301491', program='1362880914';
  var host='https://hls-amt.itunes.apple.com';
  var root=host+'/__apple_movie_master/2017-coco/';
  var zh=host+'/__apple_movie_zh/2017-coco/index.m3u8?rev='+rev;
  var key='Coco.Store.D1.routes', ttl=3*60*60*1000;
  var url=$request.url||'', isUTS=/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url);
  var completed=false;
  function log(event,values) {
    var row=values||{}; row.event=event; row.v=rev;
    try {console.log('[Coco.Direct] '+JSON.stringify(row));}catch(_){}
  }
  function done(value){if(!completed){completed=true;$done(value);}}
  function send(status,body,type) {
    return done({response:{status:status,headers:{'Content-Type':type||'text/plain; charset=utf-8',
      'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
      'X-Content-Type-Options':'nosniff'},body:body}});
  }
  function fail(reason,status){
    log('failed',{reason:reason});
    return send(status||502,'Coco D1 unavailable. Disable this experimental module.');
  }
  function params(query) {
    var o=Object.create(null), list=query.split('&');
    if(list.length>128)return null;
    try{
      for(var n=0;n<list.length;n++){
        var part=list[n], eq=part.indexOf('=');
        if(eq<1)return null;
        var k=decodeURIComponent(part.slice(0,eq)), v=decodeURIComponent(part.slice(eq+1));
        if(!k||/[\x00-\x1f\x7f]/.test(k+v)||k in o)return null;
        o[k]=v;
      }
      return o;
    }catch(_){return null;}
  }
  function match(s){
    if(typeof s!=='string'||s.length>16384||/[\x00-\x20\x7f\\#]/.test(s))return null;
    var m=/^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?(.+)$/.exec(s);
    if(!m)return null;
    var p=params(m[1]);
    if(!p||p.id!==program||(('a' in p)===('mainAssetAdamId' in p)))return null;
    return (p.a||p.mainAssetAdamId)===asset?p:null;
  }
  function identifier(){
    var a=new Uint8Array(16), s='';
    crypto.getRandomValues(a);
    for(var i=0;i<a.length;i++)s+=('0'+a[i].toString(16)).slice(-2);
    if(/^0+$/.test(s))throw Error();
    return s;
  }
  function save(rows){
    var value=JSON.stringify(rows);
    if($persistentStore.write(value,key)!==true||$persistentStore.read(key)!==value)throw Error();
  }
  function load(){
    var rows=JSON.parse($persistentStore.read(key)||'[]'), now=Date.now();
    if(!Array.isArray(rows))throw Error();
    var active=rows.filter(function(r){
      return r&&typeof r.ts==='number'&&r.ts<=now&&now-r.ts<ttl&&/^[a-f0-9]{32}$/.test(r.id)&&match(r.src);
    });
    if(active.length!==rows.length)save(active);
    return active;
  }
  function response(){
    if(typeof $response==='undefined'||!$response||Number($response.status||$response.statusCode)!==200)
      return done({});
    var text=$response.body;
    if(typeof text!=='string'||text.length>4194304||text.indexOf('"hlsUrl"')<0||text.indexOf(program)<0)
      return done({});
    // Replace just the matching JSON literals. Do not reserialize identifiers or unrelated films.
    JSON.parse(text);
    var rows, unique=Object.create(null), count=0, signed=0, now=Date.now();
    var updated=text.replace(/("hlsUrl"\s*:\s*)("(?:[^"\\]|\\.)*")/g,function(all,prefix,literal){
      var src=JSON.parse(literal), p=match(src);
      if(!p)return all;
      if(!rows)rows=load();
      if(!unique[src]){
        var entry=rows.find(function(r){return r.src===src;});
        if(!entry){
          var id=identifier();
          if(rows.some(function(r){return r.id===id;}))throw Error();
          entry={id:id,src:src,ts:now}; rows.push(entry);
        }
        entry.ts=now;
        unique[src]=entry.id;
      }
      count++;
      if(p.dsid)signed++;
      return prefix+JSON.stringify(root+'index.m3u8?rev='+rev+'&src='+unique[src]);
    });
    if(!count)return done({});
    if(Object.keys(unique).length>48||rows.length>64){log('capacity');return done({});}
    JSON.parse(updated);
    save(rows);
    log('rewritten',{fields:count,distinct:Object.keys(unique).length,personal:signed});
    return done({body:updated});
  }
  function attr(line,k){
    var m=new RegExp('(?:^|[:,])'+k+'="([^"]*)"').exec(line);
    return m?m[1]:'';
  }
  function absolute(s,source){
    if(/^[A-Za-z][A-Za-z0-9+.-]*:/.test(s))return s;
    if(!s||/[\\\x00-\x20]/.test(s))throw Error();
    var resolved=new URL(s,source);
    if(resolved.protocol!=='https:')throw Error();
    return resolved.href;
  }
  function inject(body,source){
    if(typeof body!=='string'||body.length>4194304||!/^#EXTM3U\r?\n/.test(body)||
       /^#EXTINF:/m.test(body)||/\x00/.test(body))throw Error();
    var eol=body.indexOf('\r\n')>=0?'\r\n':'\n', lines=body.split(/\r?\n/);
    var ids=0,variants=0,at=-1, existing=false, groups=Object.create(null);
    var paths=['ap','fa','ak'], hasSub=Object.create(null), missing=[];
    for(var i=0;i<lines.length;i++){
      var l=lines[i];
      if(!l)continue;
      if(l[0]!=='#'){lines[i]=absolute(l,source);continue;}
      if(/^#EXT-X-SESSION-DATA:/.test(l)&&attr(l,'DATA-ID')==='com.apple.hls.feature.adam-id'){
        if(attr(l,'VALUE')!==asset)throw Error();
        ids++;
      }
      lines[i]=l.replace(/([A-Z0-9-]*URI)="([^"]*)"/g,function(_,k,v){return k+'="'+absolute(v,source)+'"';});
      if(/^#EXT-X-MEDIA:/.test(l)&&/[:,]TYPE=SUBTITLES(?:,|$)/.test(l)){
        if(at<0)at=i;
        if(attr(l,'LANGUAGE').toLowerCase()==='zh-hans')existing=true;
        var subGroup=attr(l,'GROUP-ID'), subPath=attr(l,'PATHWAY-ID');
        if(subPath && paths.indexOf(subPath)<0)throw Error();
        if(hasSub[subGroup] && subPath && hasSub[subGroup]!==subPath)throw Error();
        hasSub[subGroup]=subPath||hasSub[subGroup]||'*';
      }
      if(!/^#EXT-X-STREAM-INF:/.test(l))continue;
      if(at<0)at=i;
      if(!lines[i+1]||lines[i+1][0]==='#')throw Error();
      variants++;
      var p=attr(l,'PATHWAY-ID'), group=attr(l,'SUBTITLES');
      if(paths.indexOf(p)<0)throw Error();
      if(!group){missing.push([i,p]);continue;}
      if(groups[p]&&groups[p]!==group)throw Error();
      groups[p]=group;
    }
    if(ids!==1||!variants)throw Error();
    if(existing)return {body:lines.join(eol),added:0,variants:variants};
    var add=[], distinct=Object.create(null);
    paths.forEach(function(p){
      if(!groups[p]&&!missing.some(function(m){return m[1]===p;}))throw Error();
      if(groups[p]&&hasSub[groups[p]]!=='*'&&hasSub[groups[p]]!==p)throw Error();
      var g=groups[p]||('subtitles_vod-'+p+'-amt.tv.apple.com');
      if(distinct[g]||/[\x00-\x1f"]/.test(g))throw Error();
      distinct[g]=true;groups[p]=g;
      add.push('#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="'+g+'",LANGUAGE="zh-Hans",NAME="简体中文",'+
        'AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="zh",STABLE-RENDITION-ID="2017-coco-zh-hans-'+rev+
        '",PATHWAY-ID="'+p+'",URI="'+zh+'"');
    });
    missing.forEach(function(m){lines[m[0]]+=',SUBTITLES="'+groups[m[1]]+'"';});
    lines.splice(at,0,add[0],add[1],add[2]);
    return {body:lines.join(eol),added:add.length,variants:variants};
  }
  function master(query){
    log('bridge_hit');
    var q=params(query);
    if(!q||q.rev!==rev||!/^[a-f0-9]{32}$/.test(q.src||''))return fail('invalid_reference',400);
    var entry=load().find(function(r){return r.id===q.src;});
    if(!entry)return fail('missing_mapping',410);
    var source=entry.src, original=match(source);
    if(!original)return fail('source_invalid',400);
    ['supportsInterstitials','useInterstitialForFirstPlaySequenceItem'].forEach(function(k){
      if(!(k in original)&&k in q&&/^(?:true|false|0|1)$/.test(q[k]))source+='&'+k+'='+q[k];
    });
    var h={'Accept':'application/vnd.apple.mpegurl','Accept-Encoding':'identity'};
    var incoming=$request.headers||{};
    Object.keys(incoming).forEach(function(k){
      if(/^(user-agent|accept-language)$/i.test(k)&&typeof incoming[k]==='string'&&!/[\r\n]/.test(incoming[k]))
        h[k]=incoming[k];
    });
    var timer;
    function finish(error,r,data){
      if(completed)return;
      try{
        if(timer&&typeof clearTimeout==='function')clearTimeout(timer);
        var status=Number(r&&(r.status||r.statusCode));
        log('upstream',{status:status>=100&&status<=599&&status%1===0?status:0});
        if(error||status!==200)return fail(error?'network':'upstream_status');
        var out=inject(data,source);
        log('master',{variants:out.variants,added:out.added});
        return send(200,out.body,'application/vnd.apple.mpegurl');
      }catch(_){return fail('master_check');}
    }
    if(typeof setTimeout==='function')timer=setTimeout(function(){if(!completed)fail('timeout',504);},15000);
    $httpClient.get({url:source,headers:h,timeout:10000,'auto-redirect':false},finish);
  }
  function cleanup(){
    // Optional after testing. Visiting the page alone never changes the experiment.
    var ctl=key+'.form';
    if(url===root+'clear'&&$request.method==='GET'){
      var nonce=identifier();
      if(!$persistentStore.write(nonce,ctl))throw Error();
      return send(200,'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<h2>Coco D1</h2><p>先退出 Apple TV。清除后关闭 D1 模块，否则后续报价可能重新生成映射。</p>'+
        '<form method="post" action="'+root+'clear/'+nonce+'"><button>清除 D1 本机映射</button></form>','text/html; charset=utf-8');
    }
    var n=url.slice((root+'clear/').length);
    if($request.method==='POST'&&validNonce(n)&&n===$persistentStore.read(ctl)){
      save([]);$persistentStore.write('',ctl);log('cleared');
      return send(200,'D1 本机映射已清除。请关闭 D1 模块，再恢复原字幕模块。');
    }
    return send(403,'Invalid request.');
  }
  function validNonce(s){return /^[a-f0-9]{32}$/.test(s);}
  try{
    if(isUTS)return response();
    if(url.indexOf(root+'clear')===0)return cleanup();
    if(url.indexOf(root+'index.m3u8?')===0&&$request.method==='GET')
      return master(url.slice((root+'index.m3u8?').length));
    if(url.indexOf(root)===0)return fail('request',400);
    return done({});
  }catch(_){
    if(isUTS){log('unchanged',{reason:'json_or_storage'});return done({});}
    return fail('runtime');
  }
})();
