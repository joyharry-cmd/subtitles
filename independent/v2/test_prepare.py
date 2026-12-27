"""Exercise both observed VOD layouts and batch safety without network access."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from build import HEADER, timeline
from ingest import Reject, catalog, master, media
from prepare import captions, download, evidence, prepare
from test_ingest import fixture

FILM = dict(slug='2000-film', program='123', asset='456', language='fr-FR',
            segment='P123_A456_fr-FR_subtitles_V2-')
TAGS = ['#EXTM3U', '#EXT-X-TARGETDURATION:60', '#EXT-X-VERSION:3', '#EXT-X-MEDIA-SEQUENCE:0',
        '#EXT-X-PLAYLIST-TYPE:VOD', '#EXTINF:60.00000,', '#EXTINF:42.00000,', '#EXT-X-ENDLIST']
PARTS = [HEADER, HEADER + '00:01:05.000 --> 00:01:07.000\r\nconsole.\r\n']
NAME = FILM['segment'][:-1] + '.m3u8'
MASTER, VOD = fixture(FILM, TAGS)
MASTER = MASTER.replace('_B1.m3u8', '.m3u8')
URL = MASTER.split('URI="')[1].split('?')[0]


class Preparation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.js = self.root/'movie.js'
        self.data = {URL[:-5] + '-' + str(i) + '.webvtt': PARTS[i] for i in (1, 0)}
        self.script(self.data)
        self.report = dict(track=dict(movie_id='123', asset_id='456', language='fr-FR', track=URL),
                           segments=2, playlist_segments=2, trailing_placeholders=0, cue_counts=[0, 1],
                           mapping='MPEGTS:900000,LOCAL:00:00:00.000')
        self.packages = [(self.root/'report.json', self.report)]

    def script(self, data):
        self.js.write_text('var segments = ' + json.dumps(data) + '; throw Error();', encoding='utf8')

    def test_v3(self):
        for suffix in ('.m3u8', '_B123.m3u8', '_B123_2.m3u8'):
            name = NAME.replace('.m3u8', suffix)
            self.assertEqual(master(MASTER.replace(NAME, name), FILM)[1], name)
        self.assertEqual(media(VOD, FILM, PARTS, ''), TAGS)
        playlist, body = timeline(TAGS, PARTS, FILM['slug'])
        self.assertEqual(playlist.count('#EXTINF:'), 1)
        self.assertIn('#EXTINF:102.00000,', playlist)
        self.assertIn('/full.webvtt?', playlist)
        self.assertEqual(body, PARTS[1] + '\r\n')
        for bad in (VOD.replace('SEQUENCE:0', 'SEQUENCE:1'), VOD.replace('VERSION:3', 'VERSION:4'),
                    VOD.replace('TARGETDURATION:60', 'TARGETDURATION:61'),
                    VOD.replace('#EXT-X-ENDLIST', '#EXT-X-DISCONTINUITY\n#EXTINF:3.170,\nempty.webvtt\n#EXT-X-ENDLIST')):
            with self.assertRaises(Reject):
                media(bad, FILM, PARTS, '')
        with self.assertRaises(Reject):
            master(MASTER + '\n#EXT-X-MEDIA:TYPE=SUBTITLES,LANGUAGE="zh-Hans"', FILM)

    def test_repository_layout(self):
        out = self.root/'catalog'
        with patch('prepare.download') as fetch:
            rows = prepare(out)
            fetch.assert_not_called()
        self.assertEqual(len(rows), len(catalog()))
        self.assertFalse(list((out/'inputs').iterdir()))
        for spec, existing, allowed in catalog().values():
            folder = out/'movies'/spec['slug']
            self.assertRegex(folder.name, r'^\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*$')
            self.assertEqual({p.name for p in folder.iterdir()}, {'config.json','captions.json','timeline.json'})
            config = json.loads((folder/'config.json').read_text(encoding='utf8'))
            self.assertEqual(set(config), set(spec) | {'segment'})
            parts = json.loads((folder/'captions.json').read_text(encoding='utf8'))
            self.assertEqual(bool(parts), bool(existing or allowed))
            if existing:
                self.assertEqual(parts, existing['captions'])

    def test_literal(self):
        self.assertEqual(captions(self.js, FILM['segment']), PARTS)
        self.script(PARTS)
        self.assertEqual(captions(self.js, FILM['segment']), PARTS)
        for bad in (dict(list(self.data.items())[:1]),
                    {k.replace('_V2-', '-'): v for k,v in self.data.items()},
                    {**self.data, next(iter(self.data)).replace('vod-ap', 'vod-ak'): HEADER}):
            self.script(bad)
            with self.assertRaises(Reject):
                captions(self.js, FILM['segment'])
        self.js.write_text('var segments = {"x":1,"x":2}')
        with self.assertRaises(Reject):
            captions(self.js, FILM['segment'])

    def test_public_metadata_only(self):
        with patch('prepare.http.client.HTTPSConnection') as conn:
            for bad in (URL+'?secret', URL+'#frag', URL.replace('vod-ap', 'other'),
                        URL.replace('/sample/', '/../'), URL.replace('123', '321'),
                        URL.replace('https:', 'http:')):
                with self.assertRaises(Reject):
                    download(bad, FILM)
            conn.assert_not_called()
            conn.return_value.getresponse.return_value.status = 302
            with self.assertRaises(Reject):
                download(URL, FILM)
            conn.return_value.request.assert_called_once()
            conn.return_value.close.assert_called_once()

    def test_conflicts(self):
        vod = self.root/NAME
        vod.write_text(VOD)
        conflicting = self.root/'copy'/NAME
        conflicting.parent.mkdir()
        conflicting.write_text(VOD.replace('42.00000', '43.00000'))
        with self.assertRaises(Reject):
            evidence(FILM, PARTS, self.packages, [vod, conflicting], [], None, False)
        with self.assertRaises(Reject):
            evidence(FILM, PARTS, self.packages, [vod], [MASTER.replace('sample/', 'different/')], None, False)
        self.report['segments'] = 1
        with self.assertRaises(Reject):
            evidence(FILM, PARTS, self.packages, [vod], [], None, False)

    def test_master_fallback(self):
        with patch('prepare.download', return_value=VOD) as fetch:
            self.assertIsNone(evidence(FILM, PARTS, [], [], [MASTER], None, True)[1])
            fetch.assert_not_called()
            clean = MASTER.replace('?test=PRIVATE_CANARY', '')
            self.assertEqual(evidence(FILM, PARTS, [], [], [clean], None, True)[1], TAGS)
            fetch.assert_called_once()

    def test_catalog_and_reuse(self):
        out = self.root/'initial'
        spec = {k:v for k,v in FILM.items() if k != 'segment'}
        slug = spec['slug']
        repo = self.root/'movies'/slug
        repo.mkdir(parents=True)
        (repo/'config.json').write_text('{}')
        (repo/'movie_zh.js').write_text('const segments = ' + json.dumps(PARTS))
        self.packages[0][0].write_text(json.dumps(self.report))
        source = self.root/'masters'
        source.mkdir()
        records = {'P123_A456': (spec, None, True)}
        configs = {slug: (spec, {'rule': FILM['segment']})}
        with patch('prepare.ROOT', self.root), patch('prepare.catalog', return_value=records), \
             patch('prepare.movie_catalog', return_value=configs), patch('prepare.build') as build, \
             patch('prepare.download', return_value=VOD) as fetch:
            rows = prepare(out, [self.root], fetch=True)
            self.assertEqual(rows[0][-1], '仅补购买版 Master')
            self.assertEqual(rows[0][5], 1)
            build.assert_not_called()
            (source/'untitled.txt').write_text(MASTER)
            final = self.root/'final'
            prepare(final, [], [source], out, True)
            fetch.assert_called_once()
            build.assert_called_once()
            film = json.loads((final/'inputs'/(slug+'.json')).read_text())
            self.assertEqual(film, dict(FILM, timeline=TAGS, captions=PARTS))
            for file in final.rglob('*'):
                if file.is_file():
                    text = file.read_text(encoding='utf8')
                    self.assertNotIn('PRIVATE_CANARY', text)
                    self.assertNotIn('https:', text)
            (out/'movies'/slug/'captions.json').write_text('[]')
            rows = prepare(self.root/'bad', [], [source], out)
            self.assertIn('隔离', rows[0][-1])
            records['P123_A456'] = (spec, None, False)
            blocked = self.root/'blocked'
            prepare(blocked, [], [source], fetch=True)
            self.assertEqual(json.loads((blocked/'movies'/slug/'captions.json').read_text()), [])
            fetch.assert_called_once()
            build.assert_called_once()


if __name__ == '__main__':
    unittest.main()
