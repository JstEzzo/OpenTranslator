import os
import sys
import struct
import json
import hashlib
import re
import shutil
import tempfile
import csv
import io
# The embedded Python (._pth) does not put the script's folder on sys.path.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import subprocess
from godot_binary_scene import scene_strings, apply_scene_strings, from_compressed
from godot_text_scene import text_scene_strings, apply_text_scene
import godot_translation as translation
import godot_dialogue_json as dialogue_json

# Force UTF-8 on Windows stdout/stderr
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

def parse_pck(pck_path):
    # Godot 4.6.1 core/io/file_access_pack.cpp defines the embedded footer and v3 index.
    archive_size = os.path.getsize(pck_path)
    with open(pck_path, 'rb') as fp:
        def take(size):
            data = fp.read(size)
            if len(data) != size:
                raise ValueError('Truncated PCK directory')
            return data
        def u32():
            return struct.unpack('<I', take(4))[0]
        pack_start = 0
        embedded = False
        if take(4) != b'GDPC':
            if archive_size < 52:
                return {'error': 'Invalid PCK magic', 'code': 'PCK_INVALID_HEADER'}
            fp.seek(-12, os.SEEK_END)
            length, magic = struct.unpack('<Q4s', take(12))
            if magic != b'GDPC' or not 40 <= length <= archive_size - 12:
                return {'error': 'Invalid embedded PCK footer', 'code': 'PCK_INVALID_HEADER'}
            pack_start = archive_size - 12 - length
            archive_size -= 12
            embedded = True
            fp.seek(pack_start)
            if take(4) != b'GDPC':
                return {'error': 'Invalid PCK magic', 'code': 'PCK_INVALID_HEADER'}
        version = u32()
        major, minor, patch = u32(), u32(), u32()
        # 0: Godot 1 and 2; 1: Godot 3; 2 to 4: Godot 4 (core/io/file_access_pack.h of each version).
        if version > 4:
            return {'error': 'Unsupported PCK format version', 'code': 'PCK_UNSUPPORTED_VERSION'}
        flags = u32() if version >= 2 else 0
        file_base = struct.unpack('<Q', take(8))[0] if version >= 2 else 0
        if version >= 3 or (version == 2 and flags & 2):
            file_base += pack_start
        if version >= 3:
            directory = pack_start + struct.unpack('<Q', take(8))[0]
            if not pack_start + 40 <= directory <= archive_size - 4:
                raise ValueError('Invalid PCK directory offset')
            fp.seek(directory)
        else:
            take(64)
        table_offset = fp.tell()
        file_count = u32()
        info = {'magic': 'GDPC', 'pckVersion': version,
                'godotVersion': f'{major}.{minor}.{patch}',
                'major': major, 'minor': minor, 'patch': patch,
                'fileBase': file_base, 'fileTableOffset': table_offset,
                'fileCount': file_count, 'flags': flags, 'files': [],
                'packStart': pack_start, 'embedded': embedded}
        if flags & 1:
            return {**info, 'error': 'Encrypted PCK directory requires the game-specific key; no strings were read.',
                    'code': 'PCK_ENCRYPTED_DIRECTORY'}
        if flags & 4:
            return {**info, 'error': 'The files of this PCK are stored outside it (sparse bundle); this layout is not supported.',
                    'code': 'PCK_SPARSE_BUNDLE'}
        if flags & ~3:
            return {**info, 'error': 'Unsupported PCK storage flags', 'code': 'PCK_UNSUPPORTED_FLAGS'}
        if file_count > min(1000000, archive_size // 32):
            raise ValueError('Invalid PCK file count')
        for _ in range(file_count):
            path_length = u32()
            if path_length == 0 or path_length > 16384:
                raise ValueError('Invalid PCK entry name length')
            path_bytes = take(path_length)
            name = path_bytes.rstrip(b'\x00').decode('utf-8', errors='strict')
            entry_position = fp.tell()
            offset, size = struct.unpack('<QQ', take(16))
            digest = take(16)
            entry_flags = u32() if version >= 2 else 0
            if not entry_flags & 2 and (file_base + offset > archive_size or size > archive_size - file_base - offset):
                raise ValueError('Invalid PCK entry data bounds')
            info['files'].append({'path': name, 'raw_path_bytes': path_bytes,
                                  'offset': offset, 'size': size, 'md5': digest.hex(),
                                  'md5_bytes': digest, 'flags': entry_flags,
                                  'directoryEntryPosition': entry_position})
        return info


def checksum_ok(entry, raw):
    # The pack tool of Godot 2 and 3 leaves the checksum empty.
    return entry['md5_bytes'] == bytes(16) or hashlib.md5(raw).digest() == entry['md5_bytes']


def localization_columns(header):
    # Accept keyed Godot tables and explicitly named text columns.
    keyed = bool(header) and header[0].lstrip('\ufeff').strip().casefold() in ('key', 'keys')
    columns = {}
    for index, name in enumerate(header):
        name = name.strip().casefold().lstrip('\ufeff')
        field = re.fullmatch(r'(?:text|dialogue|テキスト)(?:[_-]([a-z0-9_-]+)|\(([a-z0-9_-]+)\))', name)
        bare_locale = keyed and index and re.fullmatch(r'[a-z]{2}(?:[-_][a-z0-9]{2,8})*', name)
        locale = (field[1] or field[2]) if field else (name if bare_locale else '')
        if not re.fullmatch(r'[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*', locale):
            continue
        locale = locale.replace('_', '-')
        if locale == 'jp':
            locale = 'ja'
        if locale not in columns.values():
            columns[index] = locale
    return columns


def select_column(columns, requested):
    requested = requested.casefold().replace('_', '-')
    if requested not in ('', 'auto'):
        selected = select_locale(set(columns.values()), requested)
        return next((column for column, locale in columns.items() if locale == selected), None)
    for locale in ('en', 'ja'):
        for column, language in columns.items():
            if language == locale:
                return column
        for column, language in columns.items():
            if language.split('-')[0] == locale:
                return column
    return next(iter(columns), None)


def read_localization_table(fp, pack, entry):
    if entry['flags'] or entry['size'] > 16 * 1024 * 1024:
        return None
    fp.seek(pack['fileBase'] + entry['offset'])
    raw = fp.read(entry['size'])
    content = raw.decode('utf-8')
    if entry['path'].lower().endswith('.tsv'):
        lines = re.split(r'(\r\n|\n|\r)', content)
        rows = [line.split('\t') for line in lines[::2]]
        def encode(updated):
            lines[::2] = ['\t'.join(row) for row in updated]
            return ''.join(lines).encode('utf-8')
    else:
        bom = '\ufeff' if content.startswith('\ufeff') else ''
        rows = list(csv.reader(io.StringIO(content.removeprefix(bom), newline=''), strict=True))
        newline = '\r\n' if '\r\n' in content else '\n'
        def encode(updated):
            output = io.StringIO(newline='')
            csv.writer(output, lineterminator=newline).writerows(updated)
            return (bom + output.getvalue()).encode('utf-8')
    columns = localization_columns(rows[0]) if rows else {}
    return (raw, rows, columns, encode) if columns else None


def dialogic_text_span(line):
    text = line.strip()
    start = len(line) - len(line.lstrip())
    if not text or re.match(r'^(?:#|(?:join|leave|update|if|elif|else|set|label|jump|return|do|call)(?:\s|:|$))', text):
        return None
    # "#id:1a" at the end names the line in the game's translation tables; it
    # is never shown, and a changed one would lose the line's translation.
    end = start + len(re.sub(r'\s*#id:\w+$', '', text))
    if text.startswith('- '):
        start += 2
        suffix = re.search(r'\s+\|\s*|\s+\[if\s', line[start:end])
        if suffix:
            end = start + suffix.start()
    else:
        speaker = re.match(r'^[\w./-]+(?:\s+\([^)\r\n]+\))?:\s+', text)
        if speaker:
            start += speaker.end()
    if line[start:end].endswith('\\'):
        end -= 1
    while start < end and line[start].isspace():
        start += 1
    while end > start and line[end - 1].isspace():
        end -= 1
    if not re.search(r'[^\W\d_]', re.sub(r'\[[^\]]*\]|\{[^}]*\}', '', line[start:end])):
        return None
    return start, end


def read_dialogic_timeline(fp, pack, entry):
    if entry['flags'] or entry['size'] > 4 * 1024 * 1024:
        return None
    fp.seek(pack['fileBase'] + entry['offset'])
    raw = fp.read(entry['size'])
    try:
        lines = raw.decode('utf-8').splitlines(keepends=True)
    except UnicodeDecodeError:
        return None
    return raw, lines


def read_scene(fp, pack, entry):
    if entry['flags'] or not 4 <= entry['size'] <= 16 * 1024 * 1024:
        return b''
    fp.seek(pack['fileBase'] + entry['offset'])
    return fp.read(entry['size'])


RESOURCE_LIMIT = 16 * 1024 * 1024
# A resource of the game itself is a Resource with a script; other classes are meshes, textures...
RESOURCE_KINDS = ('Resource', 'Translation') + translation.COMPRESSED


def node_binary():
    bundled = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'bin', 'node.exe')
    return os.environ.get('OT_NODE') or (bundled if os.path.exists(bundled) else 'node')


