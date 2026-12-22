"""Which strings of a serialized game script the player sees.

Audit 2026-12-22: a Unity Mono game reported "102/102 applied" while its
interface stayed in English. The texts were in TextMeshPro objects (`m_text`,
not `m_Text`) and in the game's own scripts, which were not read at all.

A field of a game script is shown text in two cases:
- it is one of three or more sibling fields that differ only by a language
  (EN_Title, JP_Title, FR_Title). One language is read: the asked one, else
  English, else the field with no language (`bark` beside `JP_Bark`), else
  Japanese. The player must have that language selected in the game;
- the game's code sends it to a text component and never compares, stores or
  looks it up (`Fields.shown`, found by ManagedTextFlow.cs).
A field the code compares with a fixed text or hands to a save file is a key
and is never translated. Every other string may be one and is left alone.
"""
import re
from collections import namedtuple

# Script fields ("Class::field") the game's code only shows, and those it uses as keys.
Fields = namedtuple('Fields', 'shown keys', defaults=(frozenset(), frozenset()))

LANGUAGES = {
    'en': 'en eng english enus engb', 'ja': 'jp ja jpn japanese jajp', 'es': 'es esp spa spanish eses esmx',
    'de': 'de ger deu german dede', 'fr': 'fr fra fre french frfr', 'it': 'it ita italian itit',
    'pt': 'pt ptbr por portuguese br ptpt', 'ru': 'ru rus russian ruru', 'ko': 'ko kr kor korean kokr',
    'zh-cn': 'cn zh chs zhcn zhhans cnsmpl schinese chinese simplifiedchinese chinesesimplified',
    'zh-tw': 'tw cht zhtw zhhant cntrad tchinese traditionalchinese chinesetraditional',
    'pl': 'pl pol polish', 'tr': 'tr tur turkish', 'uk': 'uk ua ukr ukrainian', 'th': 'th tha thai', 'vi': 'vi vn vie vietnamese',
}
TAGS = {tag: code for code, tags in LANGUAGES.items() for tag in tags.split()}
FILE_LIKE = re.compile(r'^[\w./\\-]+\.(?:png|jpg|wav|ogg|mp3|prefab|asset|mat|anim|controller|json|txt|bytes|shader|unity)$', re.I)


def language_of(name):
    """(language, stem) of a field such as EN_Title, Title_EN or english."""
    whole = TAGS.get(name.lower().replace('_', ''))
    if whole and len(name) > 3:
        return whole, ''
    for tag, stem in (name.partition('_')[::2], name.rpartition('_')[::-2]):
        if stem and tag.lower() in TAGS:
            return TAGS[tag.lower()], stem.lower()
    return None


def language_fields(names, source_language='auto'):
    """The fields to translate among sibling names, one per language group."""
    groups = {}
    for name in names:
        found = language_of(name)
        if found:
            groups.setdefault(found[1], {}).setdefault(found[0], name)
    plain = {name.lower(): name for name in names if not language_of(name)}
    asked = str(source_language or 'auto').lower().replace('_', '-')
    chosen = []
    for stem, group in groups.items():
        if len(group) < 3:
            continue
        options = [group.get(asked) or group.get(asked.split('-')[0]), group.get('en'), plain.get(stem), group.get('ja')]
        chosen.append(next((name for name in options if name), None))
    return {name for name in chosen if name}


def other_languages(names, chosen):
    """Fields of a language group that hold a language not being translated."""
    stems = [found[1] for found in map(language_of, names) if found]
    return {name for name in names if name not in chosen and language_of(name) and stems.count(language_of(name)[1]) >= 3}


def has_words(value):
    return (isinstance(value, str) and any(c.isalpha() for c in value) and not FILE_LIKE.match(value.strip())
            and not re.match(r'^\s*https?://\S+\s*$', value))


def element_node(node):
    """Type of the elements of a serialized array, or None if it is not one."""
    array = node if node.m_Type == 'Array' else next((c for c in node.m_Children if c.m_Name == 'Array'), None)
    return array.m_Children[1] if array is not None and len(array.m_Children) > 1 else None


def shown_names(type_name, node, fields, source_language):
    names = [child.m_Name for child in node.m_Children if child.m_Type == 'string' and child.m_Name != 'm_Name']
    chosen = language_fields(names, source_language)
    shown = {n for n in names if f'{type_name}::{n}' in fields.shown} - other_languages(names, chosen)
    return {n for n in chosen | shown if f'{type_name}::{n}' not in fields.keys}


def has_shown_fields(type_name, node, fields, source_language='auto'):
    if shown_names(type_name, node, fields, source_language):
        return True
    for child in node.m_Children:
        inner = element_node(child) or child
        if inner.m_Children and has_shown_fields(inner.m_Type, inner, fields, source_language):
            return True
    return False


def shown_strings(type_name, node, tree, fields, source_language='auto', path=()):
    """(path, value) of every shown string; a path is made of names and indexes."""
    if not isinstance(tree, dict):
        return
    shown = shown_names(type_name, node, fields, source_language)
    for child in node.m_Children:
        value = tree.get(child.m_Name)
        here = path + (child.m_Name,)
        if child.m_Name in shown and has_words(value):
            yield here, value
        elif isinstance(value, dict):
            yield from shown_strings(child.m_Type, child, value, fields, source_language, here)
        elif isinstance(value, list):
            inner = element_node(child)
            for index, item in enumerate(value if inner is not None else ()):
                yield from shown_strings(inner.m_Type, inner, item, fields, source_language, here + (index,))


def get_path(tree, path):
    for step in path:
        tree = tree[step]
    return tree


def set_path(tree, path, value):
    get_path(tree, path[:-1])[path[-1]] = value


def path_text(path):
    return '.'.join(str(step) for step in path)


def parse_path(text):
    return tuple(int(step) if step.isdigit() else step for step in text.split('.'))
