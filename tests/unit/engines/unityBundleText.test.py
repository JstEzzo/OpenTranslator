"""Unity bundle MonoBehaviour text (audit 2026-12-14).

A Unity 6 Mono game kept its dialogue in MonoBehaviours inside data.unity3d
and Addressables bundles, which the extractor skipped. Synthetic only: a fake
UnityPy keeps "bundles" as JSON (objects with raw bytes), and the game folder
is a temporary folder.
"""
import base64, json, os, struct, sys, tempfile, zlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', '..', 'src', 'engines', 'unity'))
import unity_bundle_text as U

passed = failed = 0
def check(name, fn):
    global passed, failed
    try:
        fn(); passed += 1; print('  ok   ' + name)
    except Exception as error:
        failed += 1; print('  FAIL ' + name + '\n       ' + repr(error))

def ustr(text):
    b = text.encode('utf-8')
    return struct.pack('<i', len(b)) + b + b'\0' * (-len(b) % 4)

class Obj:
    def __init__(self, inner, path_id, raw):
        self.type = type('T', (), {'name': 'MonoBehaviour'})
        self.assets_file = inner; self.path_id = path_id; self._raw = raw
    def get_raw_data(self): return self._raw
    def set_raw_data(self, raw): self._raw = raw

class Inner:
    name = 'CAB-1'
    def __init__(self): self.objs = []
    def save(self): return b''.join(o._raw for o in self.objs)

class Bundle:
    def __init__(self, inner): self.files = {'CAB-1': inner}
    def save(self, packer=None):
        inner = self.files['CAB-1']
        return json.dumps([[o.path_id, base64.b64encode(o._raw).decode()] for o in inner.objs]).encode()

class Env:
    def __init__(self, bundle): self.files = {'b': bundle}; self.objects = bundle.files['CAB-1'].objs

class FakeUnityPy:
    @staticmethod
    def load(path):
        inner = Inner()
        for pid, raw in json.load(open(path, encoding='utf-8')):
            inner.objs.append(Obj(inner, pid, base64.b64decode(raw)))
        return Env(Bundle(inner))

def make_game(dialogue, code_word, crc_copies=1):
    game = tempfile.mkdtemp(prefix='ot-unity-bundle-')
    data = os.path.join(game, 'Game_Data'); aa = os.path.join(data, 'StreamingAssets', 'aa')
    os.makedirs(os.path.join(aa, 'StandaloneWindows64')); os.makedirs(os.path.join(data, 'Managed'))
    raw = struct.pack('<i', 7) + ustr(dialogue) + struct.pack('<f', 1.5) + ustr(code_word) + ustr('bg_room.png') + struct.pack('<i', 3)
    bundle = os.path.join(aa, 'StandaloneWindows64', 'scene.bundle')
    with open(bundle, 'w', encoding='utf-8') as fp:
        json.dump([[PATH_ID, base64.b64encode(raw).decode()]], fp)
    crc = zlib.crc32(raw) & 0xFFFFFFFF
    with open(os.path.join(aa, 'catalog.bin'), 'wb') as fp:
        fp.write(b'HEAD' + struct.pack('<I', crc) * crc_copies + b'TAIL')
    with open(os.path.join(data, 'Managed', 'Assembly-CSharp.dll'), 'wb') as fp:
        fp.write(b'MZ...' + code_word.encode('utf-16-le') + b'...')
    return game, data, bundle, raw

translatable = lambda s: True
PATH_ID = -7268316573837432817  # 64-bit, as in Addressables bundles
DIALOGUE = '\u4eca\u65e5\u306f\u3069\u3046\u3057\u305f\u306e\uff1f'   # a line of dialogue
CODE_WORD = '\u96fb\u8eca'                                              # a word the code looks up

def test_scan_and_rebuild():
    raw = struct.pack('<i', 7) + ustr('abc') + ustr('\u3042\u3044') + struct.pack('<i', 9)
    found = U.scan(raw)
    assert [t for _, _, t in found] == ['abc', '\u3042\u3044'], found
    offset, length, _ = found[1]
    new = U.rebuild(raw, {offset: (length, 'Ol\u00e1 mundo')})
    assert [t for _, _, t in U.scan(new)] == ['abc', 'Ol\u00e1 mundo']
    assert new.endswith(struct.pack('<i', 9)) and len(new) % 4 == 0

def test_extract_skips_code_words_and_files():
    game, data, _, _ = make_game(DIALOGUE, CODE_WORD)
    texts, failed_files = U.extract(FakeUnityPy, game, data, translatable)
    assert failed_files == []
    assert [t['original'] for t in texts] == [DIALOGUE], [t['original'] for t in texts]
    assert texts[0]['alsoModifies'] == ['Game_Data/StreamingAssets/aa/catalog.bin']
    assert texts[0]['keys'] == ['CAB-1', str(PATH_ID), 0]
    # Through JSON and JavaScript the id must survive: it travels as text.
    assert texts[0]['pathId'] == str(PATH_ID)

