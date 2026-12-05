"""Edit structurally selected TextAsset fields without accepting stale sources."""
import csv
import io
import json
import re
import os
import tempfile

import UnityPy


def edit_text(text, items):
    if any(not isinstance(item.get('translation'), str) or not item['translation'].strip()
           or '\0' in item['translation'] for item in items):
        raise ValueError('Invalid Unity text translation')
    formats = {item['format'] for item in items}
    if len(formats) != 1:
        raise ValueError('Mixed Unity TextAsset formats')
    kind = next(iter(formats))
    positions = set()
    if kind == 'csv_cell':
        header = text.split('\n', 1)[0]
        delimiter = '\t' if '\t' in header and ',' not in header else ','
        rows = list(csv.reader(io.StringIO(text), delimiter=delimiter))
        for item in items:
            row, col = item['rowIndex'], item['colIndex']
            if not 1 <= row < len(rows) or not 0 <= col < len(rows[row]):
                raise ValueError('Unity CSV position changed')
            if (row, col) in positions or rows[row][col].strip() != item['original']:
                raise ValueError('Unity CSV source changed')
            positions.add((row, col))
            value = rows[row][col]
            rows[row][col] = value[:len(value) - len(value.lstrip())] + item['translation'] + value[len(value.rstrip()):]
        output = io.StringIO()
        csv.writer(output, delimiter=delimiter, lineterminator='\r\n' if '\r\n' in text else '\n').writerows(rows)
        return output.getvalue()
    if kind == 'text_line':
        lines = text.splitlines(keepends=True)
        for item in items:
            index = item['line'] - 1
            if not 0 <= index < len(lines) or index in positions or lines[index].strip() != item['original']:
                raise ValueError('Unity text line source changed')
            positions.add(index)
            value = lines[index]
            lines[index] = value[:len(value) - len(value.lstrip())] + item['translation'] + value[len(value.rstrip()):]
        return ''.join(lines)
    if kind == 'json_field':
        data = json.loads(text)
        for item in items:
            tokens = re.findall(r'([^. \[\]]+)|\[(\d+)\]', item['keyPath'])
            route = [int(index) if index else name for name, index in tokens]
            rebuilt = ''.join(f'[{token}]' if isinstance(token, int) else ('.' if i else '') + token
                              for i, token in enumerate(route))
            if rebuilt != item['keyPath'] or not route or tuple(route) in positions:
                raise ValueError('Ambiguous Unity JSON path')
            positions.add(tuple(route))
            target = data
            for token in route[:-1]:
                target = target[token]
            value = target[route[-1]]
            if not isinstance(value, str) or value.strip() != item['original']:
                raise ValueError('Unity JSON source changed')
            target[route[-1]] = item['translation']
        return json.dumps(data, ensure_ascii=False, indent=2)
    raise ValueError('Unsupported Unity text format')


def inject_file(filename, items):
    stat = os.stat(filename)
    with open(filename, 'rb') as source:
        raw = source.read()
    serialized = any(item.get('pathId') is not None for item in items)
    if serialized:
        if any(item.get('pathId') is None for item in items):
            raise ValueError('Mixed serialized and loose Unity texts')
        env = UnityPy.load(raw)
        original = {obj.path_id: obj.get_raw_data() for obj in env.objects}
        objects = {obj.path_id: obj for obj in env.objects}
        grouped = {}
        for item in items:
            grouped.setdefault(item['pathId'], []).append(item)
        changed = {}
        for identity, edits in grouped.items():
            obj = objects.get(identity)
            if obj is None or obj.type.name != 'TextAsset':
                raise ValueError('Unity TextAsset object changed')
            data = obj.read()
            value = data.m_Script
            text = value if isinstance(value, str) else value.decode('utf-8')
            output = edit_text(text, edits)
            data.m_Script = output if isinstance(value, str) else output.encode('utf-8')
            data.save()
            changed[identity] = output
        output = env.file.save()
        checked = UnityPy.load(output)
        verified = {obj.path_id: obj for obj in checked.objects}
        if set(original) != set(verified):
            raise ValueError('Unity TextAsset object count changed')
        for identity, obj in verified.items():
            if identity in changed:
                value = obj.read().m_Script
                value = value if isinstance(value, str) else value.decode('utf-8')
                if value != changed[identity]:
                    raise ValueError('Unity TextAsset write verification failed')
            elif obj.get_raw_data() != original[identity]:
                raise ValueError('Unrelated Unity object changed')
    else:
        output = edit_text(raw.decode('utf-8'), items).encode('utf-8')
    fd, staged = tempfile.mkstemp(prefix='.opent-text-', suffix='.tmp', dir=os.path.dirname(filename))
    try:
        with os.fdopen(fd, 'wb') as target:
            target.write(output)
        current = os.stat(filename)
        if (stat.st_size, stat.st_mtime_ns) != (current.st_size, current.st_mtime_ns):
            raise ValueError('Unity text changed during application')
        os.replace(staged, filename)
    finally:
        if os.path.exists(staged):
            os.unlink(staged)
    return len(items)
