import os
import sys
import json
import csv
import io
import argparse
import re

# Force UTF-8 on Windows stdout/stderr
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
site_pkg = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../resources/unity/site-packages"))
if os.path.exists(site_pkg) and site_pkg not in sys.path:
    sys.path.insert(0, site_pkg)

try:
    import UnityPy
    UNITYPY_AVAILABLE = True
except Exception:
    UNITYPY_AVAILABLE = False

NON_TRANSLATABLE_KEYWORDS = {
    "shader", "atlas", "spine", "material", "physics", "mesh",
    "transform", "camera", "light", "audiomixer", "texture",
    "png", "jpg", "wav", "mp3", "ogg", "prefab", "cginc", "hlsl",
    "linebreaking"
}

# Mirrors src/core/quality/nonGameDocuments.js: readmes, manuals, Q&A sheets and logs
# shipped next to the game are not text the game displays.
DOCUMENT_PREFIX = re.compile(r'^(?:read[ _-]?me|l[ée]a?me|leeme|leia[ _-]?me|lisez[ _-]?moi|liesmich|ofl|mit|apache|gpl|lgpl|bsd|license|licence|changelog|changes|credits|instructions|manual|faq|eula|copyright|disclaimer|qa)(?:[._ -]|$)')
DOCUMENT_WORDS = ('説明書', '操作方法', '免责声明', '免責', 'お読みください', 'はじめに', '注意事項', '更新履歴', '変更履歴', 'セーブデータの移動方法', '说明文件', '說明文件', '使用说明', '使用說明', '읽어주세요', '사용설명')
LOG_NAME = re.compile(r'(?:^|[._ -])(?:log|debug)$|^(?:error|output|player|crash)[._ -]?log$|_log$')

def is_non_game_document(file_name):
    base = re.split(r'[\\/]', str(file_name))[-1]
    stem, ext = os.path.splitext(base)
    ext = ext.lower()
    if ext not in ('.txt', '.log', '.md', '.rtf', '.html', '.htm', '.json', '.csv', '.tsv'):
        return False
    if ext == '.log':
        return True
    stem = re.sub(r'^[\W_]+|[\W_]+$', '', stem.lower())
    return bool(DOCUMENT_PREFIX.search(stem) or LOG_NAME.search(stem)) or any(word in stem for word in DOCUMENT_WORDS)

def is_translatable_text(s):
    if not s or not isinstance(s, str):
        return False
    t = s.strip()
    if len(t) < 2 or len(t) > 3000:
        return False
    # Filter code, configs, system symbols
    if t.startswith(("{", "[", "/*", "//", "<!--", "#", "<", "\"", "'")):
        return False
    if any(tech in t for tech in [
        "com.unity.", "UnityEngine", "System.", "PublicKeyToken",
        "Version=0.", "Assembly", "guid:", "m_Script:", "--- !u!",
        "\"curve\":", "\"time\":", "\"x\":", "\"y\":", "\"rotate\":",
        "http://", "https://"
    ]):
        return False
    if t.endswith((".png", ".jpg", ".jpeg", ".wav", ".mp3", ".ogg", ".shader", ".cginc", ".dll")):
        return False
    # Must contain alphabetic characters or CJK ideographs
    letter_count = sum(1 for c in t if c.isalnum() or '\u4e00' <= c <= '\u9fff' or '\u3040' <= c <= '\u30ff')
    if letter_count < 2 or (letter_count / len(t)) < 0.20:
        return False
    return True

