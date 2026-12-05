"""Read visible string properties in uncompressed Godot 4 PackedScenes."""

import struct


class SceneReader:
    def __init__(self, data):
        self.data = data
        self.pos = 0
        self.real_size = 4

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

    def name(self, names):
        index = self.integer()
        return self.string(index & 0x7fffffff) if index & 0x80000000 else names[index]

    def variant(self, depth=0):
        if depth > 32:
            raise ValueError('Godot scene variant nesting too deep')
        kind = self.integer()
        if kind == 5:
            start = self.pos
            value = self.string()
            return value, start, self.pos
        if kind == 44:
            return self.string()
        if kind == 3:
            return self.integer()
        if kind == 26:
            return [(self.variant(depth + 1), self.variant(depth + 1)) for _ in range(self.count())]
        if kind == 30:
            return [self.variant(depth + 1) for _ in range(self.count())]
        if kind == 34:
            return [self.string() for _ in range(self.count())]
        if kind == 32:
            size = self.count()
            return struct.unpack(f'<{size}i', self.take(4 * size))
        if kind == 22:
            names, subnames = struct.unpack('<HH', self.take(4))
            for _ in range(names + (subnames & 0x7fff)):
                index = self.integer()
                if index & 0x80000000:
                    self.take(index & 0x7fffffff)
            return None
        if kind == 24:
            object_kind = self.integer()
            if object_kind in (2, 3):
                self.take(4)
            elif object_kind != 0:
                raise ValueError('Unsupported Godot object reference')
            return None
        real_components = {4: 1, 10: 2, 11: 4, 12: 3, 13: 4, 14: 4, 15: 6,
                           16: 9, 17: 12, 18: 6, 50: 4, 52: 16}
        fixed_sizes = {1: 0, 2: 4, 20: 16, 23: 4, 40: 8, 41: 8, 42: 0, 43: 0,
                       45: 8, 46: 16, 47: 12, 51: 16}
        array_widths = {33: 4, 35: self.real_size * 3, 36: 16, 37: self.real_size * 2,
                        48: 8, 49: 8, 53: self.real_size * 4}
        if kind in real_components:
            self.take(real_components[kind] * self.real_size)
        elif kind in fixed_sizes:
            self.take(fixed_sizes[kind])
        elif kind in array_widths:
            self.take(self.count() * array_widths[kind])
        elif kind == 31:
            size = self.integer()
            self.take((size + 3) & ~3)
        else:
            raise ValueError('Unsupported Godot scene variant')
        return None


def visible_scene_strings(raw):
    reader = SceneReader(raw)
    if reader.take(4) != b'RSRC' or reader.integer() != 0:
        return {}
    reader.integer()
    major, _, version = (reader.integer() for _ in range(3))
    if major != 4 or version not in (4, 5, 6) or reader.string() != 'PackedScene':
        return {}
    if reader.take(8) != bytes(8):
        return {}  # Resources with a trailing import metadata offset are unsupported.
    flags = reader.integer()
    reader.take(8)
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
        offsets.append(struct.unpack('<Q', reader.take(8))[0])
    if not offsets or offsets != sorted(set(offsets)) or offsets[0] < reader.pos:
        return {}
    reader.pos = offsets[-1]
    if reader.string() != 'PackedScene':
        return {}
    properties = {reader.name(names): reader.variant() for _ in range(reader.count())}
    if reader.take(4) != b'RSRC' or reader.pos != len(raw):
        return {}
    bundled = {key[0] if isinstance(key, tuple) else key: value
               for key, value in properties.get('_bundled', [])}
    names, variants, nodes = (bundled.get(key) for key in ('names', 'variants', 'nodes'))
    count = bundled.get('node_count')
    if not isinstance(names, list) or not isinstance(variants, list) or not isinstance(nodes, tuple):
        return {}
    if not isinstance(count, int) or count > len(nodes) // 7:
        return {}
    pos = 0
    visible, other = set(), set()
    controls = {'Label', 'RichTextLabel', 'Button', 'CheckBox', 'CheckButton', 'LinkButton',
                'OptionButton', 'MenuButton', 'LineEdit', 'TextEdit'}
    for _ in range(count):
        kind = nodes[pos + 2]
        property_count = nodes[pos + 5]
        pos += 6
        if not 0 <= property_count <= (len(nodes) - pos - 1) // 2:
            return {}
        for _ in range(property_count):
            name, value = nodes[pos:pos + 2]
            pos += 2
            if not 0 <= value < len(variants):
                return {}
            if (0 <= kind < len(names) and names[kind] in controls and 0 <= name < len(names)
                    and names[name] in ('text', 'placeholder_text', 'tooltip_text')):
                visible.add(value)
            else:
                other.add(value)
        groups = nodes[pos]
        pos += 1
        if not 0 <= groups <= len(nodes) - pos:
            return {}
        pos += groups
    if pos != len(nodes):
        return {}
    connections = bundled.get('conns', ())
    pos = 0
    for _ in range(bundled.get('conn_count', 0)):
        binds = connections[pos + 5]
        pos += 6
        if not 0 <= binds <= len(connections) - pos:
            return {}
        other.update(connections[pos:pos + binds])
        pos += binds + (1 if bundled.get('version', 1) >= 3 else 0)
    if pos != len(connections):
        return {}
    return {i: variants[i] for i in sorted(visible - other)
            if isinstance(variants[i], tuple) and len(variants[i]) == 3
            and isinstance(variants[i][0], str) and any(char.isalpha() for char in variants[i][0])}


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
        encoded = translated.encode('utf-8') + b'\0'
        changes[start] = (end, struct.pack('<I', len(encoded)) + encoded)
    for start, (end, replacement) in sorted(changes.items(), reverse=True):
        raw = raw[:start] + replacement + raw[end:]
    verified = visible_scene_strings(raw)
    if any(verified.get(edit['rowIndex'], ('',))[0] != edit['translated'] for edit in edits):
        raise ValueError('Godot scene verification failed')
    return raw
