"""Text in MonoBehaviours inside Unity bundles (data.unity3d, Addressables).

Audit 2026-12-14: a Unity 6 Mono game kept every dialogue line in
MonoBehaviours inside data.unity3d and StreamingAssets/aa/*.bundle. The
extractor skipped bundles, and reading MonoBehaviours by field needs the
TypeTreeGeneratorAPI package, which the bundled Python does not have.

Unity serializes a string as an int32 byte length, the UTF-8 bytes, and
padding to 4 bytes. So the strings of a MonoBehaviour are read straight from
its raw data: a 4-aligned length followed by exactly that many bytes of
printable UTF-8 text. Each string is identified by its bundle, serialized
file, object path id and its ordinal among the strings of that object, which
a translation does not change.

Kept as they are:
- strings that also appear as literals in the game's own code
  (Assembly-CSharp*.dll): the code compares or looks them up;
- strings with no letter, and file or resource names.

Writing rebuilds the object's raw data with each new string (length, bytes,
padding) and saves the bundle with LZ4. Addressables check a bundle's CRC
(CRC32 of its uncompressed files); when catalog.bin holds the old CRC, it is
replaced by the new one, as a rebuild of the bundle would do.
"""
import glob
import os
import re
import struct
import zlib

TEXT_SCRIPTS = re.compile(r"[぀-ヿ㐀-鿿가-힯ｦ-ﾟ]")
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
LETTER = re.compile(r"[^\W\d_]", re.UNICODE)
FILE_LIKE = re.compile(r"^[\w./\\-]+\.(?:png|jpg|wav|ogg|mp3|prefab|asset|mat|anim|controller|json|txt|bytes|shader|unity)$", re.I)
FORMAT = "unity_mb_raw"
LOCALE_CODE = re.compile(r"^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")
MARKUP = re.compile(r"<[^<>]*>|\{[^{}]*\}|\\[a-zA-Z]")
# Audit 2026-12-19. Unity Localization keeps the same script once per
# language, each in StringTable objects. A MonoBehaviour's raw data begins
# with 28 bytes (object, enabled flag, script), then its name; a StringTable
# is named "<collection>_<code>" and its locale code follows directly.
NAME_OFFSET = 28
# An AssetTable has the same header, but its values are asset GUIDs.
ASSET_GUID = re.compile(r"^[0-9a-f]{32}(?:\[.*\])?$", re.I)
# Entry metadata ends the object with a type registry: class, namespace and
# assembly names. Translating one leaves a table Unity cannot read.
ASSEMBLY = re.compile(r"^(?:Unity\.Localization|Assembly-CSharp[\w.-]*)$")
NAMESPACE = re.compile(r"^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$")


def table_end(found, first):
    """Ordinal after the last value: where the type registry begins."""
    adjacent = lambda i: found[i][0] + 4 + found[i][1] + 3 & ~3
    for i in range(first, len(found)):
        if not ASSEMBLY.match(found[i][2]):
            continue
        start = i
        # Class and namespace precede the assembly (an empty namespace is
        # 4 zero bytes and is not among the strings found).
        while start > first and i - start < 2 and NAMESPACE.match(found[start - 1][2]) \
                and found[start][0] - adjacent(start - 1) in (0, 4):
            start -= 1
        if start < i:
            return start
    return len(found)


def table_locale(found):
    """(locale code, ordinal of the first value) of a StringTable, or None."""
    for ordinal in range(len(found) - 1):
        offset, length, name = found[ordinal]
        if offset > NAME_OFFSET:
            return None
        if offset == NAME_OFFSET:
            next_offset, _, code = found[ordinal + 1]
            if (next_offset == (offset + 4 + length + 3) & ~3 and LOCALE_CODE.match(code)
                    and name.endswith("_" + code)):
                return code, ordinal + 2
            return None
    return None


def is_table_text(raw, offset, length, text):
    """A value of a string table that has something to translate. The table
    holds shown text only, so just empty ones, links and file names go."""
    end = offset + 4 + length
    if any(raw[end:(end + 3) & ~3]):
        return False  # not a serialized string: those are padded with zeros
    plain = MARKUP.sub(" ", text)
    if ASSET_GUID.match(text.strip()) or FILE_LIKE.match(text.strip()) or re.match(r"^\s*https?://\S+\s*$", text):
        return False
    return bool(TEXT_SCRIPTS.search(plain)) or len(LETTER.findall(plain)) >= 2


