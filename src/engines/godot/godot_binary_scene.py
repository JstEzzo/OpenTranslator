"""Read and edit strings of Godot binary resources (.scn, .res, .translation).

Covers the formats of Godot 2 (1), Godot 3 (3) and Godot 4 (4 to 6); their
headers have the same size and the variant ids never changed meaning. Checked
against core/io/resource_format_binary.cpp of 2.1.6, 3.6.3 and 4.7.2.
"""

import struct

CONTROLS = {'Label', 'RichTextLabel', 'Button', 'CheckBox', 'CheckButton', 'LinkButton', 'ToolButton',
            'OptionButton', 'MenuButton', 'LineEdit', 'TextEdit'}
WINDOWS = {'Window', 'WindowDialog', 'AcceptDialog', 'ConfirmationDialog', 'FileDialog', 'Popup', 'PopupDialog'}
TOOLTIPS = {'tooltip_text', 'hint_tooltip', 'hint/tooltip'}


def is_display_property(kind, name):
    """Whether the property `name` of a node of class `kind` is shown as text."""
    return ((kind in CONTROLS and name in ('text', 'placeholder_text', 'placeholder/text', 'bbcode_text', 'bbcode/bbcode'))
            or (kind in WINDOWS and name in ('dialog_text', 'dialog/text', 'window_title', 'window/title', 'title'))
            or (bool(kind) and name in TOOLTIPS))


class Text(str):
    """A string and where its length-prefixed bytes are in the file."""
    start = end = 0
    is_name = False


class SceneReader:
    def __init__(self, data):
        self.data = data
        self.pos = 0
        self.real_size = 4
        self.version = 6

    def take(self, size):
        end = self.pos + size
        if size < 0 or end > len(self.data):
            raise ValueError('Truncated Godot scene')
        value = self.data[self.pos:end]
        self.pos = end
        return value

    def integer(self):
        return struct.unpack('<I', self.take(4))[0]

    def count(self):
        size = self.integer() & 0x7fffffff
        if size > (len(self.data) - self.pos) // 4:
            raise ValueError('Invalid Godot scene collection size')
        return size

    def string(self, size=None):
        raw = self.take(self.integer() if size is None else size)
        if raw and (raw[-1:] != b'\0' or b'\0' in raw[:-1]):
            raise ValueError('Invalid Godot scene string')
        return raw[:-1].decode('utf-8')

    def text(self, is_name=False):
        start = self.pos
        value = Text(self.string())
        value.start, value.end, value.is_name = start, self.pos, is_name
        return value

    def name(self, names):
        index = self.integer()
        return self.string(index & 0x7fffffff) if index & 0x80000000 else names[index]

    def skip_names(self, count):
        for _ in range(count):
            index = self.integer()
            if index & 0x80000000:
                self.take(index & 0x7fffffff)

    def variant(self, depth=0):
        if depth > 32:
            raise ValueError('Godot scene variant nesting too deep')
        kind = self.integer()
        if kind == 5 or kind == 44:
            return self.text(kind == 44)
        if kind == 3:
            return self.integer()
        if kind == 26:
            return [(self.variant(depth + 1), self.variant(depth + 1)) for _ in range(self.count())]
        if kind == 30:
            return [self.variant(depth + 1) for _ in range(self.count())]
        if kind == 34:
            return [self.text() for _ in range(self.count())]
        if kind == 32:
            size = self.count()
            return struct.unpack(f'<{size}i', self.take(4 * size))
        if kind == 31:
            size = self.integer()
            return self.take((size + 3) & ~3)[:size]
        if kind == 22:
            names, subnames = struct.unpack('<HH', self.take(4))
            # Until format 3 the property of a path was stored apart.
            self.skip_names(names + (subnames & 0x7fff) + (self.version < 3))
            return None
        if kind == 24:
            object_kind = self.integer()
            if object_kind in (2, 3):
                self.take(4)
            elif object_kind == 1:
                self.string()
                self.string()
            elif object_kind != 0:
                raise ValueError('Unsupported Godot object reference')
            return None
        if kind == 21:  # Image: a variant only until Godot 2.
            encoding = self.integer()
            if encoding:
                if encoding == 1:
                    self.take(16)
                self.take((self.integer() + 3) & ~3)
            return None
        real_components = {4: 1, 10: 2, 11: 4, 12: 3, 13: 4, 14: 4, 15: 6,
                           16: 9, 17: 12, 18: 6, 50: 4, 52: 16}
        fixed_sizes = {1: 0, 2: 4, 20: 16, 23: 4, 25: 0, 40: 8, 41: 8, 42: 0, 43: 0,
                       45: 8, 46: 16, 47: 12, 51: 16}
        array_widths = {33: 4, 35: self.real_size * 3, 36: 16, 37: self.real_size * 2,
                        48: 8, 49: 8, 53: self.real_size * 4}
        if kind in real_components:
            self.take(real_components[kind] * self.real_size)
        elif kind in fixed_sizes:
            self.take(fixed_sizes[kind])
        elif kind in array_widths:
            self.take(self.count() * array_widths[kind])
        else:
            raise ValueError('Unsupported Godot scene variant')
        return None


