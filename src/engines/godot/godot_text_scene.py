"""Strings of Godot text scenes and resources (.tscn, .tres).

Godot 3 exports them as text by default; Godot 4 only when the project asks.
"""
import re

from godot_binary_scene import is_display_property

ESCAPES = {'n': '\n', 't': '\t', 'r': '\r', 'b': '\b', 'f': '\f'}
ATTRIBUTE = re.compile(r'(\w+)\s*=\s*"((?:\\.|[^"\\])*)"')
NAME = re.compile(r'[^\s=\[\];"]+[ \t]*=[ \t]*')


def unescape(text):
    def one(match):
        code = match[1]
        if code[0] in 'uU' and len(code) > 1:
            return chr(int(code[1:], 16))
        return ESCAPES.get(code, code)
    return re.sub(r'\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{6}|.)', one, text, flags=re.S)


def escape(text):
    return text.replace('\\', '\\\\').replace('"', '\\"')


def string_end(content, at):
    """Position after the closing quote of the string that opens at `at`."""
    at += 1
    while content[at] != '"':
        at += 2 if content[at] == '\\' else 1
    return at + 1


def properties(content):
    """Yields (section tag, attributes, name, [(start, end, text)], whole value is one string)."""
    at, size = 0, len(content)
    tag, attributes = '', {}
    while at < size:
        if content[at] in ' \t\r\n':
            at += 1
            continue
        if content[at] == ';':
            at = content.find('\n', at)
            if at < 0:
                return
            continue
        header = content[at] == '['
        name = None if header else NAME.match(content, at)
        if not header and not name:
            raise ValueError('Unsupported Godot text resource')
        start = at if header else name.end()
        at, depth, strings = start, 0, []
        while at < size:
            char = content[at]
            if char == '"':
                end = string_end(content, at)
                # &"name" and ^"path" (and @"path") are identifiers.
                if content[at - 1] not in '&^@':
                    strings.append((at, end, unescape(content[at + 1:end - 1])))
                at = end
                continue
            if char in '[({':
                depth += 1
            elif char in '])}':
                depth -= 1
            elif char == '\n' and depth == 0:
                break
            at += 1
            if header and depth == 0:
                break
        if header:
            text = content[start + 1:at - 1]
            tag = text.split(None, 1)[0]
            attributes = {key: unescape(value) for key, value in ATTRIBUTE.findall(text)}
        else:
            value = content[start:at].strip()
            alone = len(strings) == 1 and strings[0][1] - strings[0][0] == len(value)
            yield tag, attributes, name[0].rstrip(' \t=').strip('"'), strings, alone


def text_scene_strings(raw):
    """({index: (text, start, end)}, [other strings]) like scene_strings."""
    content = raw.decode('utf-8')
    visible, extra, scripted = {}, [], set()
    rows = list(properties(content))
    for tag, attributes, name, _, _ in rows:
        if name in ('script', 'script/script'):
            scripted.add(id(attributes))
    for index, (tag, attributes, name, strings, alone) in enumerate(rows):
        if tag == 'node' and alone and is_display_property(attributes.get('type', ''), name):
            start, end, text = strings[0]
            if any(char.isalpha() for char in text):
                visible[index] = (text, start, end)
        elif tag == 'node' or (tag in ('resource', 'sub_resource') and id(attributes) in scripted):
            if not name.startswith(('script', 'resource_', 'source_code')):
                extra.extend(text for _, _, text in strings)
    return visible, extra


def apply_text_scene(raw, edits):
    content = raw.decode('utf-8')
    visible, _ = text_scene_strings(raw)
    changes = {}
    for edit in edits:
        value, start, end = visible.get(edit['rowIndex'], ('', 0, 0))
        if not value or value != edit['original'] or start in changes:
            raise ValueError('Godot scene source changed')
        if not edit['translated'].strip() or '\0' in edit['translated']:
            raise ValueError('Invalid Godot scene translation')
        changes[start] = (end, '"' + escape(edit['translated']) + '"')
    for start, (end, value) in sorted(changes.items(), reverse=True):
        content = content[:start] + value + content[end:]
    out = content.encode('utf-8')
    verified, _ = text_scene_strings(out)
    if any(verified.get(edit['rowIndex'], ('',))[0] != edit['translated'] for edit in edits):
        raise ValueError('Godot scene verification failed')
    return out
