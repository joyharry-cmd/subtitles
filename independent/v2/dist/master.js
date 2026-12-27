(function () {
'use strict';
const catalog = {"purchases":{"527204996:270007336":"1995-braveheart","1362880914:1307301491":"2017-coco","529868770:1656921428":"2022-the-menu"},"assets":{"1995-braveheart":"270007336","2017-coco":"1307301491","2022-the-menu":"1656921428"}};
const rev = 'itunes-zh-u2';
const cachedRevisions = ["itunes-zh-u2", "itunes-zh-u1", "itunes-zh-v2", "itunes-zh-v1", "coco-d1", "coco-d2"];
const cachedRouteKeys = {'coco-d1': 'Coco.Store.D1.routes', 'coco-d2': 'Coco.Store.D2.routes'};
const host = 'https://hls-amt.itunes.apple.com';
const masterRoot = host + '/__apple_movie_master/';
const captionRoot = host + '/__apple_movie_zh/';
const maxBody = 4194304;
const pathways = ['ap', 'fa', 'ak'];
const url = $request.url || '';

function queryParams(query) {
  const params = Object.create(null);
  const pairs = query.split('&');
  if (pairs.length > 128) return null;
  try {
    for (const pair of pairs) {
      const at = pair.indexOf('=');
      if (at < 1) return null;
      const key = decodeURIComponent(pair.slice(0, at));
      const value = decodeURIComponent(pair.slice(at + 1));
      if (/[\s&=#]/.test(key) || /[\x00-\x1f\x7f]/.test(key + value) || key in params) return null;
      params[key] = value;
    }
    return params;
  } catch (_) {
    return null;
  }
}

function purchaseParams(source) {
  if (typeof source !== 'string' || source.length > 16384 || /[\x00-\x20\x7f\\#]/.test(source)) return null;
  const prefix = /^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?/.exec(source);
  const params = prefix && queryParams(source.slice(prefix[0].length));
  if (!params || ('a' in params) === ('mainAssetAdamId' in params)) return null;
  return params;
}

function purchaseSlug(params) {
  const asset = params.a || params.mainAssetAdamId;
  if (!/^\d+$/.test(params.id || '') || !/^\d+$/.test(asset || '')) return undefined;
  return catalog.purchases[params.id + ':' + asset];
}

function oldPurchase(revision, slug, token) {
  const key = cachedRouteKeys[revision] || (revision === 'itunes-zh-v1' && 'Store.Tracks.' + slug);
  if (!key) return null;
  try {
    const stored = $persistentStore.read(key) || '';
    if (!stored || stored.length > 4194304) return null;
    const rows = JSON.parse(stored);
    if (!Array.isArray(rows) || rows.length > 64) return null;
    const now = Date.now();
    const matches = rows.filter(row => row && row.id === token &&
      typeof row.ts === 'number' && row.ts <= now && now - row.ts < 10800000);
    return matches.length === 1 ? matches[0].src : null;
  } catch (_) {
    return null;
  }
}

function diagnostic(code, status) {
  try { console.log('[Independent.Playback] ' + code + (status ? ' ' + status : '')); } catch (_) {}
}

function uts(response) {
  if (!response || Number(response.status || response.statusCode) !== 200) return {};
  const body = response.body;
  if (typeof body !== 'string' || body.length > maxBody) return {};
  // Plain URLs can match the purchase host directly. Escaped literals are decoded first.
  const candidate = /([,{]\s*"hlsUrl"\s*:\s*)("(?:https:\/\/play(?:-edge)?\.itunes\.apple\.com\/|[^"\\]*\\.)(?:[^"\\]|\\.)*")/g;
  const rewritten = body.replace(candidate, (match, key, literal) => {
    const source = JSON.parse(literal);
    const params = purchaseParams(source);
    const slug = params && purchaseSlug(params);
    return slug ? key + JSON.stringify(masterRoot + slug + '/index.m3u8?rev=' + rev +
      '&src=' + encodeURIComponent(source)) : match;
  });
  if (rewritten === body) return {};
  JSON.parse(body);
  return {body: rewritten};
}

// Read fields that control injection and skip commas inside quoted values.
function trackAttrs(input) {
  const fields = Object.create(null);
  const field = /(?:^|,)\s*(TYPE|GROUP-ID|LANGUAGE|PATHWAY-ID|SUBTITLES|DATA-ID|VALUE)\s*=\s*("[^"]*"|[^,"]*)\s*|"[^"]*"|"/g;
  let match;
  while ((match = field.exec(input))) {
    const key = match[1];
    if (match[0] === '"') throw Error();
    if (key) {
      const next = input[field.lastIndex];
      fields[key] = key in fields || (next && next !== ',') ? null : match[2].trim();
    }
  }
  return fields;
}

function quoted(value) {
  return value && value.startsWith('"') ? value.slice(1, -1) : '';
}

function addSubtitles(lines, slug) {
  const groups = Object.create(null), subtitlePaths = Object.create(null);
  const missing = [];
  let at = -1, identity = 0, existing = false;
  for (let i = 1; i < lines.length; i++) {
    const tag = /^#EXT-X-(STREAM-INF|MEDIA|SESSION-DATA):/.exec(lines[i]);
    if (!tag) continue;
    const f = trackAttrs(lines[i].slice(tag[0].length));
    const path = quoted(f['PATHWAY-ID']);
    if (tag[1] === 'STREAM-INF') {
      if (!pathways.includes(path) || !lines[i + 1] || lines[i + 1][0] === '#') return;
      if (at < 0) at = i;
      const group = quoted(f.SUBTITLES);
      if (!group) {
        if ('SUBTITLES' in f) return;
        missing.push({i, path});
      } else {
        if (groups[path] && groups[path] !== group) return;
        groups[path] = group;
      }
    } else if (tag[1] === 'MEDIA') {
      if (f.TYPE === null) return;
      if (f.TYPE !== 'SUBTITLES') continue;
      if (at < 0) at = i;
      const group = quoted(f['GROUP-ID']);
      const language = quoted(f.LANGUAGE);
      if (!group || /[\x00-\x1f\x7f]/.test(group) ||
          ('PATHWAY-ID' in f && !pathways.includes(path)) || ('LANGUAGE' in f && !language)) return;
      if (path && subtitlePaths[group] && subtitlePaths[group] !== path) return;
      subtitlePaths[group] = path || subtitlePaths[group] || '';
      if (language.toLowerCase() === 'zh-hans') existing = true;
    } else {
      if (f['DATA-ID'] === null) return;
      if (quoted(f['DATA-ID']) === 'com.apple.hls.feature.adam-id') {
        if (quoted(f.VALUE) !== catalog.assets[slug]) return;
        identity++;
      }
    }
  }
  if (identity !== 1 || existing || new Set(Object.values(groups)).size !== pathways.length ||
      !pathways.every(path => groups[path] in subtitlePaths &&
        (!subtitlePaths[groups[path]] || subtitlePaths[groups[path]] === path))) return;

  const additions = pathways.map(path => '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + groups[path] +
    '",LANGUAGE="zh-Hans",NAME="简体中文",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="zh"' +
    ',STABLE-RENDITION-ID="' + slug + '-zh-hans-' + rev + '",PATHWAY-ID="' + path + '",URI="' +
    captionRoot + slug + '/index.m3u8?rev=' + rev + '"');
  for (const {i, path} of missing) lines[i] += ',SUBTITLES="' + groups[path] + '"';
  lines.splice(at, 0, ...additions);
  return true;
}

function rebase(lines, source) {
  const absolute = value => {
    if (/^[a-z][a-z\d+.-]*:/i.test(value)) return value;
    if (!value || /[\\\x00-\x20\x7f]/.test(value)) throw Error();
    return new URL(value, source).href;
  };
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    if (line[0] !== '#') lines[i] = absolute(line);
    else if (line.startsWith('#EXT') && line.includes('URI="')) {
      lines[i] = line.replace(/([:,][A-Z0-9-]*URI)="([^"]*)"|"[^"]*"/g,
        (match, key, value) => key ? key + '="' + absolute(value) + '"' : match);
    }
  }
}

function master(slug, query) {
  let completed = false, timer;
  function send(status, body, type = 'text/plain; charset=utf-8') {
    if (completed) return;
    completed = true;
    if (timer !== undefined && typeof clearTimeout === 'function') clearTimeout(timer);
    $done({response: {status, body, headers: {
      'Content-Type': type, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff'
    }}});
  }
  function fail(code, status = 502, upstream) {
    if (completed) return;
    diagnostic(code, upstream || status);
    send(status, status === 410 ? 'Cached playback expired. Reopen Apple TV and select the title again.' : 'Master unavailable');
  }
  const q = queryParams(query);
  if ($request.method !== 'GET' || !q || !cachedRevisions.includes(q.rev)) return fail('bridge_query', 400);
  const opaque = /^[a-f0-9]{32}$/.test(q.src || '');
  let source = opaque ? oldPurchase(q.rev, slug, q.src) : q.src;
  if (opaque && !source) return fail('cached_route_missing', 410);
  const params = purchaseParams(source);
  if (!params || purchaseSlug(params) !== slug) return fail('bridge_source', 400);

  const flags = ['supportsInterstitials', 'useInterstitialForFirstPlaySequenceItem'];
  for (const key of flags) {
    if (!(key in params) && /^(?:true|false|0|1)$/.test(q[key])) source += '&' + key + '=' + q[key];
  }
  const headers = {Accept: 'application/vnd.apple.mpegurl', 'Accept-Encoding': 'identity'};
  for (const [key, value] of Object.entries($request.headers || {})) {
    if (/^(user-agent|accept-language)$/i.test(key) && typeof value === 'string' && !/[\r\n]/.test(value))
      headers[key] = value;
  }

  if (typeof setTimeout === 'function') timer = setTimeout(() => fail('upstream_timeout', 504), 15000);
  try {
    $httpClient.get({url: source, headers, timeout: 10000, 'auto-redirect': false}, (error, response, body) => {
      if (completed) return;
      if (error) return fail('upstream_network');
      const status = Number(response && (response.status || response.statusCode));
      if (status !== 200) return fail('upstream_http', 502, Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0);
      if (typeof body !== 'string' || body.length > maxBody || !/^#EXTM3U\r?\n/.test(body) ||
          /^#EXTINF:/m.test(body) || body.includes('\x00')) return fail('upstream_manifest');
      try {
        const lines = body.split(/\r?\n/);
        rebase(lines, source);
        let added;
        try { added = addSubtitles(lines, slug); } catch (_) {}
        if (!added) diagnostic('master_native');
        send(200, lines.join(body.includes('\r\n') ? '\r\n' : '\n'), 'application/vnd.apple.mpegurl');
      } catch (_) {
        fail('manifest_rebase');
      }
    });
  } catch (_) {
    fail('upstream_exception');
  }
}

if (/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url)) {
  let result = {};
  try { result = uts(typeof $response === 'undefined' ? null : $response); } catch (_) { diagnostic('uts_body'); }
  return $done(result);
}
if (url.startsWith(masterRoot)) {
  const route = /^([\da-z-]+)\/index\.m3u8(?:\?([^#]*))?$/.exec(url.slice(masterRoot.length));
  if (route && Object.prototype.hasOwnProperty.call(catalog.assets, route[1]))
    return master(route[1], route[2] || '');
}
return $done({});
})();
