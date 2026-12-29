(function () {
'use strict';
const catalog = {"purchases":{"527204996:270007336":"1995-braveheart","1362880914:1307301491":"2017-coco","529868770:1656921428":"2022-the-menu","575900168:1331174655":"1955-lady-and-the-tramp","575191968:749302475":"1964-mary-poppins","891978304:439510925":"1991-beauty-and-the-beast","575497579:587742072":"1993-schindler-s-list","1349379660:361374674":"1994-true-lies","1518401621:1219320615":"1996-ghost-in-the-shell","575640412:266810607":"1996-mission-impossible","1231388661:545892907":"1997-titanic","1374753098:290531770":"1999-fight-club","575201102:397380075":"2000-gladiator","1556735116:551696927":"2001-ai-artificial-intelligence-p1556735116","1316846482:551696927":"2001-ai-artificial-intelligence","1345818822:265727985":"2001-monsters-inc","1376496974:188703211":"2001-the-princess-diaries","576644524:353962173":"2003-holes","1345544229:188703151":"2004-the-princess-diaries-2-royal-engagement","1092087163:265250067":"2007-ratatouille","1349625572:354112018":"2009-avatar","891896350:346327212":"2009-the-princess-and-the-frog","925474419:786682984":"2010-despicable-me","1202256817:688844810":"2010-iron-man-2","1350510978:444528746":"2011-pirates-of-the-caribbean-on-stranger-tides","659534604:664370402":"2013-despicable-me-2","1388662980:668260266":"2013-monsters-university","1563076606:928911988":"2014-john-wick","1374572066:999607190":"2015-inside-out","659407108:991372004":"2015-minions","873333539:1039586890":"2015-the-martian","1389739052:1122228373":"2016-finding-dory","1358088427:1175204079":"2016-moana","1358227446:1179624268":"2016-rogue-one-a-star-wars-story","857037967:1127896563":"2016-the-secret-life-of-pets","1366341795:1084138493":"2016-zootopia","1071465780:1247589650":"2017-despicable-me-3","1012390288:1199661949":"2017-john-wick-chapter-2","575497076:1330715390":"2017-paddington-2","1359532175:1237438304":"2017-pirates-of-the-caribbean-dead-men-tell-no-tales","575697167:1479600671":"2019-downton-abbey","659469842:1464620409":"2019-the-secret-life-of-pets-2","1368452171:1466916618":"2019-toy-story-4","552614153:1533007796":"2020-mulan","1348961345:1500103945":"2020-onward","802297770:1553194587":"2020-soul","1368402723:1557711427":"2021-raya-and-the-last-dragon","513477822:1626271470":"2022-downton-abbey-a-new-era","1218481269:1635681842":"2022-minions-the-rise-of-gru","1528847736:1676557004":"2023-john-wick-chapter-4","1225662775:1752238388":"2024-despicable-me-4","1193097295:1775657987":"2024-gladiator-ii","1224855250:1768408493":"2024-the-wild-robot","1527114942:1817250319":"2025-ballerina","1186604273:1835768910":"2025-downton-abbey-the-grand-finale","1155123720:1817243265":"2025-how-to-train-your-dragon","1241677566:1860351608":"2025-predator-badlands","1164449988:1827318553":"2025-the-bad-guys-2","1280800668:1865454726":"2025-zootopia-2","1419807499:1889443764":"2026-hoppers","1550588491:6822007631":"2026-the-odyssey","1482498201:6791110621":"2026-toy-story-5","1589383981:6822007631":"2026-the-odyssey-p1589383981","1419874899:1880810604":"2026-project-hail-mary","1202756692:544128124":"1982-et-the-extra-terrestrial"},"assets":{"1995-braveheart":"270007336","2017-coco":"1307301491","2022-the-menu":"1656921428","1955-lady-and-the-tramp":"1331174655","1964-mary-poppins":"749302475","1991-beauty-and-the-beast":"439510925","1993-schindler-s-list":"587742072","1994-true-lies":"361374674","1996-ghost-in-the-shell":"1219320615","1996-mission-impossible":"266810607","1997-titanic":"545892907","1999-fight-club":"290531770","2000-gladiator":"397380075","2001-ai-artificial-intelligence-p1556735116":"551696927","2001-ai-artificial-intelligence":"551696927","2001-monsters-inc":"265727985","2001-the-princess-diaries":"188703211","2003-holes":"353962173","2004-the-princess-diaries-2-royal-engagement":"188703151","2007-ratatouille":"265250067","2009-avatar":"354112018","2009-the-princess-and-the-frog":"346327212","2010-despicable-me":"786682984","2010-iron-man-2":"688844810","2011-pirates-of-the-caribbean-on-stranger-tides":"444528746","2013-despicable-me-2":"664370402","2013-monsters-university":"668260266","2014-john-wick":"928911988","2015-inside-out":"999607190","2015-minions":"991372004","2015-the-martian":"1039586890","2016-finding-dory":"1122228373","2016-moana":"1175204079","2016-rogue-one-a-star-wars-story":"1179624268","2016-the-secret-life-of-pets":"1127896563","2016-zootopia":"1084138493","2017-despicable-me-3":"1247589650","2017-john-wick-chapter-2":"1199661949","2017-paddington-2":"1330715390","2017-pirates-of-the-caribbean-dead-men-tell-no-tales":"1237438304","2019-downton-abbey":"1479600671","2019-the-secret-life-of-pets-2":"1464620409","2019-toy-story-4":"1466916618","2020-mulan":"1533007796","2020-onward":"1500103945","2020-soul":"1553194587","2021-raya-and-the-last-dragon":"1557711427","2022-downton-abbey-a-new-era":"1626271470","2022-minions-the-rise-of-gru":"1635681842","2023-john-wick-chapter-4":"1676557004","2024-despicable-me-4":"1752238388","2024-gladiator-ii":"1775657987","2024-the-wild-robot":"1768408493","2025-ballerina":"1817250319","2025-downton-abbey-the-grand-finale":"1835768910","2025-how-to-train-your-dragon":"1817243265","2025-predator-badlands":"1860351608","2025-the-bad-guys-2":"1827318553","2025-zootopia-2":"1865454726","2026-hoppers":"1889443764","2026-the-odyssey":"6822007631","2026-toy-story-5":"6791110621","2026-the-odyssey-p1589383981":"6822007631","2026-project-hail-mary":"1880810604","1982-et-the-extra-terrestrial":"544128124"}};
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
