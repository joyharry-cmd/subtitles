(function () {
'use strict';
const catalog = {"purchases":{"527204996:270007336":"1995-braveheart","1362880914:1307301491":"2017-coco","529868770:1656921428":"2022-the-menu"},"assets":{"1995-braveheart":"270007336","2017-coco":"1307301491","2022-the-menu":"1656921428"}};
const rev = 'itunes-zh-full1';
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
  const missing = [], seen = new Set(), reserved = new Set();
  let at = -1, identity = 0, existing = false;
  for (let i = 1; i < lines.length; i++) {
    const tag = /^#EXT-X-(STREAM-INF|MEDIA|SESSION-DATA):/.exec(lines[i]);
    if (!tag) continue;
    const f = trackAttrs(lines[i].slice(tag[0].length));
    const path = quoted(f['PATHWAY-ID']);
    if (tag[1] === 'STREAM-INF') {
      if (('PATHWAY-ID' in f && !pathways.includes(path)) || !lines[i + 1] || lines[i + 1][0] === '#') return;
      seen.add(path);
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
      const group = quoted(f['GROUP-ID']);
      if (group) reserved.add(group);
      if (f.TYPE !== 'SUBTITLES') continue;
      if (at < 0) at = i;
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
  if (identity !== 1 || existing || !seen.size || (seen.has('') && seen.size > 1)) return;
  const active = seen.has('') ? [''] : pathways.filter(path => seen.has(path));
  // Honor every explicit association. A broken or ambiguous reference is not a missing group.
  const linked = Object.values(groups);
  if (new Set(linked).size !== linked.length || !Object.entries(groups).every(([path, group]) =>
      group in subtitlePaths && (!subtitlePaths[group] || subtitlePaths[group] === path))) return;

  for (const path of active) {
    if (groups[path]) continue;
    // Reuse an unambiguous native group for this pathway, otherwise create a separate one.
    const candidates = Object.keys(subtitlePaths).filter(group =>
      subtitlePaths[group] === path && !linked.includes(group));
    if (candidates.length === 1) {
      groups[path] = candidates[0];
    } else {
      const base = 'itunes-zh-hans-' + (path || 'default');
      let group = base, suffix = 0;
      while (reserved.has(group)) group = base + '-' + (++suffix);
      groups[path] = group;
      reserved.add(group);
    }
    linked.push(groups[path]);
  }

  const additions = active.map(path => '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + groups[path] +
    '",LANGUAGE="zh-Hans",NAME="简体中文",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="zh"' +
    ',STABLE-RENDITION-ID="' + slug + '-zh-hans-' + rev + '"' +
    (path ? ',PATHWAY-ID="' + path + '"' : '') + ',URI="' +
    captionRoot + slug + '/index.m3u8?rev=' + rev + '"');
  for (const {i, path} of missing) lines[i] += ',SUBTITLES="' + groups[path] + '"';
  lines.splice(at, 0, ...additions);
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
  function fail(status = 502) {
    send(status, 'Master unavailable');
  }

  const q = queryParams(query);
  if ($request.method !== 'GET' || !q || q.rev !== rev) return fail(400);
  const params = purchaseParams(q.src);
  if (!params || purchaseSlug(params) !== slug) return fail(400);

  // Preserve the original URL byte for byte. Only append missing playback flags.
  let source = q.src;
  const flags = ['supportsInterstitials', 'useInterstitialForFirstPlaySequenceItem'];
  for (const key of flags) {
    if (!(key in params) && /^(?:true|false|0|1)$/.test(q[key])) source += '&' + key + '=' + q[key];
  }
  const headers = {Accept: 'application/vnd.apple.mpegurl', 'Accept-Encoding': 'identity'};
  for (const [key, value] of Object.entries($request.headers || {})) {
    if (/^(user-agent|accept-language)$/i.test(key) && typeof value === 'string' && !/[\r\n]/.test(value))
      headers[key] = value;
  }

  if (typeof setTimeout === 'function') timer = setTimeout(() => fail(504), 15000);
  try {
    $httpClient.get({url: source, headers, timeout: 10000, 'auto-redirect': false}, (error, response, body) => {
      if (completed) return;
      if (error || Number(response && (response.status || response.statusCode)) !== 200 ||
          typeof body !== 'string' || body.length > maxBody || !/^#EXTM3U\r?\n/.test(body) ||
          /^#EXTINF:/m.test(body) || body.includes('\x00')) return fail();
      try {
        const lines = body.split(/\r?\n/);
        rebase(lines, source);
        try {
          addSubtitles(lines, slug);
        } catch (_) {
          // Keep the rebased native tracks if subtitle metadata cannot be parsed.
        }
        send(200, lines.join(body.includes('\r\n') ? '\r\n' : '\n'), 'application/vnd.apple.mpegurl');
      } catch (_) {
        fail();
      }
    });
  } catch (_) {
    fail();
  }
}

if (/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/v[123]\//.test(url)) {
  let result;
  try {
    result = uts(typeof $response === 'undefined' ? null : $response);
  } catch (_) {
    result = {};
  }
  return $done(result);
}
if (url.startsWith(masterRoot)) {
  const route = /^([\da-z-]+)\/index\.m3u8(?:\?([^#]*))?$/.exec(url.slice(masterRoot.length));
  if (route && Object.prototype.hasOwnProperty.call(catalog.assets, route[1]))
    return master(route[1], route[2] || '');
}
return $done({});
})();
