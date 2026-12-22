extends Node
# OpenTranslator runtime layer for Godot 3 games (GDScript 1). The same job and
# the same files as ot_runtime.gd, which is for Godot 4: it is loaded through
# override.cfg, never reads or changes the pack, shows the translations of
# opentranslator/translations.json and records what is still untranslated in
# opentranslator/captured.json.

const SCAN_SECONDS = 1.0
const SAVE_SECONDS = 5.0
const STABLE_SCANS = 3
const MAX_LEARNED = 4000

var _dir = ""
var _translations = {}
var _translation = null
var _translations_time = 0
var _captured = {}
var _captured_dirty = false
var _locale = ""
var _scan_left = 0.0
var _save_left = SAVE_SECONDS
var _digit = _regex("\\d")
var _word = _regex("\\p{L}{3}")
var _letter = _regex("\\p{L}")
var _slot = _regex("%[-+0-9.]*[sdfcxXo]|\\{[A-Za-z_][A-Za-z0-9_]*\\}")
var _patterns = []
var _pattern_misses = {}
var _learned = 0
var _shown = 0
var _shown_translated = 0

func _regex(source):
	var out = RegEx.new()
	out.compile(source)
	return out

func _ready():
	pause_mode = Node.PAUSE_MODE_PROCESS
	_dir = OS.get_executable_path().get_base_dir().plus_file("opentranslator")
	var data = _read_json("captured.json")
	if data is Array:
		for item in data:
			if item is String:
				_captured[item] = true
	_load_translations()

func _process(delta):
	_scan_left -= delta
	if _scan_left <= 0.0:
		_scan_left = SCAN_SECONDS
		if TranslationServer.get_locale() != _locale:
			_register()
		if File.new().get_modified_time(_dir.plus_file("translations.json")) != _translations_time:
			_load_translations()
		_shown = 0
		_shown_translated = 0
		_scan(get_tree().root)
	_save_left -= delta
	if _save_left <= 0.0:
		_save_left = SAVE_SECONDS
		_save()

func _exit_tree():
	_save()

func _load_translations():
	_translations_time = File.new().get_modified_time(_dir.plus_file("translations.json"))
	var data = _read_json("translations.json")
	_translations = data if data is Dictionary else {}
	_build_patterns()
	_register()

func _register():
	if _translation != null:
		TranslationServer.remove_translation(_translation)
	_locale = TranslationServer.get_locale()
	_translation = Translation.new()
	_translation.locale = _locale
	for key in _translations:
		var value = _translations[key]
		if key is String and value is String and value != "":
			_translation.add_message(key, value)
	TranslationServer.add_translation(_translation)
	get_tree().root.propagate_notification(MainLoop.NOTIFICATION_TRANSLATION_CHANGED)

# "Day %d" in a script is "Day 3" on screen: see ot_runtime.gd.
func _build_patterns():
	_patterns = []
	_pattern_misses = {}
	_learned = 0
	for key in _translations:
		var value = _translations[key]
		if not (key is String and value is String) or value == "" or value == key:
			continue
		var slots = _slot.search_all(key)
		if slots.empty():
			continue
		var names = []
		var source = "^"
		var fixed = ""
		var at = 0
		for slot in slots:
			var part = key.substr(at, slot.get_start() - at)
			fixed += part
			source += _escape(part) + "(.+?)"
			names.append(slot.get_string())
			at = slot.get_end()
		var last = key.substr(at, key.length() - at)
		fixed += last
		source += _escape(last) + "$"
		var out = _slot.search_all(value)
		var same = out.size() == names.size()
		if same:
			for i in range(out.size()):
				same = same and out[i].get_string() == names[i]
		if not same or _word.search(fixed) == null:
			continue
		var pattern = _regex("(?s)" + source.replace("%%", "%"))
		if pattern.is_valid():
			_patterns.append([pattern, value, fixed.length()])
	_patterns.sort_custom(self, "_longer")

func _longer(a, b):
	return a[2] > b[2]

func _escape(text):
	var out = ""
	for character in text:
		out += ("\\" + character) if character in "\\^$.|?*+()[]{}" else character
	return out

func _learn(text):
	if _patterns.empty() or text.length() > 2000 or text.strip_edges() == "":
		return false
	if _translations.has(text) or _pattern_misses.has(text) or _learned >= MAX_LEARNED:
		return false
	for entry in _patterns:
		var found = entry[0].search(text)
		if found == null:
			continue
		var value = entry[1]
		var out = ""
		var at = 0
		var index = 1
		for slot in _slot.search_all(value):
			var filled = found.get_string(index)
			var known = _translations.get(filled, filled)
			out += value.substr(at, slot.get_start() - at) + (known if known is String and known != "" else filled)
			at = slot.get_end()
			index += 1
		out = (out + value.substr(at, value.length() - at)).replace("%%", "%")
		_translations[text] = out
		_translation.add_message(text, out)
		_learned += 1
		return true
	if _pattern_misses.size() > 5000:
		_pattern_misses = {}
	_pattern_misses[text] = true
	return false

