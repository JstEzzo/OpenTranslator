"""Display text in a game's own JSON dialogue files (not locale tables).

Audit 2026-12-19: a Godot 4 game kept its story in dialogue/*.json, read by its
own scripts. Nothing of it was extracted. Fields are chosen by name; a value
that is also used as an identifier elsewhere stays as it is in the file.
"""
import json
import re

DISPLAY = re.compile(
    r'^(?:text|dialogue|dialog|message|subtitle|caption|subject|body|reply|desc|description|objective|hint|tooltip|'
    r'title|full_name|thoughts?|choice_popup)$|_(?:text|thoughts?|objective|desc|description|popup|subtitle|caption|message)$', re.I)
# `name` is a label only next to other display text; alone it is often a key.
NAME_COMPANIONS = {'text', 'desc', 'description', 'title', 'full_name', 'speaker'}
IDENTIFIER = re.compile(r'^[a-z0-9]+(?:[_./:-][a-z0-9]+)+$|^(?:res|user|uid)://')
PROSE = re.compile(r'^[^\W\d_a-z][^<>=;{}]*$')
SKIPPED_FOLDERS = ('addons/', '.godot/', '.import/')


def candidate_path(path):
    name = path.removeprefix('res://').lower()
    return name.endswith('.json') and not name.startswith(SKIPPED_FOLDERS)


def has_letters(value):
    return any(char.isalpha() for char in value)


def walk(node, pointer=(), owner=None):
    """Yields (pointer, field, value, owner object) for every string."""
    if isinstance(node, dict):
        for key, value in node.items():
            # "_note", "_about", "_doc": comments of the developers.
            if key.startswith('_'):
                continue
            yield from walk(value, pointer + (key,), node)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from walk(value, pointer + (str(index),), owner)
    elif isinstance(node, str):
        field = next((part for part in reversed(pointer) if not part.isdigit()), '')
        yield pointer, field, node, owner


def object_keys(node):
    if isinstance(node, dict):
        for key, value in node.items():
            yield key
            yield from object_keys(value)
    elif isinstance(node, list):
        for value in node:
            yield from object_keys(value)


def shown(field, value, owner):
    if not has_letters(value) or IDENTIFIER.search(value):
        return False
    if DISPLAY.search(field):
        return True
    return field == 'name' and isinstance(owner, dict) and bool(NAME_COMPANIONS & owner.keys())


def encode_pointer(pointer):
    return '/' + '/'.join(part.replace('~', '~0').replace('/', '~1') for part in pointer)


def classify(documents):
    """documents: [(path, data)]. Returns (rows, uncertain).

    rows: (path, index, pointer, value) written in the file. uncertain: text
    that looks displayed but may be an identifier; only the runtime layer,
    which works on what is on screen, translates it.
    """
    rows, uncertain, keys, technical = [], set(), set(), set()
    for path, data in documents:
        found, other = [], []
        for index, (pointer, field, value, owner) in enumerate(walk(data)):
            if shown(field, value, owner):
                found.append((path, index, encode_pointer(pointer), value))
            else:
                other.append(value)
        keys.update(object_keys(data))
        technical.update(other)
        if found:
            rows.extend(found)
            uncertain.update(value for value in other
                             if len(value) > 2 and PROSE.match(value) and has_letters(value))
    used = keys | technical
    uncertain.update(value for *_, value in rows if value in used)
    return [row for row in rows if row[3] not in used], sorted(uncertain)


def edit(data, edits):
    for item in edits:
        parts = [part.replace('~1', '/').replace('~0', '~') for part in item['localeKey'].split('/')[1:]]
        node = data
        for part in parts[:-1]:
            node = node[int(part)] if isinstance(node, list) else node[part]
        last = int(parts[-1]) if isinstance(node, list) else parts[-1]
        if node[last] != item['original']:
            raise ValueError('PCK JSON dialogue source changed')
        if not item['translated'].strip() or '\0' in item['translated']:
            raise ValueError('Invalid PCK JSON dialogue value')
        node[last] = item['translated']
    return data


def encode(data, raw):
    """Same layout as the original: indented or on one line, with its BOM."""
    text = raw.decode('utf-8-sig')
    indent = re.search(r'\n([ \t]+)\S', text)
    out = json.dumps(data, ensure_ascii=False, indent=indent[1] if indent else None)
    if '\r\n' in text:
        out = out.replace('\n', '\r\n')
    return (b'\xef\xbb\xbf' if raw.startswith(b'\xef\xbb\xbf') else b'') + out.encode('utf-8')
