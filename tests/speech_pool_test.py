import unittest,importlib.util,fcntl,tempfile,os
from unittest.mock import patch
from pathlib import Path

spec=importlib.util.spec_from_file_location('speech_pool',Path(__file__).resolve().parents[1]/'scripts/speech_pool.py')
pool=importlib.util.module_from_spec(spec)
spec.loader.exec_module(pool)

class PoolTests(unittest.TestCase):
    def test_profile_limits(self):
        # Verify the default decision independently of the caller's runtime
        # serial preference. The production worker must keep AIVIS_SERIAL=1.
        with patch.dict(os.environ, {'AIVIS_SERIAL': '0'}):
            for kind in ('it','n1'):
                self.assertEqual(pool.choose(kind,0,0,0),1)
                self.assertEqual(pool.choose(kind,1,1600,1600),1)
                self.assertEqual(pool.choose(kind,80,500,8),1)
            self.assertEqual(pool.choose('it',13,1147,163),3)
            self.assertEqual(pool.choose('n1',60,2082,92),3)
        with patch.dict(os.environ,{'AIVIS_SERIAL':'1'}):
            self.assertEqual(pool.choose('it',13,1147,163),1)
            self.assertEqual(pool.choose('n1',60,2082,92),1)

    def test_inherited_descriptor_only(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(pool,'LOCK',Path(directory)/'recording.lock'):
            with pool.LOCK.open('a+') as handle:
                self.assertFalse(pool.readable(handle.fileno()))
                fcntl.flock(handle,fcntl.LOCK_EX)
                self.assertTrue(pool.readable(handle.fileno()))
                with pool.LOCK.open('rb') as other:
                    self.assertFalse(pool.readable(other.fileno()))

    def test_resource_fallback(self):
        with patch.object(pool,'readable',return_value=True),patch.object(pool,'available',return_value=False),patch.object(pool,'start') as start:
            with pool.engines('n1',60,2082,92,4) as urls:
                self.assertEqual(urls,[pool.PRIMARY])
            start.assert_not_called()

    def test_unavailable_auxiliary_releases_owned_engines_before_fallback(self):
        from unittest.mock import Mock
        child=Mock()
        child.poll.return_value=None
        child.returncode=0
        def start(fd,threads,children):
            if children:raise RuntimeError('startup failed')
            children.append(child)
            return 'http://127.0.0.1:1234'
        with patch.object(pool,'choose',return_value=3),patch.object(pool,'readable',return_value=True),patch.object(pool,'available',return_value=True),patch.object(pool,'capacity',return_value=True),patch.object(pool,'verified',return_value=True),patch.object(pool,'ENGINE',Path(__file__)),patch.object(pool,'MODEL',Path(__file__)),patch.object(pool,'MODEL_HASH',pool.hashlib.sha256(Path(__file__).read_bytes()).hexdigest()),patch.object(pool,'start',side_effect=start):
            with pool.engines('it',14,1200,180,4) as urls:
                self.assertEqual(urls,[pool.PRIMARY])
                child.wait.assert_called_once()
                child.poll.return_value=0
        child.send_signal.assert_called_once_with(pool.signal.SIGINT)