def choose_table(counts, source_language="auto"):
    """The one language to translate from: the asked one, else English (the
    closest to Portuguese, and its font has Latin letters), else Japanese,
    else the fullest. A table under 80% of the fullest is not complete."""
    if not counts:
        return None
    base = lambda code: code.lower().split("-")[0]
    asked = str(source_language or "auto").lower().replace("_", "-")
    if asked != "auto":
        for code in sorted(counts, key=lambda c: (c.lower() != asked, -counts[c])):
            if counts[code] and (code.lower() == asked or base(code) == base(asked)):
                return code
    top = max(counts.values())
    full = [code for code in counts if counts[code] >= top * 0.8]
    for wanted in ("en", "ja"):
        for code in sorted(full):
            if base(code) == wanted:
                return code
    return max(full, key=lambda code: (counts[code], code))


def scan(raw):
    """[(offset, byte_length, text)] of every printable string.

    No letter is required: a translation such as "……!" must still count, or
    the ordinals of the strings after it change and verification and a later
    run no longer find them. Which strings are translated is decided later."""
    out = []
    i, n = 0, len(raw)
    while i + 4 <= n:
        length = struct.unpack_from("<i", raw, i)[0]
        if 0 < length < 65536 and i + 4 + length <= n:
            chunk = raw[i + 4:i + 4 + length]
            try:
                text = chunk.decode("utf-8")
            except UnicodeDecodeError:
                text = None
            if text is not None and not CONTROL.search(text):
                out.append((i, length, text))
                i = (i + 4 + length + 3) & ~3
                continue
        i += 4
    return out


def rebuild(raw, replacements):
    """raw with strings replaced: replacements = {offset: (byte_length, new_text)}."""
    parts, cursor = [], 0
    for offset in sorted(replacements):
        length, text = replacements[offset]
        end = (offset + 4 + length + 3) & ~3
        encoded = text.encode("utf-8")
        parts.append(raw[cursor:offset])
        parts.append(struct.pack("<i", len(encoded)) + encoded + b"\0" * (-len(encoded) % 4))
        cursor = end
    parts.append(raw[cursor:])
    return b"".join(parts)


def bundle_files(data_dir):
    files = []
    main = os.path.join(data_dir, "data.unity3d")
    if os.path.isfile(main):
        files.append(main)
    for pattern in ("*.bundle", "*.unity3d"):
        files.extend(sorted(glob.glob(os.path.join(data_dir, "StreamingAssets", "**", pattern), recursive=True)))
    return [f for f in files if not os.path.islink(f)]


def code_literals(data_dir):
    """The game's own code as bytes: a string found there (UTF-16) is a key."""
    blobs = []
    for dll in glob.glob(os.path.join(data_dir, "Managed", "Assembly-CSharp*.dll")):
        try:
            with open(dll, "rb") as fp:
                blobs.append(fp.read())
        except OSError:
            pass
    return blobs


def is_code_literal(text, blobs):
    needle = text.encode("utf-16-le")
    return any(needle in blob for blob in blobs)


def bundle_crc(bundle):
    """CRC32 of the bundle's uncompressed files, as Addressables check it."""
    data = b""
    for inner in bundle.files.values():
        data += inner.bytes if hasattr(inner, "bytes") else inner.save()
    return zlib.crc32(data) & 0xFFFFFFFF


def catalog_for(path):
    """catalog.bin of the Addressables folder holding this bundle, if any."""
    folder = os.path.dirname(path)
    while folder and os.path.basename(folder).lower() != "streamingassets":
        candidate = os.path.join(folder, "catalog.bin")
        if os.path.isfile(candidate):
            return candidate
        parent = os.path.dirname(folder)
        if parent == folder:
            break
        folder = parent
    return None


def _objects(env):
    for obj in env.objects:
        if getattr(obj.type, "name", "") == "MonoBehaviour":
            yield obj


