"""Use repository timing tags and synthetic Master/URI fixtures only."""
import json
import tempfile
import subprocess
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

from build import HERE, build
from ingest import catalog, ingest, master, media, Reject

FAKE_DIR='HLSVideo123/v4/00/00/00/00000000-0000-0000-0000-000000000000'


def fixture(film,tags):
    directory=film.get('directory',FAKE_DIR)
    name=film['segment'][:-1]+'_B1.m3u8'
    lines=['#EXTM3U','#EXT-X-SESSION-DATA:DATA-ID="com.apple.hls.feature.adam-id",VALUE="'+film['asset']+'"']
    for p in ['ap','ak','fa']:
        link=f'https://vod-{p}-amt.tv.apple.com/itunes-assets/{directory}/{name}?test=PRIVATE_CANARY'
        lines.extend([f'#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="{p}",LANGUAGE="{film["language"]}",PATHWAY-ID="{p}",URI="{link}"',
                      f'#EXT-X-STREAM-INF:BANDWIDTH=100,PATHWAY-ID="{p}",SUBTITLES="{p}"','variant.m3u8'])
    vod=[]
    i=0
    for tag in tags:
        vod.append(tag)
        if tag.startswith('#EXTINF:'):
            key='empty' if '#EXT-X-DISCONTINUITY' in vod else film['segment']+str(i)
            vod.append(key+'.webvtt?test=PRIVATE_CANARY')
            i+=1
    return '\n'.join(lines),'\n'.join(vod)


class ImportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records=catalog()
        cls.real=[]
        for f,parts,existing,_ in cls.records.values():
            if existing:
                tags=json.loads((HERE/(f['slug']+'.json')).read_text())['timeline']
                cls.real.append((f,parts,tags,*fixture(f,tags)))

    def test_catalog(self):
        self.assertEqual(len(self.records),63)
        self.assertEqual(sum(bool(f.get('directory')) for f,*_ in self.records.values()),61)
        self.assertEqual(len({r[0]['slug'] for r in self.records.values()}),63)
        self.assertFalse(self.records['P1202756692_A544128124'][3])
        self.assertEqual(len(self.records['P1389739052_A1122228373'][1]),88)

    def test_three_timelines(self):
        self.assertEqual(len(self.real),3)
        for f,parts,tags,m,v in self.real:
            directory,_=master(m,f)
            self.assertEqual(media(v,f,parts,directory),tags)

    def test_master_failures(self):
        f,_,_,m,_=self.real[0]
        for bad in [m.replace(f['asset'],'0'),m.replace('vod-ak','vod-evil'),
                    m.replace('_B1','_V2_B1'),m.replace(f['directory'],FAKE_DIR),
                    m.replace('TYPE=SUBTITLES','TYPE=AUDIO'),m.replace('GROUP-ID','LANGUAGE'),
                    m+'\n'+m,m.replace('PATHWAY-ID="ap"','PATHWAY-ID="fa"')]:
            with self.subTest(case=len(bad)),self.assertRaises(Reject):
                master(bad,f)

    def test_vod_failures(self):
        f,parts,tags,_,v=self.real[0]
        for bad in [v.replace('0.webvtt','1.webvtt',1),v.replace('subtitles-','subtitles_V2-'),
                    v.replace('#EXT-X-ENDLIST',''),v.replace('#EXT-X-DISCONTINUITY',''),
                    v.replace('3.17000','3.18000'),v.replace('empty.webvtt','extra.webvtt'),
                    v.replace(tags[4],'#EXTINF:0.00100,'),v.replace('VOD','EVENT'),
                    v.replace(tags[4],'#EXT-X-KEY:METHOD=AES-128\n'+tags[4]),
                    v.replace(tags[4],'#EXT-X-DISCONTINUITY\n'+tags[4]),
                    v.replace(f['segment'],'https://example.invalid/'+f['segment']),v+'\n#EXT-X-ENDLIST']:
            with self.subTest(case=len(bad)),self.assertRaises(Reject):
                media(bad,f,parts,f['directory'])

    def test_batch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for f,parts,tags,m,v in self.real:
                folder=root/'src'/f['slug']
                folder.mkdir(parents=True)
                (folder/'master.txt').write_text(m)
                (folder/'playlist.m3u8').write_text(v)
            rows=ingest(root/'src',root/'out')
            self.assertEqual(sum('复核一致' in r[-2] for r in rows),3)
            self.assertFalse(list((root/'out/inputs').iterdir()))
            self.assertNotIn('PRIVATE_CANARY',(root/'out/report.csv').read_text())

    def test_holdout_build(self):
        # In a disposable workspace, hold back Braveheart and re-import its known timeline.
        f,parts,tags,m,v=self.real[0]
        self.assertEqual(f['slug'],'1995-braveheart')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            work=root/'independent/v2'
            work.mkdir(parents=True)
            for name in ['build.py','ingest.py','master.in','test.cjs','2017-coco.json','2022-the-menu.json']:
                shutil.copy(HERE/name,work)
            original=HERE.parents[1]
            (root/'shadowrocket').mkdir()
            shutil.copy(original/'shadowrocket/subtitles-independent-movies-v1.module',root/'shadowrocket')
            for folder in (original/'movies').iterdir():
                if folder.name.lower().removeprefix('itunes-movie-') in {x[0]['slug'] for x in self.real}:
                    shutil.copytree(folder,root/'movies'/folder.name)
            src=root/'src'
            src.mkdir()
            (src/'master.m3u8').write_text(m)
            (src/'playlist.m3u8').write_text(v)
            import sys
            subprocess.run([sys.executable,'-X','utf8','-B','ingest.py',src,root/'stage'],cwd=work,check=True)
            self.assertTrue((root/'stage/inputs/1995-braveheart.json').exists())
            subprocess.run(['node','test.cjs',root/'stage'],cwd=work,check=True)
            for file in (root/'stage').rglob('*'):
                if file.is_file():
                    self.assertNotIn('PRIVATE_CANARY',file.read_text(encoding='utf-8'))

    def test_staging_only(self):
        # Treat one verified film as pending. No synthetic timeline for an unknown film.
        f,parts,tags,m,v=self.real[0]
        resource='P'+f['program']+'_A'+f['asset']
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/'src'
            src.mkdir()
            (src/'master.m3u8').write_text(m)
            (src/'playlist.m3u8').write_text(v)
            report=dict(track=dict(movie_id=f['program'],asset_id=f['asset'],language=f['language'],
                                   track=m.split('URI="')[1].split('"')[0]),segments=len(parts),
                        playlist_segments=len(parts)+2,trailing_placeholders=2,
                        mapping='MPEGTS:900000,LOCAL:00:00:00.000',cue_counts=[s.count('-->') for s in parts])
            (src/'report.json').write_text(json.dumps(report))
            with patch('ingest.catalog',return_value={resource:(f,parts,False,True)}),patch('ingest.build') as run:
                ingest(src,root/'ok')
                run.assert_called_once()
                self.assertEqual(json.loads(next((root/'ok/inputs').iterdir()).read_text()),dict(f,timeline=tags))
                report['segments']=0
                (src/'report.json').write_text(json.dumps(report))
                rows=ingest(src,root/'conflict')
                self.assertIn('工厂报告',rows[0][-1])
                run.assert_called_once()
            with patch('build.HERE',root/'ok'):
                # use the actual template but an empty base catalog
                (root/'ok/master.in').write_bytes((HERE/'master.in').read_bytes())
                build('LOCAL',list((root/'ok/inputs').glob('*.json')),root/'preview')
            self.assertTrue((root/'preview/independent-v2.module').exists())
            for file in (root/'preview').iterdir():
                self.assertNotIn('PRIVATE_CANARY',file.read_text())


if __name__=='__main__':
    unittest.main()
