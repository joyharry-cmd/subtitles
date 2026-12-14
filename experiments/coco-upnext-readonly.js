// Apple TV on iOS. Observe two home endpoints only. No persistence or additional requests.
(function () {
  'use strict';
  var version = 'coco-upnext-20261214-r1';
  var mainPath = /^https:\/\/play-edge\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?([^#\s]+)$/;
  var routePattern = /^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v3\/(shelves\/uts\.col\.UpNext|canvases\/Roots\/watchNow)(?:\?[^#\s]*)?$/;
  var movie = 'umc.cmc.5y1554je00oslx5xtkxv9uk7s';
  var shelfID = 'uts.col.UpNext';
  var route = null;
  function emit(row) {
    row.v = version;
    row.at = new Date().toISOString();
    row.route = route;
    console.log('[Coco.UpNext] ' + JSON.stringify(row));
  }
  function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function own(v,k) { return Object.prototype.hasOwnProperty.call(v,k); }
  function eligible(v) {
    if (!isObject(v)) return false;
    return v.id === movie || v.canonicalId === movie || v.canonicalID === movie || v.contentId === movie;
  }
  // Accept unique, decoded product and resource IDs. Do not decode values of other parameters.
  function identify(s) {
    if (s.length > 16384 || /[\u0000-\u0020\\<>"#]/.test(s)) return 'unchecked';
    var match = mainPath.exec(s);
    if (!match) return '';
    var pairs = match[1].split('&'), a = null, id = null;
    if (pairs.length > 200) return 'unchecked';
    try {
      for (var i = 0; i < pairs.length; i++) {
        var eq = pairs[i].indexOf('=');
        var name = decodeURIComponent(eq < 0 ? pairs[i] : pairs[i].slice(0,eq));
        if (name !== 'a' && name !== 'id') continue;
        if (eq < 1) return 'unchecked';
        if (name === 'a') {
          if (a !== null) return 'unchecked';
          a = decodeURIComponent(pairs[i].slice(eq+1));
        } else {
          if (id !== null) return 'unchecked';
          id = decodeURIComponent(pairs[i].slice(eq+1));
        }
      }
    } catch (_) { return 'unchecked'; }
    if (a !== '1307301491') return '';
    return id === '1362880914' ? 'main' : id === '49671218' ? 'trailer' : '';
  }
  function scan(root, row) {
    var data = root && root.data;
    var list = route === 'upNext' ? (data && isObject(data.shelf) ? [data.shelf] : null) :
      (data && data.canvas && data.canvas.shelves);
    if (!Array.isArray(list)) { row.scan = 'shape_unknown'; return; }
    var n = {shelves:0, items:0, movieItems:0, hls:0, unchecked:0, main:0, trailer:0, unique:0,
      offers:0, personal:0, redownload:0, assets:0, videoObjects:0, other:0,
      actionHls:0, actionPersonalOverlap:0, upNextFlagItems:0};
    var visited = 0, limited = false, absent = false;
    var all = Object.create(null);
    function walk(obj, path, depth, inAction, inOffer, item) {
      if (++visited > 60000 || depth > 32) { limited = true; return; }
      if (!obj || typeof obj !== 'object' || limited) return;
      if (Array.isArray(obj)) {
        for (var i=0; i<obj.length && !limited; i++) walk(obj[i],path + '[]',depth+1,inAction,inOffer,item);
        return;
      }
      if (obj.isUpNextPlayback === true) item.flag = true;
      if (typeof obj.hlsUrl === 'string') {
        n.hls++;
        var kind = identify(obj.hlsUrl);
        if (kind === 'unchecked') n.unchecked++;
        if (kind === 'trailer') n.trailer++;
        if (kind === 'main') {
          n.main++;
          item.matched = true;
          if (!own(all,obj.hlsUrl)) { n.unique++; all[obj.hlsUrl] = true; }
          if (/\.itunesMediaApiData\.offers\[\]$/.test(path)) n.offers++;
          else if (/\.itunesMediaApiData\.personalizedOffers\[\]$/.test(path)) {
            n.personal++;
            if (typeof obj.kind === 'string' && /^redownload$/i.test(obj.kind)) n.redownload++;
            item.personal[obj.hlsUrl] = true;
          } else if (/\.contextData\.videosPlayables\[\]$/.test(path)) n.videoObjects++;
          else if (/\.assets$/.test(path)) n.assets++;
          else n.other++;
          // Count explicit action fields only. Do not count a nested offer as its own consumer.
          if (inAction && !inOffer && /(?:\.playAction|\.playEventDataSource|\.assets|\.playable|\.contextData\.videosPlayables\[\])$/.test(path)) {
            n.actionHls++;
            item.actions[obj.hlsUrl] = true;
          }
        }
      }
      var keys = Object.keys(obj);
      for (var k=0; k<keys.length && !limited; k++) {
        var key = keys[k];
        var act = inAction || key === 'playAction' || key === 'playEventDataSource' ||
          (key === 'videosPlayables' && /\.contextData$/.test(path));
        var offer = inOffer || key === 'offers' || key === 'personalizedOffers';
        var component = /^(itunesMediaApiData|offers|personalizedOffers|contextData|videosPlayables|assets|playable|playAction|playEventDataSource)$/.test(key) ? key : '*';
        walk(obj[key],path.slice(-80) + '.' + component,depth+1,act,offer,item);
      }
    }
    for (var i=0; i<list.length && !limited; i++) {
      if (i>=512) { limited=true; break; }
      var shelf = list[i];
      if (!isObject(shelf) || shelf.id !== shelfID) continue;
      n.shelves++;
      if (!Array.isArray(shelf.items)) { absent=true; continue; }
      for (var j=0; j<shelf.items.length && !limited; j++) {
        var obj=shelf.items[j];
        n.items++;
        var item={matched:false,flag:false,personal:Object.create(null),actions:Object.create(null)};
        walk(obj,'$',0,false,false,item);
        if (item.matched || eligible(obj) || (obj && (eligible(obj.playable) || eligible(obj.content)))) {
          n.movieItems++;
          if (item.flag) n.upNextFlagItems++;
          Object.keys(item.actions).forEach(function(s) {
            if (own(item.personal,s)) n.actionPersonalOverlap++;
          });
        }
      }
    }
    row.scan = limited ? 'limited' : !n.shelves ? 'no_target_shelf' : absent ? 'items_unavailable' :
      n.unchecked ? 'partial' : 'complete';
    row.n = n;
  }
  try {
    if ($request.method && $request.method !== 'GET') return;
    var m = routePattern.exec($request.url);
    if (!m) return;
    route = m[1].indexOf('shelves/') === 0 ? 'upNext' : 'watchNow';
    if (typeof $response === 'undefined' || !$response) { emit({event:'request'}); return; }
    var status=Number($response.status || $response.statusCode);
    var row={event:'response',status:status>=100 && status<=599 && status%1===0 ? status : 0};
    var body=$response.body;
    if (row.status && row.status !== 200) row.scan = 'non_200';
    else if (typeof body !== 'string' || !body.length) row.scan = 'body_unavailable';
    else if (body.length > 4194304) row.scan = 'oversize';
    else {
      var value;
      try { value=JSON.parse(body); } catch (_) { row.scan = 'invalid_json'; }
      if (!row.scan) scan(value,row);
    }
    emit(row);
  } catch (_) {
    try { if (route) emit({event:'scan_error'}); } catch (ignored) {}
  } finally {
    $done({});
  }
})();