def inflate(pck_path, pack, items):
    """items: [(entry, wanted classes or None)] saved as RSCC. {path: plain file}; absent when not readable."""
    if not items:
        return {}
    request = {'file': os.path.abspath(pck_path), 'items': [
        {'offset': pack['fileBase'] + entry['offset'], 'size': entry['size'], 'kinds': kinds} for entry, kinds in items]}
    # Without it only the compressed files stay unread, never the rest of the pack.
    try:
        done = subprocess.run([node_binary(), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'godotInflate.js')],
                              input=json.dumps(request).encode(), capture_output=True, timeout=120,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except (OSError, subprocess.SubprocessError):
        return {}
    if done.returncode:
        return {}
    found, at = {}, 0
    for entry, _ in items:
        size = struct.unpack_from('<I', done.stdout, at)[0]
        at += 4
        if size:
            try:
                found[entry['path']] = from_compressed(done.stdout[at:at + size])
            except ValueError:
                pass
            at += size
    return found


def read_resources_of(pck_path, fp, pack, entries):
    """Yields (entry, plain file) of the binary scenes, resources and translations; None when a scene is unreadable."""
    plain, packed = [], []
    for entry in entries:
        if entry['flags'] or not 32 <= entry['size'] <= RESOURCE_LIMIT:
            continue
        scene = entry['path'].lower().endswith('.scn')
        fp.seek(pack['fileBase'] + entry['offset'])
        head = fp.read(64)
        if head[:4] == b'RSCC':
            packed.append((entry, ['PackedScene'] if scene else list(RESOURCE_KINDS)))
        elif head[:4] == b'RSRC':
            kind = head[28:28 + max(0, struct.unpack_from('<I', head, 24)[0] - 1)].decode('utf-8', errors='replace')
            if kind == 'PackedScene' if scene else kind in RESOURCE_KINDS:
                plain.append(entry)
    for entry in plain:
        fp.seek(pack['fileBase'] + entry['offset'])
        yield entry, fp.read(entry['size'])
    found = inflate(pck_path, pack, packed)
    for entry, _ in packed:
        # Another .res left out may just be of a class without text.
        if entry['path'] in found or not entry['path'].lower().endswith('.res'):
            yield entry, found.get(entry['path'])