def read_header(raw):
    """(reader placed after the header, type, names, positions of the offsets) or None."""
    reader = SceneReader(raw)
    if reader.take(4) != b'RSRC' or reader.integer() != 0:
        return None
    reader.integer()
    major, _, version = (reader.integer() for _ in range(3))
    if not 1 <= major <= 4 or version > 6 or (version > 3) != (major == 4):
        return None
    reader.version = version
    kind = reader.string()
    import_data = reader.take(8)
    flags = reader.integer() if version > 3 else 0
    reader.take(8 if version > 3 else 12)
    reader.real_size = 8 if flags & 4 else 4
    if flags & 8:
        reader.string()
    reader.take(44)
    names = [reader.string() for _ in range(reader.count())]
    for _ in range(reader.count()):
        reader.string()
        reader.string()
        if flags & 2:
            reader.take(8)
    offsets = []
    for _ in range(reader.count()):
        reader.string()
        offsets.append(reader.pos)
        reader.take(8)
    return reader, kind, names, offsets, import_data


def from_compressed(data):
    """The file of a decompressed RSCC resource.

    Godot writes the offsets of a compressed resource without the 4 bytes of
    its magic; in the plain file (RSRC), which every version also reads, they
    are 4 bytes ahead.
    """
    raw = bytearray(b'RSRC' + data)
    header = read_header(bytes(raw))
    if header is None:
        raise ValueError('Unsupported compressed Godot resource')
    _, _, _, offsets, import_data = header
    for at in offsets:
        struct.pack_into('<Q', raw, at, struct.unpack_from('<Q', raw, at)[0] + 4)
    if import_data != bytes(8):
        at = bytes(raw).index(import_data, 24)
        struct.pack_into('<Q', raw, at, struct.unpack('<Q', import_data)[0] + 4)
    return bytes(raw)


def read_resources(raw):
    """[(type, {property: value})] of a resource file, the main one last; [] when not readable."""
    header = read_header(raw)
    if header is None or header[4] != bytes(8):
        return []  # Resources with a trailing import metadata offset are unsupported.
    reader, kind, names, positions, _ = header
    offsets = [struct.unpack_from('<Q', raw, at)[0] for at in positions]
    if not offsets or offsets != sorted(set(offsets)) or offsets[0] < reader.pos:
        return []
    found = []
    for index, offset in enumerate(offsets):
        reader.pos = offset
        last = index == len(offsets) - 1
        try:
            found.append((reader.string(), {reader.name(names): reader.variant() for _ in range(reader.count())}))
        except ValueError:
            if last:
                raise
    if reader.take(4) != b'RSRC' or reader.pos != len(raw) or found[-1][0] != kind:
        return []
    return found


