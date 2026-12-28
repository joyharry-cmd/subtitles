"""Exercise the preview entry point without importing any movie payloads."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Preview(unittest.TestCase):
    def test_independent(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            movie = base/'movies/2026-demo'
            movie.mkdir(parents=True)
            config = dict(resource='P123_A456', enabled=True, language='fr-FR',
                          publish_authorized=True, rights_evidence='Synthetic fixture')
            (movie/'config.json').write_text(json.dumps(config))
            header = 'WEBVTT\r\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\r\n\r\n'
            film = dict(slug='2026-demo', program='123', asset='456', language='fr-FR',
                        segment='P123_A456_fr-FR_subtitles_V2-',
                        timeline=['#EXTM3U', '#EXT-X-TARGETDURATION:60', '#EXT-X-VERSION:3',
                                  '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD',
                                  '#EXTINF:60.00000,', '#EXTINF:42.00000,', '#EXT-X-ENDLIST'],
                        captions=[header, header+'00:01:05.000 --> 00:01:07.000\r\nSynthetic\r\n'])
            (movie/'input.json').write_text(json.dumps(film))
            (base/'inputs').mkdir()
            (base/'inputs/2026-demo.json').write_text(json.dumps(film))
            common = ROOT/'independent/common'
            subprocess.run([sys.executable, common/'build.py', '--inputs', base/'movies',
                            '--out', base/'preview'], check=True)
            subprocess.run(['node', common/'test.cjs', base], check=True)
