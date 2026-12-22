import os, sys
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../src/engines/unity')))
import unity_fields as f


class Node:
    def __init__(self, kind, name, *children):
        self.m_Type, self.m_Name, self.m_Children = kind, name, list(children)


def text(name): return Node('string', name, Node('Array', 'Array', Node('int', 'size'), Node('char', 'data')))
def many(name, item): return Node('vector', name, Node('Array', 'Array', Node('int', 'size'), item))


assert f.language_of('EN_Text') == ('en', 'text')
assert f.language_of('title_JP') == ('ja', 'title')
assert f.language_of('japanese') == ('ja', '')
assert f.language_of('scene_name') is None
# One language per group; the untagged field is the source when English has no tag.
assert f.language_fields(['EN_Text', 'JP_Text', 'FR_Text']) == {'EN_Text'}
assert f.language_fields(['bark', 'JP_Bark', 'FR_Bark', 'CNSMPL_Bark']) == {'bark'}
assert f.language_fields(['EN_Text', 'JP_Text', 'FR_Text'], 'ja') == {'JP_Text'}
assert f.language_fields(['english', 'japanese', 'french']) == {'english'}
# Two look-alike names are not a language group.
assert f.language_fields(['de_facto', 'id_facto', 'sceneName']) == set()

line = Node('Line', 'data', text('bark'), text('JP_Bark'), text('FR_Bark'), text('DE_Bark'), text('animation'))
script = Node('MonoBehaviour', 'Base', text('m_Name'), text('itemName'), text('itemKey'), many('lines', line), many('tags', text('data')))
tree = {'m_Name': 'Asset', 'itemName': 'Red potion', 'itemKey': 'potion_red', 'tags': ['a tag'],
        'lines': [{'bark': 'Hello!', 'JP_Bark': 'x', 'FR_Bark': 'x', 'DE_Bark': 'x', 'animation': 'wave hand'},
                  {'bark': '...', 'JP_Bark': 'x', 'FR_Bark': 'x', 'DE_Bark': 'x', 'animation': 'idle'}]}
shown = f.Fields({'Item::itemName'})
found = list(f.shown_strings('Item', script, tree, shown))
assert found == [(('itemName',), 'Red potion'), (('lines', 0, 'bark'), 'Hello!')], found
assert f.has_shown_fields('Item', script, f.Fields()) and not f.has_shown_fields('Item', Node('X', 'Base', text('itemKey')), shown)
# The code shows every language: still only one of them is read.
labels = Node('MonoBehaviour', 'Base', text('EN_Next'), text('JP_Next'), text('FR_Next'))
assert f.shown_names('Panel', labels, f.Fields({'Panel::EN_Next', 'Panel::JP_Next', 'Panel::FR_Next'}), 'auto') == {'EN_Next'}
# A name kept in save files is a key even with its translations beside it.
assert f.shown_names('Line', line, f.Fields(set(), {'Line::bark'}), 'auto') == set()
path = f.parse_path(f.path_text(found[1][0]))
f.set_path(tree, path, 'Olá!')
assert tree['lines'][0]['bark'] == 'Olá!' and tree['lines'][1]['bark'] == '...'
print('pass=1 fail=0')
