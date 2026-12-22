"""Compiled localization of Godot: .translation (.xl in Godot 2) and gettext .po files.

This is what a game really reads for a CSV or PO of its project: the CSV itself
is usually not even inside the pack. The compressed kind (PHashTranslation in
Godot 2 and 3, OptimizedTranslation in Godot 4) keeps the hash of each key and
its text, so a text is replaced in place and the keys stay as they are.
"""
import re
import struct

from godot_binary_scene import Text, read_header, read_resources, replace_texts

# Codebook of SMAZ, the compression Godot uses here.
# Copyright (c) 2006-2009, Salvatore Sanfilippo. BSD 3-clause license.
CODEBOOK = (
    b' ', b'the', b'e', b't', b'a', b'of', b'o', b'and', b'i', b'n', b's', b'e ', b'r', b' th', b' t', b'in', b'he',
    b'th', b'h', b'he ', b'to', b'\r\n', b'l', b's ', b'd', b' a', b'an', b'er', b'c', b' o', b'd ', b'on', b' of',
    b're', b'of ', b't ', b', ', b'is', b'u', b'at', b'   ', b'n ', b'or', b'which', b'f', b'm', b'as', b'it',
    b'that', b'\n', b'was', b'en', b'  ', b' w', b'es', b' an', b' i', b'\r', b'f ', b'g', b'p', b'nd', b' s', b'nd ',
    b'ed ', b'w', b'ed', b'http://', b'for', b'te', b'ing', b'y ', b'The', b' c', b'ti', b'r ', b'his', b'st', b' in',
    b'ar', b'nt', b',', b' to', b'y', b'ng', b' h', b'with', b'le', b'al', b'to ', b'b', b'ou', b'be', b'were', b' b',
    b'se', b'o ', b'ent', b'ha', b'ng ', b'their', b'"', b'hi', b'from', b' f', b'in ', b'de', b'ion', b'me', b'v',
    b'.', b've', b'all', b're ', b'ri', b'ro', b'is ', b'co', b'f t', b'are', b'ea', b'. ', b'her', b' m', b'er ',
    b' p', b'es ', b'by', b'they', b'di', b'ra', b'ic', b'not', b's, ', b'd t', b'at ', b'ce', b'la', b'h ', b'ne',
    b'as ', b'tio', b'on ', b'n t', b'io', b'we', b' a ', b'om', b', a', b's o', b'ur', b'li', b'll', b'ch', b'had',
    b'this', b'e t', b'g ', b'e\r\n', b' wh', b'ere', b' co', b'e o', b'a ', b'us', b' d', b'ss', b'\n\r\n',
    b'\r\n\r', b'="', b' be', b' e', b's a', b'ma', b'one', b't t', b'or ', b'but', b'el', b'so', b'l ', b'e s',
    b's,', b'no', b'ter', b' wa', b'iv', b'ho', b'e a', b' r', b'hat', b's t', b'ns', b'ch ', b'wh', b'tr', b'ut',
    b'/', b'have', b'ly ', b'ta', b' ha', b' on', b'tha', b'-', b' l', b'ati', b'en ', b'pe', b' re', b'there',
    b'ass', b'si', b' fo', b'wa', b'ec', b'our', b'who', b'its', b'z', b'fo', b'rs', b'>', b'ot', b'un', b'<', b'im',
    b'th ', b'nc', b'ate', b'><', b'ver', b'ad', b' we', b'ly', b'ee', b' n', b'id', b' cl', b'ac', b'il', b'</',
    b'rt', b' wi', b'div', b'e, ', b' it', b'whi', b' ma', b'ge', b'x', b'e c', b'men', b'.com',
)
COMPRESSED = ('PHashTranslation', 'OptimizedTranslation')


def smaz_decompress(data):
    out, at = bytearray(), 0
    while at < len(data):
        code = data[at]
        if code == 254:
            out += data[at + 1:at + 2]
            at += 2
        elif code == 255:
            size = data[at + 1] + 1
            out += data[at + 2:at + 2 + size]
            at += 2 + size
        else:
            out += CODEBOOK[code]
            at += 1
    return bytes(out)


def has_letters(text):
    return any(char.isalpha() for char in text)


def compressed_entries(properties):
    """Yields (position in bucket_table, text)."""
    table, buckets, strings = (properties.get(name) for name in ('hash_table', 'bucket_table', 'strings'))
    if not isinstance(table, tuple) or not isinstance(buckets, tuple) or not isinstance(strings, bytes):
        raise ValueError('Unsupported Godot translation table')
    for start in table:
        if start == -1:
            continue
        for item in range(buckets[start]):
            at = start + 2 + item * 4
            offset, packed, size = (value & 0xffffffff for value in buckets[at + 1:at + 4])
            raw = strings[offset:offset + packed]
            if len(raw) != packed:
                raise ValueError('Invalid Godot translation offset')
            text = raw if packed == size else smaz_decompress(raw)
            yield at, text.split(b'\0', 1)[0].decode('utf-8')


def plain_entries(properties):
    """Yields (index, text) of an uncompressed Translation; the keys are left out."""
    messages = properties.get('messages') or []
    if messages and isinstance(messages[0], Text):  # Godot 2 and 3: key, text, key, text.
        yield from ((index, text) for index, text in enumerate(messages) if index % 2)
        return
    index = 0
    for _, value in messages:
        for text in (value if isinstance(value, list) else [value]):
            if isinstance(text, Text):
                yield index, text
            index += 1


def plain_keys(properties):
    messages = properties.get('messages') or []
    if messages and isinstance(messages[0], Text):
        return [str(text) for text in messages[::2]]
    return [str(key if isinstance(key, Text) else key[-1]) for key, _ in messages
            if isinstance(key, Text) or (isinstance(key, list) and key and isinstance(key[-1], Text))]