def read_for_edit(pck_path, source, pack, entry):
    raw = read_scene(source, pack, entry)
    if not raw or not checksum_ok(entry, raw):
        raise ValueError('PCK resource checksum mismatch')
    if raw[:4] == b'RSCC':
        # Written back uncompressed: every version of Godot reads both.
        raw = inflate(pck_path, pack, [(entry, None)]).get(entry['path'])
        if raw is None:
            raise ValueError('Compressed Godot resource could not be read')
    return raw


locale_json_path = re.compile(r'(?:^|/)(?:i18n|l10n|locales|localization)/([a-z]{2,3}(?:[-_][a-z0-9]{2,8})*)\.json$', re.I)


def select_locale(available, requested):
    requested = requested.casefold().replace('_', '-')
    if requested in ('', 'auto'):
        for preferred in ('en', 'ja'):
            if preferred in available:
                return preferred
        return next(iter(available)) if len(available) == 1 else None
    if requested in available:
        return requested
    base = requested.split('-', 1)[0]
    if requested != base:
        return base if base in available else None
    variants = [locale for locale in available if locale.startswith(base + '-')]
    return variants[0] if len(variants) == 1 else None


def read_locale_json(source, pack, entry):
    if entry['flags'] or entry['size'] > 16 * 1024 * 1024:
        return None
    source.seek(pack['fileBase'] + entry['offset'])
    raw = source.read(entry['size'])
    if not checksum_ok(entry, raw):
        raise ValueError('PCK JSON localization checksum mismatch')
    try:
        data = json.loads(raw)
    except (UnicodeError, json.JSONDecodeError):
        return None
    if isinstance(data, dict) and all(isinstance(value, str) for value in data.values()):
        return data
    return None