def extract_from_game(game_dir, source_language="auto", all_strings=False, code_fields=None):
    texts = []
    visited_ids = set()
    asset_files = []
    failed_assets = []
    ui_reader = None
    unsupported_bundles = []

    # 1. Resolve Data directory
    data_dir = None
    if os.path.exists(game_dir):
        for e in os.listdir(game_dir):
            if e.lower().endswith("_data") and os.path.isdir(os.path.join(game_dir, e)):
                data_dir = os.path.join(game_dir, e)
                break

    # 2. Extract from UnityPy Serialized Assets
    if UNITYPY_AVAILABLE and data_dir and os.path.exists(data_dir):
        import unity_i2
        import unity_utage
        from unity_ui import UIReader
        ui_reader = UIReader(game_dir, code_fields, source_language)
        for directory, folders, files in os.walk(data_dir, followlinks=False):
            folders[:] = [folder for folder in folders if not folder.startswith(".")
                          and not os.path.islink(os.path.join(directory, folder))
                          and not getattr(os.path, "isjunction", lambda _: False)(os.path.join(directory, folder))]
            for filename in files:
                if filename.startswith("."):
                    continue
                full_path = os.path.join(directory, filename)
                if filename.lower().endswith(('.bundle', '.unity3d')):
                    unsupported_bundles.append(os.path.relpath(full_path, game_dir).replace("\\", "/"))
                if not os.path.islink(full_path) and (
                        filename.lower().endswith(".assets") or re.fullmatch(r"level\d+", filename, re.I)):
                    asset_files.append(os.path.relpath(full_path, data_dir))
        asset_files.sort()
        localized = []
        ui_texts = []
        for asset in asset_files:
            filename = os.path.join(data_dir, asset)
            try:
                env = UnityPy.load(filename)
            except Exception:
                failed_assets.append(os.path.relpath(filename, game_dir).replace("\\", "/"))
                continue
            try:
                relative = os.path.relpath(filename, game_dir).replace("\\", "/")
                ui_texts.extend(ui_reader.extract(filename, relative))
                localized.extend(unity_i2.extract(env, relative, source_language))
                localized.extend(unity_utage.extract(env, relative, source_language))
            except (ValueError, UnicodeError) as error:
                return {"success": False, "error": f"Unsupported serialized localization table in {asset}: {error}"}
        texts.extend(localized)
        texts.extend(ui_texts)
        for af in asset_files:
            af_path = os.path.join(data_dir, af)
            rel_file = os.path.relpath(af_path, game_dir).replace("\\", "/")
            try:
                env = UnityPy.load(af_path)
                for obj in env.objects:
                    if getattr(obj.type, "name", "") == "TextAsset":
                        data = obj.read()
                        name = getattr(data, "m_Name", getattr(data, "name", "unnamed"))
                        path_id = obj.path_id

                        # Skip technical shader/atlas/physics assets
                        lower_name = name.lower()
                        # A license or readme packed as a TextAsset has no extension.
                        if is_non_game_document(lower_name + ".txt"):
                            continue
                        if any(kw in lower_name for kw in NON_TRANSLATABLE_KEYWORDS) or any(k in lower_name for k in ["performancetest", "unityservices", "buildinfo", "editor"]):
                            continue

                        raw = getattr(data, "m_Script", getattr(data, "script", b""))
                        if not raw:
                            continue

                        text_content = raw if isinstance(raw, str) else raw.decode("utf-8", errors="ignore")
                        stripped = text_content.strip()
                        if not stripped:
                            continue

                        # Check if CSV (ignoring JSON / Spine)
                        if "\n" in stripped and ("," in stripped or "\t" in stripped) and not stripped.startswith(("{", "[")) and "skeleton" not in stripped and "bones" not in stripped:
                            first_line = stripped.split("\n", 1)[0]
                            delimiter = "\t" if "\t" in first_line and "," not in first_line else ","
                            try:
                                reader = list(csv.reader(io.StringIO(stripped), delimiter=delimiter))
                                if len(reader) > 1:
                                    header = reader[0]
                                    text_col_indices = []
                                    for idx, col in enumerate(header):
                                        c_lower = col.strip().lower()
                                        if any(k in c_lower for k in ["name", "title", "text", "chapter", "tips", "msg", "dialogue", "content", "desc"]):
                                            text_col_indices.append(idx)
                                    if not text_col_indices:
                                        # Default to all non-id/number columns
                                        for idx, col in enumerate(header):
                                            c_lower = col.strip().lower()
                                            if not any(k in c_lower for k in ["id", "index", "price", "day", "flag", "code"]):
                                                text_col_indices.append(idx)

                                    for r_idx in range(1, len(reader)):
                                        row = reader[r_idx]
                                        for c_idx in text_col_indices:
                                            if c_idx < len(row):
                                                cell = row[c_idx].strip()
                                                if is_translatable_text(cell):
                                                    entry_id = f"unity_asset_{af}_{name}_r{r_idx}_c{c_idx}"
                                                    if entry_id not in visited_ids:
                                                        visited_ids.add(entry_id)
                                                        texts.append({
                                                            "id": entry_id,
                                                            "file": rel_file,
                                                            "asset": af,
                                                            "name": name,
                                                            "pathId": path_id,
                                                            "rowIndex": r_idx,
                                                            "colIndex": c_idx,
                                                            "context": header[c_idx] if c_idx < len(header) else f"col_{c_idx}",
                                                            "original": cell,
                                                            "clean": cell,
                                                            "format": "csv_cell",
                                                            "engine": "unity"
                                                        })
                                    continue
                            except Exception:
                                pass

                        # Check if JSON
                        if (stripped.startswith("{") and stripped.endswith("}")) or (stripped.startswith("[") and stripped.endswith("]")):
                            if "skeleton" in stripped or "bones" in stripped:
                                continue
                            try:
                                parsed = json.loads(stripped)
                                def scan_json(val, kpath):
                                    if isinstance(val, dict):
                                        for k, v in val.items():
                                            scan_json(v, f"{kpath}.{k}" if kpath else k)
                                    elif isinstance(val, list):
                                        for idx, v in enumerate(val):
                                            scan_json(v, f"{kpath}[{idx}]")
                                    elif isinstance(val, str) and is_translatable_text(val):
                                        entry_id = f"unity_asset_{af}_{name}_{kpath}"
                                        if entry_id not in visited_ids:
                                            visited_ids.add(entry_id)
                                            texts.append({
                                                "id": entry_id,
                                                "file": rel_file,
                                                "asset": af,
                                                "name": name,
                                                "pathId": path_id,
                                                "keyPath": kpath,
                                                "context": kpath,
                                                "original": val.strip(),
                                                "clean": val.strip(),
                                                "format": "json_field",
                                                "engine": "unity"
                                            })
                                scan_json(parsed, "")
                                if len(texts) > 0:
                                    continue
                            except Exception:
                                pass

                        # Fallback: line by line
                        lines = stripped.split("\n")
                        for l_idx, line in enumerate(lines):
                            l_strip = line.strip()
                            if is_translatable_text(l_strip):
                                entry_id = f"unity_asset_{af}_{name}_l{l_idx+1}"
                                if entry_id not in visited_ids:
                                    visited_ids.add(entry_id)
                                    texts.append({
                                        "id": entry_id,
                                        "file": rel_file,
                                        "asset": af,
                                        "name": name,
                                        "pathId": path_id,
                                        "line": l_idx + 1,
                                        "context": f"{name} line {l_idx+1}",
                                        "original": l_strip,
                                        "clean": l_strip,
                                        "format": "text_line",
                                        "engine": "unity"
                                    })
            except Exception:
                failed_assets.append(rel_file)

    # 3. Extract from AutoTranslator dictionaries
    at_dir = os.path.join(game_dir, "AutoTranslator", "Translation")
    if os.path.exists(at_dir):
        for root_p, _, files in os.walk(at_dir):
            for f in files:
                # *resizer.txt holds UI-path=resize-command directives, not text.
                if (f.endswith(".txt") and not f.startswith("_Pre") and not f.startswith("_Post")
                        and not f.lower().endswith("resizer.txt")):
                    full_p = os.path.join(root_p, f)
                    rel_p = os.path.relpath(full_p, game_dir).replace("\\", "/")
                    try:
                        with open(full_p, "r", encoding="utf-8", errors="ignore") as fp:
                            for idx, line in enumerate(fp):
                                l_str = line.strip()
                                if (l_str and not l_str.startswith("//") and "=" in l_str
                                        and not re.match(r'#(?:un)?set\b', l_str)):
                                    eq_idx = l_str.find("=")
                                    orig = l_str[:eq_idx].strip()
                                    trans = l_str[eq_idx+1:].strip()
                                    if orig:
                                        entry_id = f"unity_at_{f}_{idx+1}"
                                        if entry_id not in visited_ids:
                                            visited_ids.add(entry_id)
                                            texts.append({
                                                "id": entry_id,
                                                "file": rel_p,
                                                "line": idx + 1,
                                                "context": f"AutoTranslator {f}",
                                                "original": orig,
                                                "clean": orig,
                                                "translated": trans,
                                                "format": "autotranslator",
                                                "engine": "unity"
                                            })
                    except Exception:
                        pass

    # 4. Extract from root and StreamingAssets text files
    scan_paths = [game_dir]
    if data_dir:
        sa_dir = os.path.join(data_dir, "StreamingAssets")
        if os.path.exists(sa_dir):
            scan_paths.append(sa_dir)

    for sp in scan_paths:
        try:
            for ent in os.listdir(sp):
                if ent.lower().endswith((".txt", ".csv", ".json", ".tsv")) and not ent.startswith("."):
                    if is_non_game_document(ent):
                        continue
                    if any(k in ent.lower() for k in ["unityservices", "buildinfo", "performance"]):
                        continue
                    full_p = os.path.join(sp, ent)
                    if not os.path.isfile(full_p):
                        continue
                    rel_p = os.path.relpath(full_p, game_dir).replace("\\", "/")
                    try:
                        with open(full_p, "r", encoding="utf-8", errors="ignore") as fp:
                            content = fp.read()
                        if ent.lower().endswith(".json"):
                            parsed = json.loads(content)
                            def scan_root_json(val, kpath):
                                if isinstance(val, dict):
                                    for k, v in val.items():
                                        scan_root_json(v, f"{kpath}.{k}" if kpath else k)
                                elif isinstance(val, list):
                                    for idx, v in enumerate(val):
                                        scan_root_json(v, f"{kpath}[{idx}]")
                                elif isinstance(val, str) and is_translatable_text(val):
                                    entry_id = f"unity_json_{ent}_{kpath}"
                                    if entry_id not in visited_ids:
                                        visited_ids.add(entry_id)
                                        texts.append({
                                            "id": entry_id,
                                            "file": rel_p,
                                            "keyPath": kpath,
                                            "context": kpath,
                                            "original": val.strip(),
                                            "clean": val.strip(),
                                            "format": "json_field",
                                            "engine": "unity"
                                        })
                            scan_root_json(parsed, "")
                        else:
                            for idx, line in enumerate(content.split("\n")):
                                l_str = line.strip()
                                if is_translatable_text(l_str):
                                    entry_id = f"unity_file_{ent}_{idx+1}"
                                    if entry_id not in visited_ids:
                                        visited_ids.add(entry_id)
                                        texts.append({
                                            "id": entry_id,
                                            "file": rel_p,
                                            "line": idx + 1,
                                            "context": f"{ent} line {idx+1}",
                                            "original": l_str,
                                            "clean": l_str,
                                            "format": "text_line",
                                            "engine": "unity"
                                        })
                    except Exception:
                        pass
        except Exception:
            pass

    # 5. MonoBehaviour strings inside bundles (data.unity3d, Addressables).
    bundle_failed = []
    string_tables = {}
    if UNITYPY_AVAILABLE and data_dir:
        import unity_bundle_text
        bundle_texts, bundle_failed = unity_bundle_text.extract(
            UnityPy, game_dir, data_dir, is_translatable_text, all_strings=all_strings,
            source_language=source_language, info=string_tables)
        texts.extend(bundle_texts)
        read = {t["file"] for t in bundle_texts}
        unsupported_bundles = [b for b in unsupported_bundles if b not in read and b not in bundle_failed]

    return {
        "success": True,
        "count": len(texts),
        "texts": texts,
        "diagnostics": {
            "unityPyAvailable": UNITYPY_AVAILABLE,
            "serializedFilesScanned": len(asset_files),
            "failedAssets": failed_assets,
            "unsupportedBundles": unsupported_bundles,
            "unreadableBundles": bundle_failed,
            "unreadableUIObjects": ui_reader.failures if ui_reader else [],
            "unhandledScriptTypes": sorted(ui_reader.unsupported_scripts) if ui_reader else [],
            "typeTreeGeneratorError": ui_reader.generator_error if ui_reader else None,
            **({"stringTables": string_tables} if string_tables else {}),
            "hasStreamingAssets": bool(data_dir and os.path.isdir(os.path.join(data_dir, "StreamingAssets")))
        }
    }