def texts_in(value):
    """Every string inside a variant; names (StringName) are identifiers."""
    if isinstance(value, Text):
        if not value.is_name:
            yield value
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from texts_in(item)


def custom_resource_texts(resources):
    """Strings a game's own resources (the ones with a script) hold."""
    for kind, properties in resources:
        if properties.keys() & {'script', 'script/script'} and kind != 'PackedScene':
            for name, value in properties.items():
                if not name.startswith(('resource_', 'resource/', 'script', 'source_code')):
                    yield from texts_in(value)


def scene_strings(raw):
    """({variant index: text on screen}, [other strings of the nodes])."""
    resources = read_resources(raw)
    extra = list(custom_resource_texts(resources))
    if not resources or resources[-1][0] != 'PackedScene':
        return {}, extra
    bundled = dict(resources[-1][1].get('_bundled') or [])
    names, variants, nodes = (bundled.get(key) for key in ('names', 'variants', 'nodes'))
    count = bundled.get('node_count')
    if not isinstance(names, list) or not isinstance(variants, list) or not isinstance(nodes, tuple):
        return {}, extra
    if not isinstance(count, int) or count > len(nodes) // 7:
        return {}, extra
    pos = 0
    visible, other = set(), set()
    for _ in range(count):
        kind = nodes[pos + 2]
        kind = names[kind] if 0 <= kind < len(names) else ''
        property_count = nodes[pos + 5]
        pos += 6
        if not 0 <= property_count <= (len(nodes) - pos - 1) // 2:
            return {}, extra
        for _ in range(property_count):
            name, value = nodes[pos:pos + 2]
            pos += 2
            if not 0 <= value < len(variants):
                return {}, extra
            if 0 <= name < len(names) and is_display_property(kind, names[name]):
                visible.add(value)
            else:
                other.add(value)
        groups = nodes[pos]
        pos += 1
        if not 0 <= groups <= len(nodes) - pos:
            return {}, extra
        pos += groups
    if pos != len(nodes):
        return {}, extra
    connections = bundled.get('conns', ())
    pos = 0
    for _ in range(bundled.get('conn_count', 0)):
        binds = connections[pos + 5]
        pos += 6
        if not 0 <= binds <= len(connections) - pos:
            return {}, extra
        other.update(connections[pos:pos + binds])
        pos += binds + (1 if bundled.get('version', 1) >= 3 else 0)
    if pos != len(connections):
        return {}, extra
    shown = {i: variants[i] for i in sorted(visible - other)
             if isinstance(variants[i], Text) and not variants[i].is_name and any(char.isalpha() for char in variants[i])}
    extra.extend(text for i in sorted(other) for text in texts_in(variants[i]))
    return shown, extra


def visible_scene_strings(raw):
    return {index: (str(text), text.start, text.end) for index, text in scene_strings(raw)[0].items()}


def replace_texts(raw, changes):
    """changes: {start: (end, text)} of length-prefixed strings."""
    for start, (end, text) in sorted(changes.items(), reverse=True):
        encoded = text.encode('utf-8') + b'\0'
        raw = raw[:start] + struct.pack('<I', len(encoded)) + encoded + raw[end:]
    return raw


def apply_scene_strings(raw, edits):
    visible = visible_scene_strings(raw)
    changes = {}
    for edit in edits:
        value, start, end = visible.get(edit['rowIndex'], ('', 0, 0))
        if not value or value != edit['original'] or start in changes:
            raise ValueError('Godot scene source changed')
        translated = edit['translated']
        if not translated.strip() or '\0' in translated:
            raise ValueError('Invalid Godot scene translation')
        changes[start] = (end, translated)
    raw = replace_texts(raw, changes)
    verified = visible_scene_strings(raw)
    if any(verified.get(edit['rowIndex'], ('',))[0] != edit['translated'] for edit in edits):
        raise ValueError('Godot scene verification failed')
    return raw
