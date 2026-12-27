(function () {
'use strict';
const root = 'https://hls-amt.itunes.apple.com/__apple_movie_zh/';
const suffix = '/index.m3u8';
const rev = 'itunes-zh-full1';
const table = {"1995-braveheart":"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:10665\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:10664.48500,\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/1995-braveheart/full.webvtt?rev=itunes-zh-full1\n#EXT-X-ENDLIST\n","2017-coco":"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:6305\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:6304.64800,\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2017-coco/full.webvtt?rev=itunes-zh-full1\n#EXT-X-ENDLIST\n","2022-the-menu":"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:6434\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:6433.90300,\nhttps://hls-amt.itunes.apple.com/__apple_movie_zh/2022-the-menu/full.webvtt?rev=itunes-zh-full1\n#EXT-X-ENDLIST\n"};

function lookup(url) {
  if ($request.method !== 'GET' || !url.startsWith(root) || url.includes('#')) return null;
  const at = url.indexOf('?');
  if (at < 0 || !url.endsWith(suffix, at)) return null;
  if (url.slice(at + 1) !== 'rev=' + rev) {
    const versions = new URL(url).searchParams.getAll('rev');
    if (versions.length !== 1 || versions[0] !== rev) return null;
  }
  const key = url.slice(root.length, at - suffix.length);
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
}

const body = lookup($request.url || '');
$done({response: {
  status: body ? 200 : 404,
  headers: {'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'private, no-store'},
  body: body || ''
}});
})();
