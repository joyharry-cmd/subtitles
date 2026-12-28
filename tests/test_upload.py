import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from tools.layout import upload as up

ORIGIN = 'https://test.invalid'
PREFIX = 'release/v1/replacement/'+'1'*40+'/'
ROWS = [('release/a.js', b'a', PREFIX+'movies/2000-example/caption.js', b'a'),
        ('release/r.module', b'r', PREFIX+'replacement.module', b'new')]


class Upload(unittest.TestCase):
    def setUp(self):
        self.public = {ORIGIN+'/'+old: data for old, data, _, _ in ROWS}
        self.calls = []
        self.client = Mock()
        self.client.get_bucket_versioning.return_value = {'VersioningConfiguration': None}
        self.client.put_object.side_effect = self.put
        self.provider = Mock(return_value=self.client)

    def put(self, **args):
        self.assertEqual(set(args), {'Bucket', 'Body', 'Key', 'EnableMD5', 'ForbidOverwrite'})
        self.assertEqual(args['ForbidOverwrite'], 'true')
        self.assertIs(args['EnableMD5'], True)
        self.assertEqual(args['Bucket'], 'test')
        key = args['Key']
        self.assertNotIn(ORIGIN+'/'+key, self.public)
        self.calls.append(key)
        self.public[ORIGIN+'/'+key] = args['Body']

    def execute(self):
        up._transfer(ROWS, ORIGIN, execute=True, provider=self.provider,
                    get=lambda url, size: self.public.get(url))

    def test_default_dry(self):
        get = Mock()
        up._transfer(ROWS, ORIGIN, provider=self.provider, get=get)
        self.provider.assert_not_called()
        get.assert_not_called()
        with self.assertRaises(ValueError):
            up._transfer(ROWS, ORIGIN, execute=True, get=get)
        get.assert_not_called()

    def test_resume_after_uncertain_put(self):
        def interrupted(**args):
            self.put(**args)
            raise TimeoutError()
        self.client.put_object.side_effect = interrupted
        with self.assertRaises(TimeoutError):
            self.execute()
        self.assertEqual(self.calls, [ROWS[0][2]])
        self.client.put_object.side_effect = self.put
        self.execute()
        self.execute()
        self.assertEqual(self.calls, [r[2] for r in ROWS])

    def test_reject_conflict_before_writes(self):
        self.public[ORIGIN+'/'+ROWS[1][2]] = b'different'
        with self.assertRaisesRegex(ValueError, 'conflict'):
            self.execute()
        self.provider.assert_not_called()

    def test_public_read_required(self):
        self.client.put_object.side_effect = None
        with self.assertRaisesRegex(ValueError, 'read-back'):
            self.execute()
        self.assertEqual(self.client.put_object.call_count, 1)
        self.public.clear()
        with self.assertRaisesRegex(ValueError, 'source'):
            self.execute()

    def test_versioning_or_race(self):
        for state in [{'Status': 'Enabled'}, {'Status': 'Suspended'}, None]:
            self.client.get_bucket_versioning.return_value = state
            with self.assertRaisesRegex(ValueError, 'versioning'):
                self.execute()
        self.client.put_object.assert_not_called()
        self.client.get_bucket_versioning.return_value = {}
        self.client.put_object.side_effect = FileExistsError()
        with self.assertRaises(FileExistsError):
            self.execute()
        self.assertEqual(self.client.put_object.call_count, 1)

    @patch('tools.layout.upload.pkg.check_origin')
    @patch('tools.layout.upload.generate', return_value=ROWS)
    def test_manifest_tampering(self, generate, check):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            up.pkg.save(root, ROWS)
            path = root/'upload.json'
            good = path.read_bytes()
            self.assertEqual(up.plan(root, ORIGIN, up.pkg.digest(good)), ROWS)
            items = json.loads(good)
            for bad in [items[::-1], items[1:], items*2,
                        [dict(items[0], key='../escape'), items[1]],
                        [dict(items[0], sha256='0'*64), items[1]]]:
                path.write_text(json.dumps(bad))
                with self.assertRaises(ValueError):
                    up.plan(root, ORIGIN)
            path.write_bytes(good)
            (root/'objects'/ROWS[0][2]).write_bytes(b'other')
            with self.assertRaisesRegex(ValueError, 'corrupt'):
                up.plan(root, ORIGIN)

    @patch('http.client.HTTPSConnection')
    def test_public_status(self, connection):
        response = connection.return_value.getresponse.return_value
        for status in [301, 403, 500]:
            response.status = status
            with self.assertRaises(ValueError):
                up.public_get(ORIGIN+'/key', 1)
        response.status = 404
        self.assertIsNone(up.public_get(ORIGIN+'/key', 1))
        connection.return_value.request.assert_called_with('GET', '/key')

    def test_optional_sdk_header(self):
        try:
            from qcloud_cos import CosConfig, CosS3Client
        except ImportError:
            self.skipTest('optional local COS SDK')
        client = CosS3Client(CosConfig(Region='ap-beijing', SecretId='dummy', SecretKey='dummy'))
        result = Mock(headers={}, content=b'<VersioningConfiguration/>')
        with patch.object(client, 'send_request', return_value=result) as send:
            bucket = 'example-1250000000'
            version = client.get_bucket_versioning(Bucket=bucket)
            self.assertIn(version, ({}, {'VersioningConfiguration': None},
                                    {'VersioningConfiguration': ''}))
            client.put_object(Bucket=bucket, Key=ROWS[0][2], Body=b'a',
                              EnableMD5=True, ForbidOverwrite='true')
            headers = send.call_args.kwargs['headers']
            self.assertEqual(headers['x-cos-forbid-overwrite'], 'true')
            self.assertIn('Content-MD5', headers)
