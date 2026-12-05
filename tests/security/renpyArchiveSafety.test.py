import importlib.util
import io
import os
from pathlib import Path
import pickle
import sys
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[2]
REN = ROOT / 'resources' / 'renpy'
sys.path.insert(0, str(REN))

def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

class ArchiveSafety(unittest.TestCase):
    def test_all_rpa_readers_reject_executable_globals(self):
        for folder in ['rpatool', 'unren_tools']:
            with self.subTest(reader=folder), tempfile.TemporaryDirectory(prefix='ot-rpa-safe-') as temp:
                marker = Path(temp) / 'unexpected-marker.txt'
                class Payload:
                    def __reduce__(self):
                        return (eval, ("__import__('pathlib').Path(%r).write_text('executed')" % str(marker),))
                reader = load('ot_' + folder, REN / folder / 'rpatool.py')
                try:
                    reader._unpickle(pickle.dumps(Payload(), protocol=2))
                except pickle.UnpicklingError:
                    pass
                self.assertFalse(marker.exists(), 'Archive metadata must never execute a callable')

    def test_primitive_legacy_and_modern_indexes_remain_readable(self):
        index = {'script.rpy': [(70, 20, b'prefix')], '日本語.rpy': [(100, 8)]}
        for folder in ['rpatool', 'unren_tools']:
            reader = load('ot_' + folder, REN / folder / 'rpatool.py')
            for protocol in [2, 3, 4, 5]:
                with self.subTest(reader=folder, protocol=protocol):
                    self.assertEqual(reader._unpickle(pickle.dumps(index, protocol=protocol)), index)

    def test_unpacker_rejects_reducer_in_real_archive(self):
        module = load('ot_unpacker', REN / 'unpack_renpy_all.py')
        # Avoid invoking the unrelated decompiler for this index-reader test.
        module.run_official_unrpyc = lambda *_: None
        with tempfile.TemporaryDirectory(prefix='ot-rpa-safe-') as temp:
            source = Path(temp) / 'input'; source.mkdir()
            output = Path(temp) / 'output'
            marker = Path(temp) / 'unexpected-marker.txt'
            class Payload:
                def __reduce__(self):
                    return (eval, ("__import__('pathlib').Path(%r).write_text('executed')" % str(marker),))
            header = b'RPA-3.0 0000000000000040 00000000\n'
            (source / 'story.rpa').write_bytes(header.ljust(64, b' ') + zlib.compress(pickle.dumps(Payload(), protocol=2)))
            module.unpack_all_rpa(str(source), str(output))
            self.assertFalse(marker.exists())

    def test_unpacker_cannot_write_parent_archive_entry(self):
        module = load('ot_unpacker', REN / 'unpack_renpy_all.py')
        module.run_official_unrpyc = lambda *_: None
        with tempfile.TemporaryDirectory(prefix='ot-rpa-safe-') as temp:
            source = Path(temp) / 'input'; source.mkdir()
            output = Path(temp) / 'output'
            payload = b'outside'
            index = {'../escaped.txt': [(64, len(payload))]}
            header = ('RPA-3.0 %016x 00000000\n' % (64 + len(payload))).encode()
            (source / 'story.rpa').write_bytes(header.ljust(64, b' ') + payload + zlib.compress(pickle.dumps(index, protocol=2)))
            module.unpack_all_rpa(str(source), str(output))
            self.assertFalse((Path(temp) / 'escaped.txt').exists())

    def test_in_place_scan_preserves_existing_engine_folders(self):
        module = load('ot_unpacker', REN / 'unpack_renpy_all.py')
        module.run_official_unrpyc = lambda *_: None
        with tempfile.TemporaryDirectory(prefix='ot-rpa-safe-') as temp:
            original = {}
            for name in ['common/keep.bin', 'renpy/keep.bin', 'nested/renpy/keep.bin']:
                file = Path(temp) / name; file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b'original engine resource'); original[file] = file.read_bytes()
            module.unpack_all_rpa(temp, temp)
            for file, expected in original.items():
                self.assertTrue(file.exists(), 'Extraction must not delete existing directories by name')
                self.assertEqual(file.read_bytes(), expected)

    def test_archive_paths_reject_windows_and_posix_escapes(self):
        for folder in ['rpatool', 'unren_tools']:
            reader = load('ot_' + folder, REN / folder / 'rpatool.py')
            for name in ['../outside', '..\\outside', '/absolute', 'C:\\outside', '\\\\server\\file', 'safe/../../outside', 'file:stream']:
                with self.subTest(reader=folder, name=name):
                    with self.assertRaises((ValueError, pickle.UnpicklingError)):
                        reader._unpickle(pickle.dumps({name: [(64, 1)]}, protocol=2))

if __name__ == '__main__':
    unittest.main()