def read_dialogue_json(source, pack, entry):
    if entry['flags'] or entry['size'] > 16 * 1024 * 1024:
        return None, None
    source.seek(pack['fileBase'] + entry['offset'])
    raw = source.read(entry['size'])
    try:
        return raw, json.loads(raw.decode('utf-8-sig'))
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        return raw, None


def extract_texts(pck_path, out_json_path, source_language='auto'):
    pck = parse_pck(pck_path)
    if "error" in pck:
        with open(out_json_path, "w", encoding="utf-8") as f:
            json.dump({"success": False, "error": pck["error"], "code": pck.get("code"), "texts": []}, f)
        return

    file_base = pck["fileBase"]
    translatable_texts = []
    uncertain = []
    # Strings of nodes and of the game's resources that may be on screen; tables of
    # translation keys; compiled localization by language; files that could not be read.
    candidates, keys, localized, unread, read_count = set(), [], [], 0, 0

    def add_scene(path, visible):
        for index, value in visible.items():
            translatable_texts.append({
                'id': f'godot_scene_{os.path.basename(pck_path)}_{path}_{index}',
                'file': os.path.basename(pck_path), 'subPath': path,
                'rowIndex': index, 'original': value, 'clean': value,
                'engine': 'godot', 'format': 'godot_pck_scene'
            })

    compiled = [entry['path'].lower() for entry in pck['files'] if entry['path'].lower().endswith(('.translation', '.xl'))]

    def compiled_table(path):
        stem = re.sub(r'(?:^|.*/)([^/]+)\.[^.]+$', r'\1', path.lower())
        return any(os.path.basename(name).startswith(stem + '.') for name in compiled)

    has_dialogic = any('/addons/dialogic/' in entry['path'].lower()
                       or entry['path'].lower().startswith('addons/dialogic/')
                       for entry in pck['files'])
    
    with open(pck_path, "rb") as fp:
        addon_scenes = set()
        for entry in pck['files']:
            name = entry['path'].lower().removeprefix('res://')
            if name.startswith('addons/') and name.endswith(('.tscn.remap', '.tres.remap')) and entry['size'] <= 4096:
                remap = re.search(rb'(?m)^path="([^"\r\n]+\.s?(?:cn|res))"', read_scene(fp, pck, entry))
                if remap:
                    addon_scenes.add(remap[1].decode('utf-8', errors='replace').removeprefix('res://'))
        locale_entries = [
            (entry, match[1].lower().replace('_', '-'))
            for entry in pck['files']
            if not entry['flags'] and (match := locale_json_path.search(entry['path']))
        ]
        requested = select_locale({locale for _, locale in locale_entries}, source_language)
        for entry, locale in locale_entries:
            if locale != requested:
                continue
            data = read_locale_json(fp, pck, entry)
            for index, (key, value) in enumerate((data or {}).items()):
                if value.strip():
                    translatable_texts.append({
                        'id': f"godot_locale_json_{entry['path']}_{index}",
                        'file': os.path.basename(pck_path), 'subPath': entry['path'],
                        'rowIndex': index, 'localeKey': key, 'original': value, 'clean': value,
                        'sourceLanguage': locale, 'engine': 'godot', 'format': 'godot_pck_locale_json'
                    })
        documents = []
        for entry in pck['files']:
            if dialogue_json.candidate_path(entry['path']) and not locale_json_path.search(entry['path']):
                _, data = read_dialogue_json(fp, pck, entry)
                if data is not None:
                    documents.append((entry['path'], data))
        rows, uncertain = dialogue_json.classify(documents)
        for path, index, pointer, value in rows:
            translatable_texts.append({
                'id': f'godot_dialogue_json_{path}#{pointer}',
                'file': os.path.basename(pck_path), 'subPath': path,
                'rowIndex': index, 'localeKey': pointer, 'original': value, 'clean': value,
                'engine': 'godot', 'format': 'godot_pck_dialogue_json'
            })
        for f in pck["files"]:
            p = f["path"]
            if f['flags']:
                continue
            if p.lower().endswith('.tscn') or p.lower().endswith('.tres'):
                name = p.removeprefix('res://')
                if name.startswith('addons/') or f['size'] > RESOURCE_LIMIT:
                    continue
                try:
                    visible, extra = text_scene_strings(read_scene(fp, pck, f))
                except (ValueError, IndexError):
                    unread += 1
                    continue
                candidates.update(extra)
                add_scene(p, {index: value for index, (value, _, _) in visible.items()})
                continue
            if p.lower().endswith('.po') and f['size'] <= RESOURCE_LIMIT:
                try:
                    localized.append((p, 'po', *translation.read_po(read_scene(fp, pck, f), p)))
                except UnicodeDecodeError:
                    unread += 1
                continue
            if has_dialogic and p.lower().endswith('.dtl'):
                timeline = read_dialogic_timeline(fp, pck, f)
                if timeline is not None:
                    for index, line in enumerate(timeline[1]):
                        span = dialogic_text_span(line)
                        if span:
                            value = line[slice(*span)]
                            translatable_texts.append({
                                'id': f'godot_dialogic_{os.path.basename(pck_path)}_{p}_{index}',
                                'file': os.path.basename(pck_path), 'subPath': p,
                                'rowIndex': index, 'original': value, 'clean': value,
                                'linePrefix': line[:span[0]].strip(),
                                'engine': 'godot', 'format': 'godot_pck_dialogic'
                            })
                continue
            if p.lower().endswith(('.tsv', '.csv')):
                if compiled_table(p):
                    continue  # The game reads the .translation files made from it.
                try:
                    table = read_localization_table(fp, pck, f)
                except (UnicodeDecodeError, csv.Error):
                    continue
                if table is not None:
                    _, rows, columns, _ = table
                    column = select_column(columns, source_language)
                    if column is None:
                        continue
                    if rows[0][0].lstrip('\ufeff').strip().casefold() in ('key', 'keys'):
                        keys.append([cells[0] for cells in rows[1:] if cells and cells[0] != cells[min(column, len(cells) - 1)]])
                    kind = 'tsv' if p.lower().endswith('.tsv') else 'csv_table'
                    for row_index, cells in enumerate(rows[1:], 1):
                        if column >= len(cells) or not cells[column].strip():
                            continue
                        value = cells[column]
                        translatable_texts.append({
                            'id': f'godot_{kind}_{p}_{row_index}',
                            'file': os.path.basename(pck_path), 'subPath': p,
                            'rowIndex': row_index, 'sourceCol': column,
                            'original': value, 'clean': value,
                            'sourceLanguage': columns[column], 'engine': 'godot',
                            'format': f'godot_pck_{kind}'
                        })
                    continue

        resources = [entry for entry in pck['files'] if entry['path'].lower().endswith(('.scn', '.res', '.translation', '.xl'))
                     and not entry['path'].removeprefix('res://').startswith('addons/')
                     and entry['path'].removeprefix('res://') not in addon_scenes]
        for entry, raw in read_resources_of(pck_path, fp, pck, resources):
            if raw is None:
                unread += 1
                continue
            read_count += 1
            try:
                if not entry['path'].lower().endswith('.scn'):
                    table = translation.read_translation(raw)
                    if table:
                        localized.append((entry['path'], 'translation', *table))
                        continue
                visible, extra = scene_strings(raw)
            except (ValueError, TypeError, IndexError, KeyError, struct.error):
                unread += 1
                continue
            candidates.update(str(text) for text in extra)
            add_scene(entry['path'], {index: str(text) for index, text in visible.items()})

    locales = {locale for _, _, locale, _, _ in localized}
    chosen = select_locale(locales, source_language)
    if chosen is None and locales and source_language.casefold() in ('', 'auto'):
        chosen = sorted(locales)[0]
    for path, kind, locale, rows, table_keys in localized:
        if locale != chosen:
            continue
        keys.append(table_keys)
        for index, value in rows.items():
            translatable_texts.append({
                'id': f'godot_{kind}_{path}_{index}', 'file': os.path.basename(pck_path), 'subPath': path,
                'rowIndex': index, 'original': value, 'clean': value, 'sourceLanguage': locale,
                'engine': 'godot', 'format': f'godot_pck_{kind}'
            })

    with open(out_json_path, "w", encoding="utf-8") as out_fp:
        json.dump({
            "success": True,
            "engine": "godot",
            "pckVersion": pck["pckVersion"],
            "godotVersion": pck["godotVersion"],
            "count": len(translatable_texts),
            "texts": translatable_texts,
            # For the runtime layer (godotScriptStrings.js).
            "uncertain": uncertain,
            "candidates": sorted(candidates),
            "keys": keys,
            "resourcesRead": read_count,
            "resourcesUnread": unread,
            "scripts": [{'path': f['path'], 'offset': pck['fileBase'] + f['offset'], 'size': f['size']}
                        for f in pck['files'] if not f['flags'] and 0 < f['size'] <= 4 * 1024 * 1024
                        and f['path'].lower().endswith(('.gdc', '.gd'))
                        and not f['path'].lower().removeprefix('res://').startswith('addons/')]
        }, out_fp, indent=2, ensure_ascii=False)