def test_inject_rewrites_string_and_catalog_crc():
    game, data, bundle, raw = make_game(DIALOGUE, CODE_WORD)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    item = dict(texts[0], translation='O que houve hoje?')
    count, modified = U.inject(FakeUnityPy, game, texts[0]['file'], [item])
    assert count == 1
    after = FakeUnityPy.load(bundle).objects[0].get_raw_data()
    assert [t for _, _, t in U.scan(after)] == ['O que houve hoje?', CODE_WORD, 'bg_room.png']
    catalog = open(os.path.join(data, 'StreamingAssets', 'aa', 'catalog.bin'), 'rb').read()
    assert struct.pack('<I', zlib.crc32(after) & 0xFFFFFFFF) in catalog
    assert struct.pack('<I', zlib.crc32(raw) & 0xFFFFFFFF) not in catalog
    assert len(modified) == 2
    # Verification reads the translated text back at the same position.
    again, _ = U.extract(FakeUnityPy, game, data, translatable, all_strings=True)
    assert any(t['keys'] == ['CAB-1', str(PATH_ID), 0] and t['original'] == 'O que houve hoje?' for t in again)

def test_translation_without_letters_keeps_later_positions():
    raw = ustr(DIALOGUE) + ustr('\u4e8c\u3064\u76ee')
    found = U.scan(raw)
    new = U.rebuild(raw, {found[0][0]: (found[0][1], '\u2026\u2026!')})
    again = U.scan(new)
    assert len(again) == 2 and again[1][2] == '\u4e8c\u3064\u76ee', again

def test_ambiguous_crc_writes_nothing():
    game, data, bundle, raw = make_game(DIALOGUE, CODE_WORD, crc_copies=2)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    before = open(bundle, 'rb').read()
    try:
        U.inject(FakeUnityPy, game, texts[0]['file'], [dict(texts[0], translation='X')])
        raise AssertionError('should refuse')
    except ValueError:
        pass
    assert open(bundle, 'rb').read() == before

def test_changed_file_is_left_alone():
    game, data, bundle, _ = make_game(DIALOGUE, CODE_WORD)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    count, _ = U.inject(FakeUnityPy, game, texts[0]['file'], [dict(texts[0], original='outro', translation='X')])
    assert count == 0

# --- Unity Localization string tables (audit 2026-12-19) ---
def table(name, code, values, registry=True):
    raw = b'\0' * 28 + ustr(name + '_' + code) + ustr(code) + struct.pack('<iqii', 2, 5, 0, len(values))
    for n, value in enumerate(values):
        raw += struct.pack('<q', -(n + 1) << 40) + ustr(value) + struct.pack('<i', 0)
    if registry:
        raw += struct.pack('<iiq', 2, 1, -77 << 40) + ustr('SmartFormatTag') + ustr('UnityEngine.Localization.Metadata') + ustr('Unity.Localization')
    return raw

EN = ['"Good morning, {Name}!"', 'Yes', 'See <link="k">this</link>']
JA = ['\u304a\u306f\u3088\u3046\u3001{Name}', '\u306f\u3044', '\u3053\u308c\u3092\u898b\u3066']

def make_tables(**locales):
    game, data, scene, _ = make_game(DIALOGUE, 'Yes')
    folder = os.path.dirname(scene)
    for code, values in locales.items():
        with open(os.path.join(folder, 'tables-' + code + '.bundle'), 'w', encoding='utf-8') as fp:
            json.dump([[11, base64.b64encode(table('Story', code, values)).decode()],
                       [12, base64.b64encode(table('Pics', code, ['0123456789abcdef' * 2], False)).decode()]], fp)
    return game, data, folder

def test_one_language_table_is_extracted():
    game, data, _ = make_tables(en=EN, ja=JA)
    info = {}
    texts, _ = U.extract(FakeUnityPy, game, data, translatable, info=info)
    # No type names, GUIDs, table names, other language or scene placeholder;
    # "Yes" stays although the code has that word: a table is read by key.
    assert [t['original'] for t in texts] == EN, [t['original'] for t in texts]
    assert {t['sourceLanguage'] for t in texts} == {'en'}
    assert info == {'languages': {'en': 3, 'ja': 3}, 'chosen': 'en', 'leftOutsideTables': 1}, info

def test_asked_language_and_incomplete_english():
    game, data, _ = make_tables(en=EN, ja=JA)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable, source_language='ja')
    assert [t['original'] for t in texts] == JA
    game, data, _ = make_tables(en=EN[:1], ja=JA)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    assert [t['original'] for t in texts] == JA

def test_single_table_keeps_the_text_outside():
    game, data, _ = make_tables(ja=JA)
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    assert [t['original'] for t in texts] == [DIALOGUE] + JA

def test_table_write_leaves_the_rest_as_it_was():
    game, data, folder = make_tables(en=EN, ja=JA)
    other = open(os.path.join(folder, 'tables-ja.bundle'), 'rb').read()
    texts, _ = U.extract(FakeUnityPy, game, data, translatable)
    new = ['"Bom dia, {Name}!"', 'Sim', 'Veja <link="k">isto</link>']
    count, _ = U.inject(FakeUnityPy, game, texts[0]['file'], [dict(t, translation=n) for t, n in zip(texts, new)])
    assert count == 3
    after = FakeUnityPy.load(os.path.join(folder, 'tables-en.bundle')).objects[0].get_raw_data()
    assert after == table('Story', 'en', new)
    assert open(os.path.join(folder, 'tables-ja.bundle'), 'rb').read() == other

for name, fn in list(globals().items()):
    if name.startswith('test_'):
        check(name[5:].replace('_', ' '), fn)
print(f'pass={passed} fail={failed}')
sys.exit(1 if failed else 0)