def read_translation(raw):
    """(locale, {index: text}, keys) or None. keys: list, or the hash tables."""
    resources = read_resources(raw)
    if not resources:
        return None
    kind, properties = resources[-1]
    locale = str(properties.get('locale') or 'en').lower().replace('_', '-')
    if kind in COMPRESSED:
        rows = dict(compressed_entries(properties))
        keys = {'hash': [v & 0xffffffff for v in properties['hash_table']],
                'buckets': [v & 0xffffffff for v in properties['bucket_table']]}
    elif kind == 'Translation':
        rows, keys = dict(plain_entries(properties)), plain_keys(properties)
    else:
        return None
    return locale, {index: text for index, text in rows.items() if has_letters(text)}, keys


def array_position(raw, name):
    """Where the array of property `name` of the main resource starts (its type) and ends."""
    reader, _, names, positions, _ = read_header(raw)
    reader.pos = struct.unpack_from('<Q', raw, positions[-1])[0]
    reader.string()
    for _ in range(reader.count()):
        found, start = reader.name(names), reader.pos
        reader.variant()
        if found == name:
            return start, reader.pos
    raise ValueError('Unsupported Godot translation table')


def apply_translation(raw, edits):
    read = read_translation(raw)
    if read is None:
        raise ValueError('Unsupported Godot translation table')
    _, rows, _ = read
    for edit in edits:
        if rows.get(edit['rowIndex']) != edit['original']:
            raise ValueError('Godot translation table source changed')
        if not edit['translated'].strip() or '\0' in edit['translated']:
            raise ValueError('Invalid Godot translation table value')
    kind, properties = read_resources(raw)[-1]
    if kind in COMPRESSED:
        buckets, strings = list(properties['bucket_table']), bytearray(properties['strings'])
        for edit in edits:
            # Stored as it is (both sizes equal means not compressed), with the final zero Godot writes.
            value = edit['translated'].encode('utf-8') + b'\0'
            buckets[edit['rowIndex'] + 1:edit['rowIndex'] + 4] = [len(strings), len(value), len(value)]
            strings += value
        arrays = {
            'bucket_table': struct.pack(f'<II{len(buckets)}i', 32, len(buckets), *buckets),
            'strings': struct.pack('<II', 31, len(strings)) + bytes(strings) + bytes(-len(strings) % 4),
        }
        for name, data in arrays.items():
            start, end = array_position(raw, name)
            raw = raw[:start] + data + raw[end:]
    else:
        texts = dict(plain_entries(properties))
        raw = replace_texts(raw, {texts[edit['rowIndex']].start: (texts[edit['rowIndex']].end, edit['translated']) for edit in edits})
    _, after, _ = read_translation(raw)
    if any(after.get(edit['rowIndex']) != edit['translated'] for edit in edits):
        raise ValueError('Godot translation table verification failed')
    return raw


PO_STRING = re.compile(r'"((?:\\.|[^"\\])*)"')
PO_ESCAPES = {'n': '\n', 't': '\t', 'r': '\r'}


def po_text(lines):
    joined = ''.join(''.join(PO_STRING.findall(line)) for line in lines)
    return re.sub(r'\\(.)', lambda match: PO_ESCAPES.get(match[1], match[1]), joined)


def po_entries(content):
    """Yields (first line of msgstr, line after it, msgid, msgstr)."""
    lines = content.splitlines(keepends=True)
    fields, field, start = {}, None, 0
    for index, line in enumerate(lines + ['\n']):
        word = re.match(r'(msgctxt|msgid_plural|msgid|msgstr(?:\[\d+\])?)\s+"', line)
        if line.startswith('"') and field:
            fields[field].append(line)
            continue
        if field and field.startswith('msgstr') and not line.startswith('"'):
            yield start, index, po_text(fields.get('msgid', [])), po_text(fields[field])
        if word:
            field = word[1]
            if field in ('msgctxt', 'msgid') and 'msgstr' in ''.join(fields):
                fields = {}
            fields[field] = [line]
            start = index
        else:
            field = None


def read_po(raw, path):
    """(locale, {line: text}, keys) like read_translation."""
    content = raw.decode('utf-8-sig')
    rows, keys, locale = {}, [], ''
    for start, _, msgid, msgstr in po_entries(content):
        if not msgid:
            language = re.search(r'(?mi)^Language:\s*([\w-]+)', msgstr)
            locale = language[1] if language else ''
        else:
            keys.append(msgid)
            if has_letters(msgstr):
                rows[start] = msgstr
    if not locale:
        name = re.search(r'(?:^|[./_-])([a-z]{2,3}(?:[-_][A-Za-z]{2,4})?)\.po$', path)
        locale = name[1] if name else 'en'
    return locale.lower().replace('_', '-'), rows, keys


def apply_po(raw, edits):
    bom = raw.startswith(b'\xef\xbb\xbf')
    content = raw.decode('utf-8-sig')
    lines = content.splitlines(keepends=True)
    entries = {start: (end, msgstr) for start, end, _, msgstr in po_entries(content)}
    for edit in sorted(edits, key=lambda item: -item['rowIndex']):
        start = edit['rowIndex']
        end, value = entries.get(start, (0, None))
        if value != edit['original']:
            raise ValueError('PO source changed')
        if not edit['translated'].strip() or '\0' in edit['translated']:
            raise ValueError('Invalid PO value')
        text = edit['translated'].replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n').replace('\t', '\\t').replace('\r', '\\r')
        newline = '\r\n' if lines[start].endswith('\r\n') else '\n'
        lines[start:end] = [lines[start].split('"', 1)[0] + '"' + text + '"' + newline]
    return (b'\xef\xbb\xbf' if bom else b'') + ''.join(lines).encode('utf-8')