def inject_into_game(game_dir, payload_file):
    if not os.path.exists(payload_file):
        return {"success": False, "error": "Payload file not found", "modifiedFiles": [], "count": 0}

    with open(payload_file, "r", encoding="utf-8") as fp:
        translation_map = json.load(fp)

    modified_files = set()
    injected_count = 0

    # Group translations by file
    items_by_file = {}
    for item in translation_map.get("items", []):
        f = item.get("file")
        if f:
            items_by_file.setdefault(f, []).append(item)

    # 1. Inject into UnityPy .assets
    families = [
        {'unity_i2', 'unity_utage', 'unity_ui'},
        {'csv_cell', 'json_field', 'text_line'},
        {'autotranslator'},
        {'unity_mb_raw'}
    ]
    for relative, items in items_by_file.items():
        resolved = os.path.abspath(os.path.join(game_dir, relative))
        # The game folder may be written with a short Windows name (RUNNER~1);
        # links are refused only from the game folder down.
        expected = os.path.join(os.path.realpath(game_dir), os.path.relpath(resolved, os.path.abspath(game_dir)))
        if (os.path.commonpath([os.path.abspath(game_dir), resolved]) != os.path.abspath(game_dir)
                or os.path.normcase(os.path.realpath(resolved)) != os.path.normcase(expected)
                or not {item.get('format') for item in items} <= set().union(*families)):
            return {'success': False, 'count': 0, 'modifiedFiles': [],
                    'error': 'Unsupported Unity resource format or package path'}
    # One .assets file may hold more than one kind (interface labels and JSON
    # texts); each writer opens the file again and changes only its own objects.
    batches = [(rel_file, kind) for rel_file, items in items_by_file.items() for family in families
               for kind in [[item for item in items if item.get('format') in family]] if kind]
    for rel_file, file_items in batches:
        full_path = os.path.join(game_dir, rel_file)
        if not os.path.exists(full_path):
            continue

        if UNITYPY_AVAILABLE and all(item.get("format") == "unity_mb_raw" for item in file_items):
            import unity_bundle_text
            try:
                count, files = unity_bundle_text.inject(UnityPy, game_dir, rel_file, file_items)
            except ValueError as error:
                return {"success": False, "count": injected_count, "modifiedFiles": list(modified_files), "error": str(error)}
            injected_count += count
            modified_files.update(files)
            continue

        if UNITYPY_AVAILABLE and all(item.get("format") in ("unity_i2", "unity_utage", "unity_ui") for item in file_items):
            import unity_i2
            from unity_ui import UIReader
            ui_items = [item for item in file_items if item.get("format") == "unity_ui"]
            localized_items = [item for item in file_items if item.get("format") != "unity_ui"]
            if ui_items:
                injected_count += UIReader(game_dir).inject(full_path, ui_items)
            if localized_items:
                injected_count += unity_i2.inject(full_path, localized_items)
            modified_files.add(full_path)
            continue

        if all(item.get("format") in ("csv_cell", "json_field", "text_line") for item in file_items):
            from unity_text_asset import inject_file
            injected_count += inject_file(full_path, file_items)
            modified_files.add(full_path)

        elif rel_file.endswith(".txt") and "AutoTranslator" in rel_file:
            # AutoTranslator dictionary
            try:
                with open(full_path, "r", encoding="utf-8", errors="ignore") as fp:
                    lines = fp.readlines()
                line_modified = False
                for it in file_items:
                    orig = it.get("original")
                    trans = it.get("translation")
                    l_idx = it.get("line")
                    if orig and trans and l_idx and 1 <= l_idx <= len(lines):
                        lines[l_idx-1] = f"{orig}={trans}\n"
                        injected_count += 1
                        line_modified = True
                if line_modified:
                    with open(full_path, "w", encoding="utf-8") as out_fp:
                        out_fp.writelines(lines)
                    modified_files.add(full_path)
            except Exception:
                pass

    return {
        "success": injected_count == sum(len(items) for items in items_by_file.values()),
        "count": injected_count,
        "modifiedFiles": list(modified_files)
    }

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--game-dir", required=True)
    parser.add_argument("--mode", choices=["extract", "inject"], required=True)
    parser.add_argument("--payload", default=None)
    parser.add_argument("--source-language", default="auto")
    parser.add_argument("--all-strings", action="store_true")
    parser.add_argument("--display-fields", default=None)
    args = parser.parse_args()

    # Only the answer may reach standard output: UnityPy and its native type
    # generator write messages there ("Error generating ..."), which broke the JSON.
    answer = os.dup(1)
    quiet = os.open(os.devnull, os.O_WRONLY)
    os.dup2(quiet, 1)
    os.close(quiet)

    if args.mode == "extract":
        code_fields = None
        if args.display_fields:
            with open(args.display_fields, "r", encoding="utf-8-sig") as fp:
                code_fields = json.load(fp)
        res = extract_from_game(args.game_dir, args.source_language, all_strings=args.all_strings,
                                code_fields=code_fields)
    else:
        res = inject_into_game(args.game_dir, args.payload)

    sys.stdout.flush()
    with os.fdopen(answer, "w", encoding="utf-8") as out:
        out.write(json.dumps(res, ensure_ascii=False) + "\n")
