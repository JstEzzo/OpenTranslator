extends Node
# OpenTranslator runtime layer for Godot 2 games: see ot_runtime.gd (Godot 4)
# and ot_runtime3.gd (Godot 3). The GDScript of Godot 2 has no "is", no JSON
# object and a small RegEx, so this one is written without them.

const SCAN_SECONDS = 1.0
const SAVE_SECONDS = 5.0

var _dir = ""
var _translations = {}
var _translation = null
var _translations_time = 0
var _captured = {}
var _captured_dirty = false
var _locale = ""
var _scan_left = 0.0
var _save_left = SAVE_SECONDS
var _patterns = []
var _learned = 0

func _ready():
	set_pause_mode(PAUSE_MODE_PROCESS)
	_dir = OS.get_executable_path().get_base_dir().plus_file("opentranslator")
	for item in _read("captured.json", []):
		if typeof(item) == TYPE_STRING:
			_captured[item] = true
	_load_translations()
	set_process(true)

func _process(delta):
	_scan_left -= delta
	if _scan_left <= 0.0:
		_scan_left = SCAN_SECONDS
		if TranslationServer.get_locale() != _locale:
			_register()
		if File.new().get_modified_time(_dir.plus_file("translations.json")) != _translations_time:
			_load_translations()
		_scan(get_tree().get_root())
	_save_left -= delta
	if _save_left <= 0.0:
		_save_left = SAVE_SECONDS
		_save()

func _exit_tree():
	_save()

# parse_json only exists for dictionaries: the value is read inside one.
func _read(name, fallback):
	var file = File.new()
	if file.open(_dir.plus_file(name), File.READ) != OK:
		return fallback
	var text = file.get_as_text()
	file.close()
	var out = {}
	if out.parse_json("{\"value\":" + text + "}") != OK or typeof(out["value"]) != typeof(fallback):
		return fallback
	return out["value"]

func _write(name, value):
	var file = File.new()
	if file.open(_dir.plus_file(name), File.WRITE) != OK:
		return
	var text = {"value": value}.to_json()
	var start = text.find(":") + 1
	file.store_string(text.substr(start, text.find_last("}") - start))
	file.close()

func _load_translations():
	_translations_time = File.new().get_modified_time(_dir.plus_file("translations.json"))
	_translations = _read("translations.json", {})
	_patterns = []
	_learned = 0
	for key in _translations:
		var value = _translations[key]
		if typeof(value) != TYPE_STRING or value == "" or value == key:
			continue
		var from = _parts(key)
		var to = _parts(value)
		if from[1].size() == 0 or str(from[1]) != str(to[1]):
			continue
		var fixed = ""
		for part in from[0]:
			fixed += part
		if _has_letter(fixed) and fixed.strip_edges().length() >= 3:
			_patterns.append([from[0], to[0], fixed.length()])
	_patterns.sort_custom(self, "_longer")
	_register()

func _longer(a, b):
	return a[2] > b[2]

func _register():
	if _translation != null:
		TranslationServer.remove_translation(_translation)
	_locale = TranslationServer.get_locale()
	_translation = Translation.new()
	_translation.set_locale(_locale)
	for key in _translations:
		if typeof(_translations[key]) == TYPE_STRING and _translations[key] != "":
			_translation.add_message(key, _translations[key])
	TranslationServer.add_translation(_translation)

# [fixed parts, slots] of a template such as "Day %d" or "Hi {name}".
func _parts(text):
	var parts = []
	var slots = []
	var part = ""
	var i = 0
	while i < text.length():
		var end = -1
		if text[i] == "%" and i + 1 < text.length() and text[i + 1] != "%":
			end = i + 1
			while end < text.length() and "-+0123456789.".find(text[end]) >= 0:
				end += 1
			if end >= text.length() or "sdfcxXo".find(text[end]) < 0:
				end = -1
		elif text[i] == "{":
			end = text.find("}", i)
			if end >= 0 and not text.substr(i + 1, end - i - 1).is_valid_identifier():
				end = -1
		if end >= 0:
			parts.append(part)
			part = ""
			slots.append(text.substr(i, end - i + 1))
			i = end + 1
		elif text.substr(i, 2) == "%%":
			part += "%"
			i += 2
		else:
			part += text[i]
			i += 1
	parts.append(part)
	return [parts, slots]

func _learn(text):
	if text == "" or text.length() > 2000 or _translations.has(text) or _learned >= 4000:
		return false
	for entry in _patterns:
		var parts = entry[0]
		if parts[0] != "" and not text.begins_with(parts[0]):
			continue
		var at = parts[0].length()
		var out = entry[1][0]
		var matched = true
		for i in range(1, parts.size()):
			var last = i == parts.size() - 1
			var next = text.length() - parts[i].length() if last else text.find(parts[i], at + 1)
			if next <= at or (last and parts[i] != "" and not text.ends_with(parts[i])):
				matched = false
				break
			var filled = text.substr(at, next - at)
			out += (_translations[filled] if _translations.has(filled) else filled) + entry[1][i]
			at = next + parts[i].length()
		if matched:
			_translations[text] = out
			_translation.add_message(text, out)
			_learned += 1
			return true
	return false

func _scan(node):
	if node extends RichTextLabel:
		if node.is_using_bbcode():
			_swap(node)
	elif node extends Label or node extends Button:
		var text = node.get_text()
		if _learn(text):
			# Godot 2 asks for the translation only when the text is set.
			node.set_text("")
			node.set_text(text)
		_note(text)
	if node extends Control:
		_note(node.get_tooltip())
	for child in node.get_children():
		_scan(child)

# A RichTextLabel never asks the TranslationServer: its text is replaced.
func _swap(node):
	var shown = node.get_bbcode()
	if node.has_meta("_ot_shown") and node.get_meta("_ot_shown") == shown:
		return
	_learn(shown)
	_note(shown)
	if _translations.has(shown) and _translations[shown] != "":
		node.set_bbcode(_translations[shown])
		node.set_meta("_ot_shown", node.get_bbcode())

func _has_letter(text):
	if text.to_upper() != text.to_lower():
		return true
	for i in range(text.length()):
		if text.ord_at(i) > 0x2E7F:
			return true
	return false

func _note(text):
	var value = text.strip_edges()
	if value == "" or value.length() > 2000 or _translations.has(text) or _captured.has(text) or not _has_letter(value):
		return
	for digit in range(10):
		if value.find(str(digit)) >= 0:
			return
	_captured[text] = true
	_captured_dirty = true

func _save():
	_write("status.json", {"locale": _locale, "translations": _translations.size(), "learned": _learned, "captured": _captured.size()})
	if _captured_dirty:
		_captured_dirty = false
		_write("captured.json", _captured.keys())