def apply_translations(pck_path, trans_json_path, out_meta_path):
    pck = parse_pck(pck_path)
    if "error" in pck:
        with open(out_meta_path, "w", encoding="utf-8") as f:
            json.dump({"error": pck["error"], "success": False}, f)
        return

    with open(trans_json_path, encoding='utf-8') as source:
        payload = json.load(source)
    if isinstance(payload, dict) and payload.get('format') in ('godot_pck_tsv', 'godot_pck_localization_table'):
        count = apply_localization_tables(pck_path, pck, payload['edits'])
        with open(out_meta_path, 'w', encoding='utf-8') as output:
            json.dump({'success': True, 'appliedCount': count}, output)
        return
    with open(out_meta_path, 'w', encoding='utf-8') as output:
        json.dump({'success': False, 'code': 'PCK_REPACK_REQUIRED',
                   'error': 'PCK application requires a verified repacker; the legacy reserved-header index relocation is not supported.',
                   'appliedCount': 0}, output)
    return


def edit_dialogic_timeline(source, pack, entry, edits):
    timeline = read_dialogic_timeline(source, pack, entry)
    if timeline is None or not checksum_ok(entry, timeline[0]):
        raise ValueError('PCK Dialogic timeline checksum mismatch')
    _, lines = timeline
    markup = re.compile(r'\[[^\]]*\]|\{[^}]*\}|\\.')
    for edit in edits:
        index = edit['rowIndex']
        if not 0 <= index < len(lines):
            raise ValueError('PCK Dialogic line position changed')
        line = lines[index]
        span = dialogic_text_span(line)
        if not span or line[slice(*span)] != edit['original']:
            raise ValueError('PCK Dialogic source changed')
        start, end = span
        value = edit['translated']
        updated = line[:start] + value + line[end:]
        if (value.splitlines() != [value] or '\0' in value or
                dialogic_text_span(updated) != (start, start + len(value)) or
                markup.findall(value) != markup.findall(edit['original'])):
            raise ValueError('Translation would change Dialogic syntax')
        lines[index] = updated
    return ''.join(lines).encode('utf-8')