func _read_json(name):
	var file = File.new()
	if file.open(_dir.plus_file(name), File.READ) != OK:
		return null
	var text = file.get_as_text()
	file.close()
	var parsed = JSON.parse(text)
	return parsed.result if parsed.error == OK else null

func _save():
	var file = File.new()
	if file.open(_dir.plus_file("status.json"), File.WRITE) == OK:
		file.store_string(JSON.print({"locale": _locale, "patterns": _patterns.size(), "learned": _learned,
			"translations": _translations.size(), "captured": _captured.size(), "shown": _shown,
			"shown_translated": _shown_translated, "time": OS.get_unix_time()}))
		file.close()
	if not _captured_dirty:
		return
	_captured_dirty = false
	if file.open(_dir.plus_file("captured.json"), File.WRITE) == OK:
		file.store_string(JSON.print(_captured.keys(), "\t"))
		file.close()

func _scan(node):
	if node is Control:
		var visible = node.is_visible_in_tree()
		if not _translations.empty():
			_add_fallback_font(node)
		if node is RichTextLabel:
			_swap(node, "bbcode_text" if node.bbcode_enabled else "text", visible)
		elif node is Label or node is Button:
			if node.has_method("can_translate_messages") and not node.can_translate_messages():
				_swap(node, "text", visible)
			else:
				if _learn(node.text):
					node.notification(MainLoop.NOTIFICATION_TRANSLATION_CHANGED)
				_note(node.text)
				_note_stable(node, node.text, visible)
				_count(node.text, _translations.has(node.text), visible)
		elif node is LineEdit:
			_note(node.placeholder_text)
		elif node is WindowDialog:
			_note(node.window_title)
		if node is OptionButton:
			for i in range(node.get_item_count()):
				_note(node.get_item_text(i))
		_note(node.hint_tooltip)
	for child in node.get_children():
		_scan(child)

func _count(text, translated, visible):
	if visible and text.strip_edges() != "":
		_shown += 1
		if translated:
			_shown_translated += 1

# A RichTextLabel of Godot 3 never asks the TranslationServer, so its text is
# replaced; the original stays in the metadata of the node.
func _swap(node, property, visible):
	var shown = node.get(property)
	var ours = node.has_meta("_ot_shown") and node.get_meta("_ot_shown") == shown
	var source = node.get_meta("_ot_source") if ours else shown
	if not ours:
		_learn(source)
		_note(source)
		_note_stable(node, source, visible)
	_count(shown, ours, visible)
	if _translations.has(source):
		var value = _translations[source]
		if value != "" and value != shown:
			node.set(property, value)
			node.set_meta("_ot_source", source)
			node.set_meta("_ot_shown", node.get(property))

# Fonts of Japanese games often lack accented letters: a system font is the fallback.
var _fallback = null
var _patched_fonts = {}
func _add_fallback_font(node):
	for name in ["font", "normal_font"]:
		if not node.has_font(name):
			continue
		var font = node.get_font(name)
		if not (font is DynamicFont) or _patched_fonts.has(font.get_instance_id()):
			continue
		_patched_fonts[font.get_instance_id()] = true
		if _fallback == null:
			var path = OS.get_environment("WINDIR").replace("\\", "/") + "/Fonts/segoeui.ttf"
			if not File.new().file_exists(path):
				return
			_fallback = DynamicFontData.new()
			_fallback.font_path = path
		font.add_fallback(_fallback)

func _note_stable(node, text, visible):
	var value = text.strip_edges()
	if value == "" or value.length() > 200 or _captured.has(text) or _translations.has(text):
		return
	if not visible or _digit.search(value) == null or _letter.search(value) == null:
		return
	var seen = node.get_meta("_ot_seen") if node.has_meta("_ot_last") and node.get_meta("_ot_last") == text else 0
	node.set_meta("_ot_last", text)
	node.set_meta("_ot_seen", seen + 1)
	if seen + 1 >= STABLE_SCANS:
		_captured[text] = true
		_captured_dirty = true

func _note(text):
	var value = text.strip_edges()
	if value == "" or value.length() > 2000 or _translations.has(text) or _captured.has(text):
		return
	if _digit.search(value) != null or _letter.search(value) == null:
		return
	_captured[text] = true
	_captured_dirty = true
