"""Read RPA index data without importing archive-selected Python objects."""
import io
import ntpath
import os
import pickle
import pickletools


def _legacy_bytes(value, encoding='latin1', errors='strict'):
    # Python 3 protocol-2 bytes use this single REDUCE operation. Never expose
    # arbitrary codec lookup or the real _codecs module to archive metadata.
    if not isinstance(value, str) or encoding not in ('latin1', 'latin-1') or errors != 'strict':
        raise pickle.UnpicklingError('Unsupported legacy byte encoding in RPA index')
    return value.encode('latin1')


class _ArchiveUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        if module == '_codecs' and name == 'encode':
            return _legacy_bytes
        raise pickle.UnpicklingError('Executable objects are not allowed in RPA indexes')


def archive_name(name):
    if isinstance(name, bytes):
        try:
            name = name.decode('utf-8')
        except UnicodeDecodeError:
            name = name.decode('latin1')
    if not isinstance(name, str) or not name or '\x00' in name:
        raise ValueError('Invalid RPA entry name')
    portable = name.replace('\\', '/')
    if ntpath.splitdrive(portable)[0] or portable.startswith('/') or '..' in portable.split('/') or ':' in portable:
        raise ValueError('RPA entry escapes its extraction directory')
    return portable


def load_archive_index(data):
    # EXT opcodes can reuse a process-wide pickle extension cache without
    # invoking find_class. Archive indexes need no registered object types.
    for opcode, _, _ in pickletools.genops(data):
        if opcode.name in ('EXT1', 'EXT2', 'EXT4', 'PERSID', 'BINPERSID'):
            raise pickle.UnpicklingError('Object references are not allowed in RPA indexes')
    index = _ArchiveUnpickler(io.BytesIO(data), encoding='latin1').load()
    if not isinstance(index, dict):
        raise pickle.UnpicklingError('RPA index must be a dictionary')
    validated = {}
    for name, entries in index.items():
        safe_name = archive_name(name)
        if safe_name in validated:
            raise ValueError('Duplicate normalized RPA entry name')
        validated[safe_name] = entries
    return validated


def archive_output(root, name):
    base = os.path.realpath(root)
    target = os.path.realpath(os.path.join(base, archive_name(name)))
    if os.path.normcase(os.path.commonpath([base, target])) != os.path.normcase(base):
        raise ValueError('RPA entry resolves outside its extraction directory')
    return target
