"""Read localized columns from serialized Utage AdvImportBook scenario grids."""

from unity_i2 import Reader, choose_language, source_objects

SCRIPT_TYPE = ("Utage", "AdvImportBook")
LANGUAGE_NAMES = {
    "english": "en", "japanese": "ja", "chinese": "zh",
    "korean": "ko", "french": "fr", "german": "de",
    "spanish": "es", "portuguese": "pt", "russian": "ru"
}


def parse(raw, offset):
    reader = Reader(raw, offset)
    reader.number()  # importVersion
    sheets = []
    for _ in range(reader.count(10000)):
        rows = []
        for _ in range(reader.count(100000)):
            row_index = reader.number()
            cells = [reader.text() for _ in range(reader.count(512))]
            empty, comment = reader.number(), reader.number()
            if empty > 1 or comment > 1:
                raise ValueError("Unsupported Utage row flags")
            rows.append((row_index, cells, empty, comment))
        name = reader.text()[0]
        sheet_type, text_length, header_row = reader.number(), reader.number(), reader.number()
        reader.take(4 * reader.count(100000))
        for _ in range(reader.count(100000)):
            for _ in range(reader.count(512)):
                reader.text()
        sheets.append((name, sheet_type, header_row, rows))
    if reader.position != len(raw):
        raise ValueError("Unsupported trailing Utage scenario data")
    return sheets


def dialogue_columns(sheet):
    _, _, header_row, rows = sheet
    header = next((cells for row, cells, empty, comment in rows
                   if row == header_row and not empty and not comment), [])
    names = [cell[0].strip().lower() for cell in header]
    if "command" not in names or "text" not in names:
        return {}
    return {column: ("auto" if name == "text" else LANGUAGE_NAMES[name])
            for column, name in enumerate(names) if name == "text" or name in LANGUAGE_NAMES}


def extract(env, file, requested):
    result = []
    for obj, raw, offset in source_objects(env, SCRIPT_TYPE):
        sheets = parse(raw, offset)
        for sheet_index, sheet in enumerate(sheets):
            name, _, header_row, rows = sheet
            columns = dialogue_columns(sheet)
            if not columns:
                continue
            order = list(columns)
            index = choose_language([(code, code) for code in columns.values()], requested)
            if index is None:
                continue
            column = order[index]
            for row_index, (sheet_row, cells, empty, comment) in enumerate(rows):
                if sheet_row <= header_row or empty or comment or column >= len(cells):
                    continue
                value = cells[column][0]
                if not value.strip() or not any(c.isalpha() for c in value):
                    continue
                result.append({
                    "id": f"unity_utage:{file}:{obj.path_id}:{sheet_index}:{row_index}:{column}",
                    "file": file, "pathId": obj.path_id, "sheetIndex": sheet_index,
                    "rowIndex": row_index, "colIndex": column, "context": name,
                    "original": value, "clean": value, "sourceLanguage": columns[column],
                    "format": "unity_utage"
                })
    return result


def fields(sheets, item):
    sheet_index, row_index, column = item["sheetIndex"], item["rowIndex"], item["colIndex"]
    if not 0 <= sheet_index < len(sheets):
        raise ValueError("Invalid Utage sheet position")
    sheet = sheets[sheet_index]
    name, _, header_row, rows = sheet
    if name != item["context"] or column not in dialogue_columns(sheet) or not 0 <= row_index < len(rows):
        raise ValueError("Utage dialogue identity changed")
    sheet_row, cells, empty, comment = rows[row_index]
    if sheet_row <= header_row or empty or comment or column >= len(cells):
        raise ValueError("Invalid Utage dialogue position")
    return cells[column]
