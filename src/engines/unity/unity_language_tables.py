"""Which columns of a CSV TextAsset hold text the player reads.

Games with several languages keep one column per language ("JP_Text",
"EN_Text", "English"...) beside tables of scene commands ("Cast", "Face",
"Effect"). Translating every column replaced the commands and the other
languages. Only one language column is translated: the player then picks that
language in the game, as with I2 and Utage tables.
"""
import re

LANGUAGES = {}
for code, words in {
    'en': 'en eng english', 'ja': 'ja jp jpn japanese', 'ko': 'ko kr kor korean',
    'zh-cn': 'sc cn chs zh zhcn zhhans chinese chinesesimplified simplifiedchinese',
    'zh-tw': 'tc tw cht zhtw zhhant chinesetraditional traditionalchinese',
    'fr': 'fr french', 'de': 'de ger german', 'es': 'es spa spanish', 'it': 'it italian',
    'pt': 'pt ptbr portuguese brazilian', 'ru': 'ru rus russian', 'th': 'th thai', 'vi': 'vi vietnamese',
}.items():
    LANGUAGES.update(dict.fromkeys(words.split(), code))

CJK = re.compile(r'[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]')
TEXT_HEADERS = ("name", "title", "text", "chapter", "tips", "msg", "dialogue", "content", "desc")


def language_of(name):
    """('JP_Text') -> ('text', 'ja'); a header without a language -> None."""
    parts = [part for part in re.split(r'[\s_\-./()\[\]]+', name.replace('\ufeff', '').strip().lower()) if part]
    whole = ''.join(parts)
    if whole in LANGUAGES:
        return '', LANGUAGES[whole]
    if len(parts) > 1:
        for part, rest in ((parts[0], parts[1:]), (parts[-1], parts[:-1])):
            if part in LANGUAGES:
                return '_'.join(rest), LANGUAGES[part]
    return None


def language_groups(header):
    """{field: {column: language}} for the fields written in two or more languages."""
    groups = {}
    for column, name in enumerate(header):
        found = language_of(name)
        if found:
            groups.setdefault(found[0], {})[column] = found[1]
    return {field: columns for field, columns in groups.items() if len(set(columns.values())) > 1}


def shown_json_field(path):
    """In a game with language tables: "chat[0].cast" is a name the code uses, "tips[2].text" is read."""
    fields = [part for part in re.split(r'[.\[\]]+', path) if part and not part.isdigit()]
    return any(language_of(part) for part in fields) or bool(fields) and any(word in fields[-1].lower() for word in ("text", "msg", "dialogue", "desc"))


def choose(columns, requested):
    wanted = (requested or 'auto').lower().replace('_', '-')
    for candidate in ([] if wanted == 'auto' else [wanted, wanted.split('-')[0]]) + ['en', 'ja']:
        for column, code in columns.items():
            if code == candidate or code.split('-')[0] == candidate:
                return column
    return next(iter(columns))


def is_prose(cell):
    return bool(CJK.search(cell)) or bool(
        re.search(r"[^\W\d_]{2,}[,;:]?\s+(?:[^\W\d_]+[,;:]?\s+)*[^\W\d_]{2,}", cell) and not re.search(r'[=|_\\{}<>]|\w[:/]\w', cell))


def text_columns(rows, requested='auto', multilingual=False):
    """{column: language or None}. multilingual: the game has language tables,
    so a table without languages holds commands or notes, not shown text."""
    header = rows[0]
    groups = language_groups(header)
    if groups:
        result = {}
        for columns in groups.values():
            column = choose(columns, requested)
            result[column] = columns[column]
        return result
    if multilingual:
        return {}
    names = [name.strip().lower() for name in header]
    named = [i for i, name in enumerate(names) if any(word in name for word in TEXT_HEADERS)]
    if named:
        return dict.fromkeys(named)
    # No header says "text": a column counts when most of its cells are words, not codes.
    result = {}
    for column, name in enumerate(names):
        if any(word in name for word in ("id", "index", "price", "day", "flag", "code")):
            continue
        cells = [row[column].strip() for row in rows[1:] if column < len(row) and row[column].strip()]
        if cells and sum(map(is_prose, cells)) * 2 >= len(cells):
            result[column] = None
    return result
