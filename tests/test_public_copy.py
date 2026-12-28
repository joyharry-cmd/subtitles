"""Offline only. Neither the mock nor the SDK transport may contact a bucket."""
import json
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

from tools.layout import upload as up

ORIGIN = 'https://example-1250000000.invalid'
BUCKET = 'example-1250000000'
PREFIX = 'release/v1/replacement/'+'1'*40+'/'
SCRIPT = PREFIX+'movies/2000-example/caption.js'
MODULE = PREFIX+'replacement.module'
ROWS = [('release/script.js', b'caption', SCRIPT, b'caption'),
        ('release/old.module', b'old', MODULE, b'updated')]
MANIFEST = [dict(old=old, old_sha256=up.pkg.digest(before), key=key,
                 sha256=up.pkg.digest(data), size=len(data)) for old, before, key, data in ROWS]
SHA = up.pkg.digest((json.dumps(MANIFEST, indent=2)+'\n').encode())


class ServiceError(Exception):
    def __init__(self, status, code='NoSuchResource'):
        self.status = status
        self.code = code

    def get_status_code(self):
        return self.status

    def get_error_code(self):
        return self.code


class PublicCopy(unittest.TestCase):
    def setUp(self):
        self.public = {old: data for old, data, _, _ in ROWS}
        self.private = {}
        self.writes = []
        self.client = Mock(spec=['get_bucket_versioning', 'head_object', 'put_object'])
        self.client.get_bucket_versioning.return_value = {}
        self.client.head_object.side_effect = self.head
        self.client.put_object.side_effect = self.put
        self.provider = Mock(return_value=self.client)

    def get(self, url, size):
        key = urlsplit(url).path[1:]
        if key not in self.public:
            raise up.Forbidden()
        return self.public[key]

    def head(self, Bucket, Key):
        self.assertEqual(Bucket, BUCKET)
        self.assertIn(Key, (SCRIPT, MODULE))
        if Key not in self.private:
            raise ServiceError(404)
        return {'Content-Length': len(self.private[Key])}

    def put(self, **args):
        key = args['Key']
        self.assertNotIn(key, self.public)
        self.assertNotIn(key, self.private)
        self.assertEqual(args, dict(Bucket=BUCKET, Key=key, Body=dict((k, d) for _, _, k, d in ROWS)[key],
                                    ACL='public-read', ForbidOverwrite='true', EnableMD5=True))
        if key == MODULE:
            self.assertEqual(self.public[SCRIPT], b'caption')
        self.writes.append(key)
        self.public[key] = args['Body']

    def execute(self, consent=True, sha=SHA):
        fake = SimpleNamespace(CosServiceError=ServiceError)
        with patch.dict(sys.modules, {'qcloud_cos.cos_exception': fake}):
            up._transfer(ROWS, ORIGIN, execute=True, provider=self.provider, get=self.get,
                        allow_public_read_copy=consent, reviewed_sha256=sha)

    def test_consent_and_default(self):
        with self.assertRaises(up.Forbidden):
            self.execute(consent=False)
        for sha in (None, '0'*64):
            with self.assertRaisesRegex(ValueError, 'digest'):
                self.execute(sha=sha)
        up._transfer(ROWS, ORIGIN, provider=self.provider, allow_public_read_copy=True,
                    get=Mock(side_effect=AssertionError))
        self.provider.assert_not_called()

    def test_complete_source_check_before_provider(self):
        self.public['release/old.module'] = b'tampered'
        with self.assertRaisesRegex(ValueError, 'source'):
            self.execute()
        del self.public['release/old.module']
        with self.assertRaises(up.Forbidden):
            self.execute()
        self.provider.assert_not_called()

    def test_missing_then_resume(self):
        self.execute()
        self.assertEqual(self.writes, [SCRIPT, MODULE])
        self.assertEqual(self.client.head_object.call_count, 4)
        self.execute()
        self.assertEqual(self.writes, [SCRIPT, MODULE])
        self.provider.assert_called_once()

    def test_existing_private_even_if_identical(self):
        for content in (b'updated', b'conflict'):
            self.private[MODULE] = content
            with self.assertRaisesRegex(ValueError, 'non-public'):
                self.execute()
        self.client.put_object.assert_not_called()

    def test_uncertain_head_or_version(self):
        for status, code in [(403, 'AccessDenied'), (404, 'NoSuchBucket'), (500, 'Unknown')]:
            self.client.head_object.side_effect = ServiceError(status, code)
            with self.assertRaisesRegex(ValueError, 'inconclusive'):
                self.execute()
        self.client.head_object.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.execute()
        self.client.get_bucket_versioning.return_value = {'Status': 'Enabled'}
        with self.assertRaisesRegex(ValueError, 'versioning'):
            self.execute()
        self.client.put_object.assert_not_called()

    def test_race_after_preflight(self):
        self.client.head_object.side_effect = [ServiceError(404), ServiceError(404), {}]
        with self.assertRaisesRegex(ValueError, 'non-public'):
            self.execute()
        self.client.put_object.assert_not_called()

    def test_private_after_put_never_rewritten(self):
        def blocked(**args):
            self.private[args['Key']] = args['Body']
        self.client.put_object.side_effect = blocked
        with self.assertRaises(up.Forbidden):
            self.execute()
        with self.assertRaisesRegex(ValueError, 'non-public'):
            self.execute()
        self.assertEqual(self.client.put_object.call_count, 1)
        self.assertNotIn(MODULE, self.private)

    def test_uncertain_put_resumes_from_public_get(self):
        def interrupted(**args):
            self.put(**args)
            raise TimeoutError()
        self.client.put_object.side_effect = interrupted
        with self.assertRaises(TimeoutError):
            self.execute()
        self.client.put_object.side_effect = self.put
        self.execute()
        self.assertEqual(self.writes, [SCRIPT, MODULE])

    def test_real_sdk_transport(self):
        try:
            from qcloud_cos import CosConfig, CosS3Client
            from qcloud_cos.cos_exception import CosServiceError
        except ImportError:
            self.skipTest('optional local COS SDK')
        client = CosS3Client(CosConfig(Region='ap-beijing', SecretId='dummy', SecretKey='dummy'))
        for consent in (False, True):
            sent = []
            for key in (SCRIPT, MODULE):
                self.public.pop(key, None)

            def send(method, url, **kwargs):
                key = urlsplit(url).path[1:]
                if method == 'GET':
                    return Mock(content=b'<VersioningConfiguration/>')
                self.assertIn(key, (SCRIPT, MODULE))
                if method == 'HEAD':
                    self.assertTrue(consent)
                    raise CosServiceError('HEAD', {'code': 'NoSuchResource'}, 404)
                self.assertEqual(method, 'PUT')
                headers = kwargs['headers']
                self.assertEqual(headers['x-cos-forbid-overwrite'], 'true')
                self.assertIn('Content-MD5', headers)
                if consent:
                    self.assertEqual(headers['x-cos-acl'], 'public-read')
                else:
                    self.assertNotIn('x-cos-acl', headers)
                self.public[key] = kwargs['data']
                sent.append(key)
                return Mock(headers={})

            def get(url, size):
                if consent:
                    return self.get(url, size)
                return self.public.get(urlsplit(url).path[1:])

            with patch.object(client, 'send_request', side_effect=send):
                up._transfer(ROWS, ORIGIN, execute=True, provider=lambda: client, get=get,
                            allow_public_read_copy=consent, reviewed_sha256=SHA)
            self.assertEqual(sent, [SCRIPT, MODULE])

    def test_cli_confirmation(self):
        args = ['upload', '--origin', ORIGIN, '--package', 'example',
                '--allow-public-read-copy']
        with patch('sys.argv', args), patch.object(up, 'plan', return_value=ROWS), \
                patch.object(up.runpy, 'run_path') as provider, \
                patch.object(up.http.client, 'HTTPSConnection') as http, \
                patch.object(up.logging, 'disable'):
            up.main()
            args.append('--execute')
            with self.assertRaisesRegex(ValueError, 'requires trusted provider'):
                up.main()
            args.extend(['--sha256', SHA])
            with self.assertRaisesRegex(ValueError, 'requires trusted provider'):
                up.main()
            provider.assert_not_called()
            http.assert_not_called()
