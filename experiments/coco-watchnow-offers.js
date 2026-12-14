// Read-only, iPhone home canvas only. No requests or storage. Never emit input strings.
(function () {
  'use strict';
  var version = 'coco-watchnow-20261214-r2';
  var route = /^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v3\/canvases\/Roots\/watchNow(?:\?[^#\s]*)?$/;
  var master = /^https:\/\/play-edge\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?([^#\s]+)$/;
  var active = false;
  function emit(r) {
    r.v = version;
    console.log('[Coco.Offers] ' + JSON.stringify(r));
  }
  function dict() { return Object.create(null); }
  function own(o,k) { return Object.prototype.hasOwnProperty.call(o,k); }
  function object(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function size(o) { return Object.keys(o).length; }
  function overlap(a,b) {
    return Object.keys(a).filter(function (s) { return own(b,s); }).length;
  }
  // Exact address equality is local to this invocation. For the two weaker
  // comparisons remove just the named fields. Keep all other bytes and order.
  function parse(s) {
    if (s.length > 16384 || /[\u0000-\u0020\\<>"#]/.test(s)) return 'unchecked';
    var match = master.exec(s);
    if (!match) return null;
    var pairs = match[1].split('&'), seen = dict(), names = [], noAccount = [], core = [];
    var a, id, tier = '', account = false, hint = false, present = true, plain = true;
    if (pairs.length > 200) return 'unchecked';
    try {
      for (var j=0; j<pairs.length; j++) {
        var p=pairs[j], eq=p.indexOf('=');
        if (eq < 1 || /%(?![a-fA-F0-9]{2})/.test(p)) return 'unchecked';
        var k=decodeURIComponent(p.slice(0,eq)), nonempty=eq+1<p.length;
        if (!k || own(seen,k) || /[\x00-\x20&=#]/.test(k)) return 'unchecked';
        seen[k]=true;
        names.push(k);
        if (k!==p.slice(0,eq) || p.indexOf('%')!==-1) plain=false;
        if (!nonempty) present=false;
        if (k==='a') a=decodeURIComponent(p.slice(eq+1));
        if (k==='id') id=decodeURIComponent(p.slice(eq+1));
        if (k==='aec') tier=decodeURIComponent(p.slice(eq+1));
        if (k==='dsid') account=nonempty;
        if (/^(t|token|sig|signature|access_token|auth|authorization|hdnea|hdnts)$/i.test(k) && nonempty) hint=true;
        if (k!=='dsid') {
          noAccount.push(p);
          if (k!=='l') core.push(p);
        }
      }
    } catch (_) { return 'unchecked'; }
    if (a!=='1307301491') return null;
    if (id==='49671218') return 'trailer';
    if (id!=='1362880914') return null;
    // Structural comparison only: never include a historical URL or fingerprint.
    var hd6=tier==='HD' && present && names.length===6 && account && own(seen,'cc') && own(seen,'l');
    return { tier:tier, account:account, hint:hint, hd6:hd6,
      ordered:hd6 && plain && names.join(',')==='cc,a,id,aec,l,dsid',
      noAccount:noAccount.join('&'), core:core.join('&') };
  }
  function describe(group,info,fields) {
    var r={fields:fields,unique:size(group),sd:0,hd:0,uhd:0,unknown:0,account:0,hint:0,hd6:0,ordered:0};
    Object.keys(group).forEach(function (s) {
      var x=info[s];
      if (x.tier==='SD') r.sd++;
      else if (x.tier==='HD') r.hd++;
      else if (x.tier==='UHD') r.uhd++;
      else r.unknown++;
      if (x.account) r.account++;
      if (x.hint) r.hint++;
      if (x.hd6) r.hd6++;
      if (x.ordered) r.ordered++;
    });
    return r;
  }
  function scan(root,row) {
    var canvas=root && root.data && root.data.canvas;
    if (!canvas || !Array.isArray(canvas.shelves)) { row.scan='shape_unknown'; return; }
    var shelves=canvas.shelves, visited=0, limit=false, absent=false;
    var info=dict(), ordinary=dict(), personal=dict(), red=dict();
    var of=0, pf=0, rf=0;
    var n={shelves:0,items:0,matched:0,hls:0,unchecked:0,trailer:0,main:0,unique:0,other:0,buy:0,rent:0};
    var link={both:0,shared:0,same:0,accountOnly:0,accountOrLang:0,different:0,actions:0,actionRed:0};
    var owner={boxes:0,playable:0,playables:0,item:0,other:0,action:0,entitledYes:0,entitledNo:0,deviceYes:0,deviceNo:0};
    // Compare distinct personal values per metadata object, never across titles or containers.
    function compare(box) {
      if (!size(box.o) || !size(box.p)) return;
      link.both++;
      var without=dict(), stripped=dict();
      Object.keys(box.o).forEach(function (u) {
        without[info[u].noAccount]=true;
        stripped[info[u].core]=true;
      });
      Object.keys(box.p).forEach(function (u) {
        if (own(box.o,u)) link.same++;
        else if (own(without,info[u].noAccount)) link.accountOnly++;
        else if (own(stripped,info[u].core)) link.accountOrLang++;
        else link.different++;
      });
    }
    function visit(v,depth,item,key,parent,box,inAction,inOffer,shape) {
      if (++visited>60000 || depth>32) { limit=true; return; }
      if (limit || !v || typeof v!=='object') return;
      if (Array.isArray(v)) {
        for (var i=0; i<v.length && !limit; i++)
          visit(v[i],depth+1,item,'[]',v,box,inAction,inOffer,shape+'.[]');
        return;
      }
      var local=key==='itunesMediaApiData' && object(parent);
      if (local) box={data:v,o:dict(),p:dict()};
      if (typeof v.hlsUrl==='string') {
        n.hls++;
        var s=v.hlsUrl, x=parse(s);
        if (x==='unchecked') n.unchecked++;
        else if (x==='trailer') n.trailer++;
        else if (x) {
          if (n.main>=256) { limit=true; return; }
          n.main++;
          item.matched=true;
          info[s]=x;
          if (box && key==='[]' && parent===box.data.offers) {
            ordinary[s]=box.o[s]=item.o[s]=true;
            of++;
            if (v.kind==='buy') n.buy++;
            if (v.kind==='rent') n.rent++;
          } else if (box && key==='[]' && parent===box.data.personalizedOffers) {
            personal[s]=box.p[s]=item.p[s]=true;
            pf++;
            if (typeof v.kind==='string' && /^redownload$/i.test(v.kind)) {
              red[s]=item.red[s]=true;
              rf++;
            }
          } else {
            n.other++;
            if (inAction && !inOffer && /(?:\.playAction|\.playEventDataSource|\.assets|\.playable|\.contextData\.videosPlayables\.\[\])$/.test(shape))
              item.actions[s]=true;
          }
        }
      }
      var keys=Object.keys(v);
      for (var j=0;j<keys.length && !limit;j++) {
        var k=keys[j];
        var act=inAction || k==='playAction' || k==='playEventDataSource' ||
          (k==='videosPlayables' && key==='contextData');
        var offer=inOffer || k==='offers' || k==='personalizedOffers';
        var part=/^(playable|playables|contextData|videosPlayables|playAction|playEventDataSource|assets|itunesMediaApiData)$/.test(k)?k:'*';
        visit(v[k],depth+1,item,k,v,box,act,offer,shape+'.'+part);
      }
      if (local && size(box.p)) {
        owner.boxes++;
        if (/\.playable\.itunesMediaApiData$/.test(shape)) owner.playable++;
        else if (/\.playables\.(\*|\[\])\.itunesMediaApiData$/.test(shape)) owner.playables++;
        else if (depth===1) owner.item++;
        else owner.other++;
        if (inAction) owner.action++;
        if (parent.isEntitledToPlay===true) owner.entitledYes++;
        if (parent.isEntitledToPlay===false) owner.entitledNo++;
        if (parent.isEntitledToPlayOnDevice===true) owner.deviceYes++;
        if (parent.isEntitledToPlayOnDevice===false) owner.deviceNo++;
        compare(box);
      }
    }
    for (var a=0;a<shelves.length && !limit;a++) {
      if (a>=512) { limit=true; break; }
      var shelf=shelves[a];
      if (!object(shelf) || shelf.id!=='uts.col.UpNext') continue;
      n.shelves++;
      if (!Array.isArray(shelf.items)) { absent=true; continue; }
      for (var b=0;b<shelf.items.length && !limit;b++) {
        var item={matched:false,o:dict(),p:dict(),red:dict(),actions:dict()};
        n.items++;
        visit(shelf.items[b],0,item,'$',null,null,false,false,'$');
        if (item.matched) n.matched++;
        link.shared+=overlap(item.o,item.p);
        link.actions+=size(item.actions);
        link.actionRed+=overlap(item.actions,item.red);
      }
    }
    n.unique=size(info);
    row.scan=limit?'limited':!n.shelves?'no_target_shelf':absent?'items_unavailable':n.unchecked?'partial':'complete';
    row.n=n;
    row.ordinary=describe(ordinary,info,of);
    row.personal=describe(personal,info,pf);
    row.redownload=describe(red,info,rf);
    row.link=link;
    row.owner=owner;
  }
  try {
    if ($request.method!=='GET' || typeof $request.url!=='string' || !route.test($request.url)) return;
    active=true;
    if (typeof $response==='undefined' || !$response) { emit({event:'request'}); return; }
    var status=Number($response.status || $response.statusCode);
    var row={event:'response',status:status>=100 && status<=599 && status%1===0 ? status : 0};
    if (row.status!==200) row.scan='non_200';
    else if (typeof $response.body!=='string' || !$response.body.length) row.scan='body_unavailable';
    else if ($response.body.length>4194304) row.scan='oversize';
    else {
      var parsed;
      try { parsed=JSON.parse($response.body); } catch (_) { row.scan='invalid_json'; }
      if (!row.scan) scan(parsed,row);
    }
    emit(row);
  } catch (_) {
    if (active) emit({event:'scan_error'});
  } finally {
    $done({});
  }
})();