def extract(UnityPy, game_dir, data_dir, is_translatable, all_strings=False, source_language="auto", info=None):
    """Texts of MonoBehaviours in bundles. all_strings: every printable string
    (post-apply verification reads the translated text too).

    When the game has string tables in several languages, only one is
    extracted: the player sees one at a time. Text outside the tables is then
    left too: the game shows the tables' text in its place, and what remains
    are object names and the developer's own placeholders. `info` receives
    the languages found, the one chosen and how many texts were left."""
    texts, failed = [], []
    table_texts = {}
    blobs = code_literals(data_dir)
    for path in bundle_files(data_dir):
        rel = os.path.relpath(path, game_dir).replace("\\", "/")
        try:
            env = UnityPy.load(path)
            bundle = next(iter(env.files.values()))
        except Exception:
            failed.append(rel)
            continue
        catalog_rel = None
        catalog_read = False
        def catalog_of_bundle():
            # Only for a bundle with text: the CRC needs the whole bundle.
            catalog = catalog_for(path)
            if not catalog:
                return None
            try:
                with open(catalog, "rb") as fp:
                    if struct.pack("<I", bundle_crc(bundle)) in fp.read():
                        return os.path.relpath(catalog, game_dir).replace("\\", "/")
            except Exception:
                pass
            return None
        for obj in _objects(env):
            try:
                raw = obj.get_raw_data()
            except Exception:
                continue
            serialized = getattr(obj.assets_file, "name", "")
            found = scan(raw)
            table = table_locale(found)
            values_end = table_end(found, table[1]) if table else 0
            if table:
                table_texts.setdefault(table[0], [])
            for ordinal, (offset, length, text) in enumerate(found):
                if not LETTER.search(text) and not all_strings:
                    continue
                if table and not all_strings:
                    if not table[1] <= ordinal < values_end or not is_table_text(raw, offset, length, text):
                        continue
                elif not all_strings:
                    if not TEXT_SCRIPTS.search(text) or not is_translatable(text) or FILE_LIKE.match(text.strip()):
                        continue
                    if is_code_literal(text, blobs):
                        continue
                entry = {
                    "id": f"unity_mb_{rel}_{serialized}_{obj.path_id}_{ordinal}",
                    "file": rel,
                    "keys": [serialized, str(obj.path_id), ordinal],
                    "serialized": serialized,
                    # As text: Addressables path ids are 64-bit and a JSON
                    # number loses precision in JavaScript.
                    "pathId": str(obj.path_id),
                    "ordinal": ordinal,
                    "original": text,
                    "clean": text,
                    "format": FORMAT,
                    "engine": "unity",
                }
                if not catalog_read:
                    catalog_rel, catalog_read = catalog_of_bundle(), True
                if catalog_rel:
                    entry["alsoModifies"] = [catalog_rel]
                if table and not all_strings:
                    entry["sourceLanguage"] = table[0]
                    table_texts[table[0]].append(entry)
                else:
                    texts.append(entry)
    counts = {code: len(entries) for code, entries in table_texts.items()}
    chosen = choose_table({code: n for code, n in counts.items() if n}, source_language)
    if all_strings or not chosen:
        return texts, failed
    outside = len(texts)
    if len(counts) > 1:
        texts = []
    texts.extend(table_texts[chosen])
    if info is not None:
        info.update({"languages": counts, "chosen": chosen,
                     "leftOutsideTables": outside if len(counts) > 1 else 0})
    return texts, failed


def inject(UnityPy, game_dir, rel, items):
    """Writes the translations of one bundle. Returns the count written."""
    path = os.path.join(game_dir, rel)
    env = UnityPy.load(path)
    bundle = next(iter(env.files.values()))
    old_crc = bundle_crc(bundle)
    wanted = {}
    for item in items:
        wanted.setdefault((item.get("serialized"), int(item.get("pathId"))), []).append(item)
    count = 0
    for obj in _objects(env):
        key = (getattr(obj.assets_file, "name", ""), obj.path_id)
        if key not in wanted:
            continue
        raw = obj.get_raw_data()
        found = scan(raw)
        replacements = {}
        for item in wanted[key]:
            ordinal = int(item.get("ordinal"))
            if ordinal >= len(found):
                continue
            offset, length, text = found[ordinal]
            if text != item.get("original"):
                continue  # the file changed since extraction: leave it
            replacements[offset] = (length, item.get("translation"))
        if replacements:
            obj.set_raw_data(rebuild(raw, replacements))
            count += len(replacements)
    if not count:
        return 0, []
    new_crc = bundle_crc(bundle)
    catalog = catalog_for(path)
    content = None
    if catalog and new_crc != old_crc:
        with open(catalog, "rb") as fp:
            content = fp.read()
        seen = content.count(struct.pack("<I", old_crc))
        if seen > 1:
            # Which entry is this bundle's CRC is not certain: writing would
            # leave a bundle the game refuses to load.
            raise ValueError(f"CRC of {rel} appears {seen} times in the Addressables catalog")
        if seen == 0:
            content = None  # the catalog does not check this bundle
    data = bundle.save(packer="lz4")
    with open(path, "wb") as fp:
        fp.write(data)
    modified = [path]
    if content is not None:
        with open(catalog, "wb") as fp:
            fp.write(content.replace(struct.pack("<I", old_crc), struct.pack("<I", new_crc)))
        modified.append(catalog)
    return count, modified
