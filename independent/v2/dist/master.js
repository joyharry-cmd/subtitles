(function () {
'use strict';
const catalog = {"purchases":{"527204996:270007336":"1995-braveheart","1362880914:1307301491":"2017-coco","529868770:1656921428":"2022-the-menu"},"movies":{"1995-braveheart":{"asset":"270007336","language":"fr-FR","segment":"P527204996_A270007336_fr-FR_subtitles-","directory":"HLSVideo122/v4/fb/64/e0/fb64e076-5fae-5bc4-bf69-b6df7cc12605"},"2017-coco":{"asset":"1307301491","language":"es-419","segment":"P1362880914_A1307301491_es-419_subtitles_V2-"},"2022-the-menu":{"asset":"1656921428","language":"fr-CA","segment":"P529868770_A1656921428_fr-CA_subtitles-","directory":"HLSVideo123/v4/dc/43/c0/dc43c079-893a-42d5-1d20-5182f5c87a23"}}};
const rev = 'itunes-zh-u1';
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

function hlsAttrs(input) {
  const fields = Object.create(null);
  const field = /([A-Z0-9-]+)=("[^"]*"|[^,"\s]+)(?:,|$)/y;
  if (!input || input.endsWith(',')) throw Error();
  while (field.lastIndex < input.length) {
    const match = field.exec(input);
    if (!match || match[1] in fields) throw Error();
    fields[match[1]] = match[2];
  }
  return fields;
}

function quoted(value) {
  return value && value.startsWith('"') ? value.slice(1, -1) : '';
}

function matchingEdition(uri, path, movie) {
  const u = new URL(uri);
  const base = '/itunes-assets/' + (movie.directory ? movie.directory + '/' : '');
  const file = u.pathname.slice(u.pathname.lastIndexOf('/') + 1);
  return pathways.includes(path) && u.origin === 'https://vod-' + path + '-amt.tv.apple.com' &&
    !u.username && !u.password && u.pathname.startsWith(base) &&
    (movie.directory ? u.pathname === base + file : u.pathname.length > base.length + file.length) &&
    /_B\d+\.m3u8$/.test(file) && file.replace(/_B\d+\.m3u8$/, '-') === movie.segment;
}

function addSubtitles(lines, slug, movie) {
  const groups = Object.create(null), subtitlePaths = Object.create(null), versions = Object.create(null);
  const missing = [];
  let at = -1, identity = 0, existing = false;
  for (let i = 1; i < lines.length; i++) {
    const tag = /^#EXT-X-(STREAM-INF|MEDIA|SESSION-DATA):/.exec(lines[i]);
    if (!tag) continue;
    const f = hlsAttrs(lines[i].slice(tag[0].length));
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
    } else if (tag[1] === 'MEDIA' && f.TYPE === 'SUBTITLES') {
      if (at < 0) at = i;
      const group = quoted(f['GROUP-ID']);
      const language = quoted(f.LANGUAGE);
      if (!group || /[\x00-\x1f\x7f]/.test(group) || (path && !pathways.includes(path))) return;
      if (path && subtitlePaths[group] && subtitlePaths[group] !== path) return;
      if (path) subtitlePaths[group] = path;
      if (language.toLowerCase() === 'zh-hans') existing = true;
      if (language === movie.language && f.FORCED !== 'YES') {
        if (!matchingEdition(quoted(f.URI), path, movie)) return;
        (versions[path] ||= new Set()).add(group);
      }
    } else if (tag[1] === 'SESSION-DATA' && f['DATA-ID'] === '"com.apple.hls.feature.adam-id"') {
      if (quoted(f.VALUE) !== movie.asset) return;
      identity++;
    }
  }
  if (identity !== 1 || existing || new Set(Object.values(groups)).size !== pathways.length ||
      !pathways.every(path => versions[path]?.has(groups[path]) && subtitlePaths[groups[path]] === path)) return;

  const additions = pathways.map(path => '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="' + groups[path] +
    '",LANGUAGE="zh-Hans",NAME="简体中文",AUTOSELECT=YES,DEFAULT=NO,FORCED=NO,ASSOC-LANGUAGE="zh"' +
    ',STABLE-RENDITION-ID="' + slug + '-zh-hans-' + rev + '",PATHWAY-ID="' + path + '",URI="' +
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
  const fail = (status = 502) => send(status, 'Master unavailable');
  const q = queryParams(query);
  const params = q && purchaseParams(q.src);
  const flags = ['supportsInterstitials', 'useInterstitialForFirstPlaySequenceItem'];
  if ($request.method !== 'GET' || !params || q.rev !== rev || purchaseSlug(params) !== slug ||
      Object.keys(q).some(key => key !== 'src' && key !== 'rev' &&
        (!flags.includes(key) || !/^(?:true|false|0|1)$/.test(q[key])))) return fail(400);

  let source = q.src;
  for (const key of flags) if (key in q && !(key in params)) source += '&' + key + '=' + q[key];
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
        try { addSubtitles(lines, slug, catalog.movies[slug]); } catch (_) {}
        rebase(lines, source);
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
  let result = {};
  try { result = uts(typeof $response === 'undefined' ? null : $response); } catch (_) {}
  return $done(result);
}
if (url.startsWith(masterRoot)) {
  const route = /^([\da-z-]+)\/index\.m3u8(?:\?([^#]*))?$/.exec(url.slice(masterRoot.length));
  if (route && Object.prototype.hasOwnProperty.call(catalog.movies, route[1]))
    return master(route[1], route[2] || '');
}
return $done({});
})();