def apply_localization_tables(pck_path, pack, edits):
    if not edits:
        return 0
    source_stat = os.stat(pck_path)
    entries = {entry['path']: entry for entry in pack['files']}
    grouped = {}
    for edit in edits:
        grouped.setdefault(edit['subPath'], []).append(edit)
    changed = []
    with open(pck_path, 'rb') as source:
        for name, table_edits in grouped.items():
            if name in entries and locale_json_path.search(name):
                entry = entries[name]
                data = read_locale_json(source, pack, entry)
                if data is None:
                    raise ValueError('Unsupported PCK JSON localization dictionary')
                for edit in table_edits:
                    key, value = edit['localeKey'], edit['translated']
                    if key not in data or data[key] != edit['original']:
                        raise ValueError('PCK JSON localization source changed')
                    if not value.strip() or '\0' in value:
                        raise ValueError('Invalid PCK JSON localization value')
                    data[key] = value
                changed.append((entry, json.dumps(data, ensure_ascii=False, indent=2).encode('utf-8')))
                continue
            if name in entries and name.lower().endswith('.json'):
                entry = entries[name]
                raw, data = read_dialogue_json(source, pack, entry)
                if data is None or not checksum_ok(entry, raw):
                    raise ValueError('PCK JSON dialogue checksum mismatch')
                changed.append((entry, dialogue_json.encode(dialogue_json.edit(data, table_edits), raw)))
                continue
            editor = next((edit for ending, edit in (
                ('.tscn', apply_text_scene), ('.scn', apply_scene_strings), ('.po', translation.apply_po),
                ('.translation', translation.apply_translation), ('.xl', translation.apply_translation), ('.res', translation.apply_translation)
            ) if name.lower().endswith(ending)), None)
            if name in entries and editor:
                entry = entries[name]
                changed.append((entry, editor(read_for_edit(pck_path, source, pack, entry), table_edits)))
                continue
            if name in entries and name.lower().endswith('.dtl'):
                entry = entries[name]
                changed.append((entry, edit_dialogic_timeline(source, pack, entry, table_edits)))
                continue
            if name not in entries or not name.lower().endswith(('.tsv', '.csv')):
                raise ValueError('Unknown PCK dialogue table')
            entry = entries[name]
            table = read_localization_table(source, pack, entry)
            if table is None:
                raise ValueError('Unsupported PCK dialogue table')
            raw, rows, columns, encode = table
            if not checksum_ok(entry, raw):
                raise ValueError('PCK dialogue table checksum mismatch')
            for edit in table_edits:
                row, column = edit['rowIndex'], edit['sourceCol']
                if not 1 <= row < len(rows) or column not in columns:
                    raise ValueError('PCK dialogue position changed')
                cells = rows[row]
                if column >= len(cells) or cells[column] != edit['original']:
                    raise ValueError('PCK dialogue source changed')
                value = edit['translated']
                if not value.strip() or '\0' in value or (
                        name.lower().endswith('.tsv') and any(c in value for c in '\r\n\t')):
                    raise ValueError('Translation would change the localization table structure')
                cells[column] = value
            changed.append((entry, encode(rows)))
    fd, temporary = tempfile.mkstemp(prefix='.opent-pck-', suffix='.tmp', dir=os.path.dirname(pck_path))
    os.close(fd)
    try:
        shutil.copyfile(pck_path, temporary)
        with open(temporary, 'r+b') as staged:
            for entry, output in changed:
                staged.seek(0, os.SEEK_END)
                offset = staged.tell() - pack['fileBase']
                staged.write(output)
                staged.seek(entry['directoryEntryPosition'])
                staged.write(struct.pack('<QQ16s', offset, len(output), hashlib.md5(output).digest()))
            if pack['embedded']:
                staged.seek(0, os.SEEK_END)
                staged.write(struct.pack('<Q4s', staged.tell() - pack['packStart'], b'GDPC'))
        verified = parse_pck(temporary)
        if 'error' in verified or verified['fileCount'] != pack['fileCount']:
            raise ValueError('Repacked PCK could not be read')
        updated = {entry['path']: entry for entry in verified['files']}
        with open(temporary, 'rb') as staged:
            for entry, output in changed:
                new = updated[entry['path']]
                staged.seek(verified['fileBase'] + new['offset'])
                if staged.read(new['size']) != output:
                    raise ValueError('Repacked PCK dialogue verification failed')
        current = os.stat(pck_path)
        if (current.st_size, current.st_mtime_ns) != (source_stat.st_size, source_stat.st_mtime_ns):
            raise ValueError('PCK source changed during application')
        os.replace(temporary, pck_path)
        return len(edits)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def rollback_pck(meta_path):
    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)

    pck_path = meta["pckPath"]
    orig_size = meta["origFileSize"]
    orig_table_offset = meta["origFileTableOffset"]

    with open(pck_path, "r+b") as fp:
        # Restore header offset at 32 (0x20)
        fp.seek(32)
        fp.write(struct.pack("<Q", orig_table_offset))
        # Truncate file back to exact original size
        fp.truncate(orig_size)

    return {"success": True, "restoredSize": orig_size}

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage:")
        print("  python godot_bridge.py inspect <pck_path>")
        print("  python godot_bridge.py extract <pck_path> <out_json>")
        print("  python godot_bridge.py apply <pck_path> <trans_json> <out_meta>")
        print("  python godot_bridge.py rollback <meta_json>")
        sys.exit(1)

    cmd = sys.argv[1]
    if cmd == "inspect":
        info = parse_pck(sys.argv[2])
        print(json.dumps({
            "pckVersion": info.get("pckVersion"),
            "godotVersion": info.get("godotVersion"),
            "fileCount": info.get("fileCount")
        }, indent=2))
    elif cmd == "extract":
        extract_texts(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else 'auto')
    elif cmd == "apply":
        apply_translations(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "rollback":
        res = rollback_pck(sys.argv[2])
        print(json.dumps(res, indent=2))
