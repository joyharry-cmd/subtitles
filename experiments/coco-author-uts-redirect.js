// Purchased movie branch from rexchen1803/apple-video-subtitles @ c0ba65cb684de5bc72894e1ff79035945bf9e96e.
// Keep the Store bridge. Exclude other movie, series and F1 rules.
const storeTargets = {"1307301491:1362880914":"2017-coco"};
const storeRevisions = {"1307301491:1362880914":"v261226a-coco-control"};
function storeBridgeUrl(value) {
  if (typeof value !== "string" || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  const match = /^https:\/\/play(?:-edge)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/playlist\.m3u8\?([^#]+)$/.exec(value);
  if (!match) return null;

  let asset, program;
  for (const part of match[1].split("&")) {
    if (!part) return null;
    const separator = part.indexOf("=");
    if (separator < 1) return null;
    let key, item;
    try {
      key = decodeURIComponent(part.slice(0, separator));
      item = decodeURIComponent(part.slice(separator + 1));
    } catch (_) {
      return null;
    }
    if (key === "a" || key === "mainAssetAdamId") {
      if (asset !== undefined || !/^\d+$/.test(item)) return null;
      asset = item;
    } else if (key === "id") {
      if (program !== undefined || !/^\d+$/.test(item)) return null;
      program = item;
    }
  }

  if (asset === undefined || program === undefined) return null;
  const identity = asset + ":" + program;
  if (!Object.prototype.hasOwnProperty.call(storeTargets, identity)) return null;
  return "https://hls-amt.itunes.apple.com/__apple_movie_master/" + storeTargets[identity] +
    "/index.m3u8?rev=" + storeRevisions[identity] + "&src=" + encodeURIComponent(value);
}

let changed = false;

function rewriteHlsUrl(value) {
  const store = storeBridgeUrl(value);
  if (store !== null) {
    changed = true;
    return store;
  }
  return value;
}

function rewrite(value) {
  if (Array.isArray(value)) return value.map(rewrite);
  if (!value || typeof value !== "object") return value;
  const output = Object.create(null);
  for (const key of Object.keys(value)) output[key] = key === "hlsUrl" ? rewriteHlsUrl(value[key]) : rewrite(value[key]);
  return output;
}

function pvFinishWithPreview(value) {
  $done(value);
}

try {
  const body = typeof $response.body === "string" ? JSON.parse($response.body) : null;
  if (!body) pvFinishWithPreview({});
  else {
    const output = rewrite(body);
    pvFinishWithPreview(changed ? { body: JSON.stringify(output) } : {});
  }
} catch (_) { pvFinishWithPreview({}); }
