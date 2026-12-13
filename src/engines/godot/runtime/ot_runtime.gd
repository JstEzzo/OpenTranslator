extends Node
# OpenTranslator runtime layer for Godot 4 games whose resource pack cannot be
# read from disk (encrypted PCK). It never reads or changes the pack: it is
# loaded by the engine through override.cfg, like a mod, and works on the
# text the game itself puts on screen.
#
#   opentranslator/translations.json  {"original": "translation", ...}
#     written by OpenTranslator; registered as a Godot Translation for the
#     current locale, so every Control with auto-translate shows it. The file
#     is re-read while the game runs, so a new translation run shows up
#     without restarting.
#   opentranslator/captured.json      ["original", ...]
#     every on-screen text that has no translation yet, for the next run.

const SCAN_SECONDS := 1.0
const SAVE_SECONDS := 5.0

var _dir := ""
var _translations := {}
var _translation: Translation = null
var _translations_time := 0
var _captured := {}
var _captured_dirty := false
var _locale := ""
var _scan_left := 0.0
var _save_left := SAVE_SECONDS
var _digit := RegEx.create_from_string("\\d")
var _letter := RegEx.create_from_string("\\p{L}")
var _shown := 0
var _shown_translated := 0
var _visible_any := 0
var _classes := {}

# How many of our translations Godot itself returns for the current locale.
func _served() -> int:
	var count := 0
	for key in _translations:
		if key is String and _translations[key] is String and TranslationServer.translate(key) == _translations[key]:
			count += 1
	return count

func _scene_name() -> String:
	var scene := get_tree().current_scene
	return scene.scene_file_path.get_file() if scene else ""

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_dir = OS.get_executable_path().get_base_dir().path_join("opentranslator")
	_load_captured()
	_load_translations()

func _process(delta: float) -> void:
	_scan_left -= delta
	if _scan_left <= 0.0:
		_scan_left = SCAN_SECONDS
		if TranslationServer.get_locale() != _locale:
			_register()
		var modified := FileAccess.get_modified_time(_dir.path_join("translations.json"))
		if modified != _translations_time:
			_load_translations()
		_shown = 0
		_shown_translated = 0
		_visible_any = 0
		_classes = {}
		_scan(get_tree().root)
	_save_left -= delta
	if _save_left <= 0.0:
		_save_left = SAVE_SECONDS
		_save_captured()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_PREDELETE:
		_save_captured()

func _load_translations() -> void:
	var path := _dir.path_join("translations.json")
	_translations_time = FileAccess.get_modified_time(path)
	var data = _read_json(path)
	_translations = data if data is Dictionary else {}
	_register()

func _register() -> void:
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
	get_tree().root.propagate_notification(NOTIFICATION_TRANSLATION_CHANGED)

func _load_captured() -> void:
	var data = _read_json(_dir.path_join("captured.json"))
	if data is Array:
		for item in data:
			if item is String:
				_captured[item] = true

func _save_captured() -> void:
	# Counts only, for OpenTranslator to check the layer is working.
	var status := FileAccess.open(_dir.path_join("status.json"), FileAccess.WRITE)
	if status:
		status.store_string(JSON.stringify({"locale": _locale, "translations": _translations.size(), "captured": _captured.size(),
			"shown": _shown, "shown_translated": _shown_translated, "scene": _scene_name(), "visible_text_nodes": _visible_any, "served": _served(), "visible_classes": _classes, "time": Time.get_unix_time_from_system()}))
		status.close()
	if not _captured_dirty:
		return
	_captured_dirty = false
	var file := FileAccess.open(_dir.path_join("captured.json"), FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(_captured.keys(), "\t"))
		file.close()

func _read_json(path: String):
	if not FileAccess.file_exists(path):
		return null
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return null
	var text := file.get_as_text()
	file.close()
	return JSON.parse_string(text)

func _scan(node: Node) -> void:
	if node is CanvasItem and node.is_visible_in_tree():
		var kind := node.get_class()
		_classes[kind] = _classes.get(kind, 0) + 1
	if (node is Label or node is Button or node is RichTextLabel) and node.is_visible_in_tree():
		_visible_any += 1
	if node is Control and node.can_auto_translate():
		if node is Label or node is Button or node is RichTextLabel:
			_note(node.text)
			if node.is_visible_in_tree() and node.text.strip_edges() != "":
				_shown += 1
				if _translations.has(node.text):
					_shown_translated += 1
		elif node is LineEdit or node is TextEdit:
			_note(node.placeholder_text)
		if node is OptionButton:
			for i in node.item_count:
				_note(node.get_item_text(i))
		_note(node.tooltip_text)
	elif node is Label3D:
		_note(node.text)
	for child in node.get_children():
		_scan(child)

func _note(text: String) -> void:
	var value := text.strip_edges()
	if value == "" or _translations.has(text) or _captured.has(text):
		return
	# Counters and timers ("Day 3", "12:40") change every frame; they would
	# fill the capture with copies of one text.
	if value.length() > 2000 or _digit.search(value) != null:
		return
	if _letter.search(value) == null:
		return
	_captured[text] = true
	_captured_dirty = true
