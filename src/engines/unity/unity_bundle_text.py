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


def extract(UnityPy, game_dir, data_dir, is_translatable, all_strings=False):
    """Texts of MonoBehaviours in bundles. all_strings: every printable string
    (post-apply verification reads the translated text too)."""
    texts, failed = [], []
    blobs = code_literals(data_dir)
    for path in bundle_files(data_dir):
        rel = os.path.relpath(path, game_dir).replace("\\", "/")
        try:
            env = UnityPy.load(path)
            bundle = next(iter(env.files.values()))
        except Exception:
            failed.append(rel)
            continue
        catalog = catalog_for(path)
        catalog_rel = None
        if catalog:
            try:
                with open(catalog, "rb") as fp:
                    if struct.pack("<I", bundle_crc(bundle)) in fp.read():
                        catalog_rel = os.path.relpath(catalog, game_dir).replace("\\", "/")
            except Exception:
                catalog_rel = None
        for obj in _objects(env):
            try:
                raw = obj.get_raw_data()
            except Exception:
                continue
            serialized = getattr(obj.assets_file, "name", "")
            for ordinal, (offset, length, text) in enumerate(scan(raw)):
                if not LETTER.search(text) and not all_strings:
                    continue
                if not all_strings:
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
                if catalog_rel:
                    entry["alsoModifies"] = [catalog_rel]
                texts.append(entry)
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
