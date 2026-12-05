from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
from types import ModuleType, SimpleNamespace
from unittest.mock import patch
import sys

worker = run_path(str(Path(__file__).resolve().parents[2] / 'resources/local_translation_worker.py'))
load = worker['load_marian_tokenizer']
native = ModuleType('fixture_marian')
sentencepiece = ModuleType('sentencepiece')


def original_loader(_filename, _options):
    return 'original loader'


def sentencepiece_loader(*, model_proto, **options):
    return model_proto, options


native.load_spm = original_loader
sentencepiece.SentencePieceProcessor = sentencepiece_loader


class Tokenizer:
    __module__ = native.__name__

    @classmethod
    def from_pretrained(cls, directory, *, local_files_only):
        assert local_files_only
        return native.load_spm(Path(directory) / 'source.spm', {'nbest_size': 0})


class BrokenTokenizer(Tokenizer):
    __module__ = native.__name__

    @classmethod
    def from_pretrained(cls, directory, *, local_files_only):
        raise ValueError('Tokenizer failed')


with TemporaryDirectory() as temporary:
    unicode_directory = Path(temporary) / 'modelo \u65e5\u672c\u8a9e'
    unicode_directory.mkdir()
    (unicode_directory / 'source.spm').write_bytes(b'fixture bytes')
    with patch.dict(sys.modules, {native.__name__: native, sentencepiece.__name__: sentencepiece}):
        with patch.dict(load.__globals__, {'os': SimpleNamespace(name='nt')}):
            assert load(Tokenizer, unicode_directory) == (b'fixture bytes', {'nbest_size': 0})
            assert native.load_spm is original_loader
            assert load(Tokenizer, 'ascii-model') == 'original loader'
            try:
                load(BrokenTokenizer, unicode_directory)
            except ValueError as error:
                assert str(error) == 'Tokenizer failed'
            else:
                raise AssertionError('The tokenizer failure was swallowed')
            assert native.load_spm is original_loader
        with patch.dict(load.__globals__, {'os': SimpleNamespace(name='posix')}):
            assert load(Tokenizer, unicode_directory) == 'original loader'
print('pass=6 fail=0')
