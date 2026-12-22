extends CanvasLayer
# OpenTranslator cheat panel for Godot 4 games. Loaded by the engine through
# override.cfg, like a mod: the game's pack is never read or changed, and
# nothing is written to the game's saves (locks live in memory only).
#
#   F8         open / close the panel (the game pauses while it is open)
#   F7         turn fast speed on / off      Shift+F7  next fast speed
#
# The panel works on the game's autoload singletons (its managers): every
# number or on/off value, including those inside dictionaries (parameters,
# affection per character...), can be searched, edited or locked. Names are
# shown in Portuguese and the search finds both the Portuguese and the
# original name. Shortcuts find values by name: "freeze day and time" locks
# the clock/day/date values of time managers, "infinite stamina" keeps
# stamina-like values at their maximum.

const PANEL_KEY := KEY_F8
const SPEED_KEY := KEY_F7
const SPEEDS := [1.0, 1.5, 2.0, 3.0, 4.0, 6.0, 8.0, 10.0]
const ACCENT := Color(0.56, 0.64, 1.0)
const MUTED := Color(0.55, 0.57, 0.63)
const TEXT := Color(0.91, 0.92, 0.94)
const BG := Color(0.059, 0.067, 0.086)
const SIDE := Color(0.078, 0.09, 0.114)
const LINE := Color(0.145, 0.165, 0.204)
const MAX_ROWS := 250
const MAX_DICT := 200

const TIME_OWNER := "time|clock|calendar|date|day|world"
const TIME_VALUE := "clock|minute|hour|day|date|period|week|month|season|year|time"
const TIME_EXCLUDE := "max|speed|scale|cost|rate|elapsed|play_?time|session|timer|duration|unix|real|delta|tween|anim|demo|loop|start|end|limit"
const STAMINA_VALUE := "stamina|energy|vigor|vitality|endurance|resist|sp$|^_?ap$"
const MONEY_VALUE := "money|gold|coin|cash|funds|yen|currency"

# Category filter of the Values tab: [label, pattern on the original name].
const CATEGORIES := [
	["Todos", ""],
	["Tempo e dia", "time|clock|minute|hour|day|date|period|week|month|season|calendar"],
	["Personagem", "stamina|energy|hp|mp|health|param|stat|level|lv|exp|affection|love|trust|friend|luck|vital|str|charm|intel|lust|mana|resonance|heart|mood|rank|personality"],
	["Dinheiro e loja", "money|gold|coin|cash|price|cost|shop|purchase|buyback|stock|funds"],
	["Itens", "item|inventory|bag|stock|count"],
]

# Words of variable names shown in Portuguese.
const WORDS := {
	"of": "de",
	"time": "tempo", "clock": "relógio", "minutes": "minutos", "minute": "minuto", "hours": "horas", "hour": "hora",
	"day": "dia", "days": "dias", "date": "data", "number": "número", "period": "período", "week": "semana",
	"month": "mês", "season": "estação", "year": "ano", "stamina": "resistência", "max": "máximo", "money": "dinheiro",
	"gold": "ouro", "coin": "moedas", "coins": "moedas", "player": "jogador", "affection": "afeição", "love": "amor",
	"level": "nível", "lv": "nível", "exp": "experiência", "xp": "experiência", "hp": "vida", "health": "vida",
	"mp": "mana", "mana": "mana", "item": "item", "items": "itens", "count": "quantidade", "total": "total",
	"shop": "loja", "purchase": "compras", "buyback": "recompra", "play": "jogo", "seconds": "segundos",
	"character": "personagem", "characters": "personagens", "audio": "áudio", "volume": "volume", "save": "save",
	"scenario": "cenário", "battle": "batalha", "lust": "desejo", "trust": "confiança", "friendship": "amizade",
	"points": "pontos", "point": "ponto", "rank": "rank", "energy": "energia", "fatigue": "cansaço",
	"speed": "velocidade", "luck": "sorte", "vitality": "vitalidade", "strength": "força", "charm": "charme",
	"intelligence": "inteligência", "params": "parâmetros", "parameters": "parâmetros", "parameter": "parâmetro",
	"stats": "atributos", "stat": "atributo", "personality": "personalidade", "type": "tipo", "status": "estado",
	"effects": "efeitos", "effect": "efeito", "inventory": "inventário", "stock": "estoque", "flag": "flag",
	"flags": "flags", "counter": "contador", "counters": "contadores", "is": "é", "sleeping": "dormindo",
	"pending": "pendente", "current": "atual", "area": "área", "state": "estado", "heart": "coração",
	"hearts": "corações", "initial": "inicial", "loop": "volta", "date_day": "dia do mês", "elixir": "elixir",
	"resonance": "ressonância", "mood": "humor", "progress": "progresso", "score": "pontuação", "bonus": "bônus",
	"price": "preço", "cost": "custo", "night": "noite", "morning": "manhã", "fishing": "pesca",
}
# Parts of manager names that say nothing to a player.
const OWNER_NOISE := ["manager", "system", "state", "global", "globals", "data", "autoload", "singleton", "controller"]

var _panel: PanelContainer
var _tabs: TabContainer
var _list: VBoxContainer
var _search: LineEdit
var _category: OptionButton
var _show_all: CheckBox
var _count: Label
var _toast: Label
var _toast_left := 0.0
var _info: Label
var _subtitle: Label
var _money_box: SpinBox
var _speed_label: Label
var _rows := []           # [entry, control] of the rows on screen
var _live_left := 0.0
var _dragging := false

var _locks := {}          # entry id -> {"path", "prop", "keys", "value", "max_of"}
var _setters := {}        # entry id -> setter name or ""
var _turbo_index := 2
var _turbo_on := false
var _paused_before := false
var _window: Window       # native window for the panel; null where the OS has none
var _native := false
var _is_open := false
var _re_time_owner := RegEx.create_from_string("(?i)" + TIME_OWNER)
var _re_time_value := RegEx.create_from_string("(?i)" + TIME_VALUE)
var _re_time_exclude := RegEx.create_from_string("(?i)" + TIME_EXCLUDE)
var _re_stamina := RegEx.create_from_string("(?i)" + STAMINA_VALUE)
var _re_max := RegEx.create_from_string("(?i)max")
var _re_money := RegEx.create_from_string("(?i)" + MONEY_VALUE)
var _re_split := RegEx.create_from_string("[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\\d+|[^\\x00-\\x7f]+")

func _ready() -> void:
	layer = 120
	process_mode = Node.PROCESS_MODE_ALWAYS
	_build()
	_panel.visible = false
	_native = _can_use_window()
	_show_toast("Cheats OpenTranslator: F8 abre o painel, F7 acelera")
	print("[OpenTranslatorCheats] ready: F8 panel, F7 speed")
	if "--ot-cheats-selftest" in OS.get_cmdline_user_args():
		get_tree().create_timer(4.0, true, false, true).timeout.connect(_self_test)

# ---------------------------------------------------------------- names

func _words(name: String) -> Array:
	var found := []
	for part in name.replace("_", " ").replace("-", " ").split(" ", false):
		for match in _re_split.search_all(part):
			found.append(match.get_string())
	return found

func _friendly(name: String) -> String:
	var out := []
	for word in _words(name):
		var lower: String = word.to_lower()
		out.append(WORDS.get(lower, lower))
	var text := " ".join(out)
	return text.substr(0, 1).to_upper() + text.substr(1) if text != "" else name

func _owner_label(owner: String) -> String:
	var out := []
	for word in _words(owner):
		var lower: String = word.to_lower()
		if lower in OWNER_NOISE:
			continue
		out.append(WORDS.get(lower, lower))
	var text := " ".join(out)
	text = text.substr(0, 1).to_upper() + text.substr(1) if text != "" else owner
	return text + "  (" + owner + ")"

# ---------------------------------------------------------------- values

# The game's autoload singletons, as [name, node].
func _owners() -> Array:
	var found := []
	for property in ProjectSettings.get_property_list():
		var key: String = property.name
		if not key.begins_with("autoload/"):
			continue
		var singleton := key.trim_prefix("autoload/")
		if singleton.begins_with("OpenTranslator"):
			continue
		var node := get_tree().root.get_node_or_null(NodePath(singleton))
		if node:
			found.append([singleton, node])
	return found

# Script variables of a node: [prop, type].
func _values(node: Object) -> Array:
	var found := []
	for property in node.get_property_list():
		if not (property.usage & PROPERTY_USAGE_SCRIPT_VARIABLE):
			continue
		if property.type in [TYPE_INT, TYPE_FLOAT, TYPE_BOOL, TYPE_STRING, TYPE_DICTIONARY]:
			found.append([property.name, property.type])
	return found

func _is_editable(value) -> bool:
	return value is int or value is float or value is bool

# Every editable value of the managers, dictionaries included (two levels):
# {id, owner, node, prop, keys, label, raw, group}.
func _entries() -> Array:
	var found := []
	for owner_entry in _owners():
		var owner: String = owner_entry[0]
		var node: Node = owner_entry[1]
		var group := _owner_label(owner)
		for value in _values(node):
			var prop: String = value[0]
			var current = node.get(prop)
			if _is_editable(current):
				found.append(_entry(owner, node, prop, [], group))
			elif current is String and _re_time_value.search(prop) and not _re_time_exclude.search(prop):
				# Text time values (period "morning", weekday) are locked by the
				# freeze shortcut, so they are listed and editable too.
				found.append(_entry(owner, node, prop, [], group))
			elif current is Dictionary:
				var seen := 0
				for key in current:
					if seen >= MAX_DICT:
						break
					var inner = current[key]
					if _is_editable(inner):
						found.append(_entry(owner, node, prop, [key], group))
						seen += 1
					elif inner is Dictionary:
						for key2 in inner:
							if seen >= MAX_DICT:
								break
							if _is_editable(inner[key2]):
								found.append(_entry(owner, node, prop, [key, key2], group))
								seen += 1
	return found

func _entry(owner: String, node: Node, prop: String, keys: Array, group: String) -> Dictionary:
	var raw := owner + "." + prop
	var label := _friendly(prop)
	for key in keys:
		raw += "[" + str(key) + "]"
		label += " › " + _friendly(str(key))
	return {"id": raw, "owner": owner, "node": node, "prop": prop, "keys": keys, "label": label, "raw": raw, "group": group}

func _read(node: Object, prop: String, keys: Array):
	var value = node.get(prop)
	for key in keys:
		if not (value is Dictionary) or not value.has(key):
			return null
		value = value[key]
	return value

func _setter(node: Object, id: String, prop: String) -> String:
	if _setters.has(id):
		return _setters[id]
	var wanted := "set_" + prop.trim_prefix("_")
	var result := ""
	for method in node.get_method_list():
		if method.name == wanted and method.args.size() == 1:
			result = wanted
			break
	_setters[id] = result
	return result

# Writes a value through the game's own setter when it has one (its screens
# listen to the setter's signal), straight into the variable otherwise, or
# into the dictionary entry.
func _write(node: Object, id: String, prop: String, keys: Array, value) -> void:
	if keys.is_empty():
		var setter := _setter(node, id, prop)
		if setter != "":
			node.call(setter, value)
		if node.get(prop) != value:
			node.set(prop, value)
		return
	var holder = node.get(prop)
	for i in range(keys.size() - 1):
		if not (holder is Dictionary) or not holder.has(keys[i]):
			return
		holder = holder[keys[i]]
	if holder is Dictionary:
		holder[keys[-1]] = value

func _lock(id: String, node: Node, prop: String, keys: Array, value, max_of := "") -> void:
	_locks[id] = {"path": node.get_path(), "prop": prop, "keys": keys, "value": value, "max_of": max_of}

func _process(delta: float) -> void:
	for id in _locks.keys():
		var lock: Dictionary = _locks[id]
		var node := get_node_or_null(lock.path)
		if node == null:
			continue
		var wanted = lock.value
		if lock.max_of != "":
			wanted = node.get(lock.max_of)
		if wanted != null and _read(node, lock.prop, lock.keys) != wanted:
			_write(node, id, lock.prop, lock.keys, wanted)
	if _toast_left > 0.0:
		_toast_left -= delta
		if _toast_left <= 0.0:
			_toast.visible = false
	if _is_open:
		_live_left -= delta
		if _live_left <= 0.0:
			_live_left = 0.5
			_update_live()

# Shows values the game changed meanwhile, except the one being edited.
func _update_live() -> void:
	var focused := _panel.get_viewport().gui_get_focus_owner()
	for pair in _rows:
		var entry: Dictionary = pair[0]
		var control: Control = pair[1]
		if not is_instance_valid(control) or not is_instance_valid(entry.node):
			continue
		var value = _read(entry.node, entry.prop, entry.keys)
		if control is SpinBox:
			if focused != control.get_line_edit() and value != null and control.value != float(value):
				control.set_value_no_signal(float(value))
		elif control is CheckBox and value != null:
			control.set_pressed_no_signal(bool(value))
		elif control is LineEdit and focused != control and value != null and control.text != str(value):
			control.text = str(value)

# ---------------------------------------------------------------- shortcuts

func _freeze_time(on: bool) -> void:
	var names := []
	var owners := _owners()
	# Only the game's time managers when it has any; other managers keep
	# their own "last day" records untouched.
	var time_owners := owners.filter(func(entry): return _re_time_owner.search(entry[0]) != null)
	for owner_entry in (time_owners if time_owners.size() else owners):
		var owner: String = owner_entry[0]
		var node: Node = owner_entry[1]
		for value in _values(node):
			var prop: String = value[0]
			if value[1] in [TYPE_BOOL, TYPE_DICTIONARY] or not _re_time_value.search(prop) or _re_time_exclude.search(prop):
				continue
			var id := owner + "." + prop
			if on:
				_lock(id, node, prop, [], node.get(prop))
			else:
				_locks.erase(id)
			names.append(_friendly(prop))
	_info.text = ("Travados: " + ", ".join(names)) if on and names.size() else ("Nenhum valor de tempo encontrado." if on else "")
	_show_toast("Dia e horário " + ("congelados" if on else "liberados"))
	_refresh_rows()

func _infinite_stamina(on: bool) -> void:
	var names := []
	for owner_entry in _owners():
		var owner: String = owner_entry[0]
		var node: Node = owner_entry[1]
		var all := _values(node)
		for value in all:
			var prop: String = value[0]
			if value[1] not in [TYPE_INT, TYPE_FLOAT] or not _re_stamina.search(prop) or _re_max.search(prop):
				continue
			var max_of := ""
			for other in all:
				var candidate: String = other[0]
				if candidate != prop and _re_max.search(candidate) and candidate.to_lower().contains(prop.trim_prefix("_").to_lower()):
					max_of = candidate
					break
			var id := owner + "." + prop
			if on:
				_lock(id, node, prop, [], node.get(prop), max_of)
			else:
				_locks.erase(id)
			names.append(_friendly(prop))
	_info.text = ("Sempre no máximo: " + ", ".join(names)) if on and names.size() else ("Nenhum valor de resistência encontrado." if on else "")
	_show_toast("Resistência infinita " + ("ligada" if on else "desligada"))
	_refresh_rows()

func _set_money() -> void:
	var count := 0
	for owner_entry in _owners():
		for value in _values(owner_entry[1]):
			if value[1] == TYPE_INT and _re_money.search(value[0]) and not _re_max.search(value[0]):
				_write(owner_entry[1], owner_entry[0] + "." + value[0], value[0], [], int(_money_box.value))
				count += 1
	_show_toast("Dinheiro alterado" if count else "Nenhum valor de dinheiro encontrado")
	_refresh_rows()

func _set_speed(speed: float) -> void:
	Engine.time_scale = speed
	_turbo_on = speed > 1.0
	_speed_label.text = "Velocidade atual: x" + str(speed)
	_show_toast("Velocidade x" + str(speed))

# ---------------------------------------------------------------- input

func _input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	if event.keycode == PANEL_KEY:
		_toggle()
		get_viewport().set_input_as_handled()
	elif event.keycode == KEY_ESCAPE and _is_open and _window == null:
		_toggle()
		get_viewport().set_input_as_handled()
	elif event.keycode == SPEED_KEY:
		_speed_key(event.shift_pressed)
		get_viewport().set_input_as_handled()

# Keys pressed while the panel window has the focus.
func _on_window_input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	if event.keycode == PANEL_KEY or event.keycode == KEY_ESCAPE:
		_close()
		_window.set_input_as_handled()
	elif event.keycode == SPEED_KEY:
		_speed_key(event.shift_pressed)
		_window.set_input_as_handled()

func _speed_key(shift: bool) -> void:
	if shift:
		_turbo_index = _turbo_index + 1 if _turbo_index + 1 < SPEEDS.size() else 1
		if _turbo_on:
			_set_speed(SPEEDS[_turbo_index])
		else:
			_show_toast("Velocidade rápida: x" + str(SPEEDS[_turbo_index]))
	else:
		_set_speed(1.0 if _turbo_on else SPEEDS[_turbo_index])

# A native window keeps the game running and its input apart (Godot 4.1+ on desktop).
func _can_use_window() -> bool:
	if not DisplayServer.has_feature(DisplayServer.FEATURE_SUBWINDOWS):
		return false
	var probe := Window.new()
	var ok := "force_native" in probe
	probe.free()
	return ok

func _toggle() -> void:
	if _is_open:
		_close()
	else:
		_open()

func _open() -> void:
	_is_open = true
	if _native and _window == null:
		_window = Window.new()
		_window.visible = false
		_window.title = "Cheats · OpenTranslator"
		_window.set("force_native", true)
		_window.transient = false
		_window.exclusive = false
		_window.min_size = Vector2i(640, 440)
		_window.size = Vector2i(940, 680)
		_window.process_mode = Node.PROCESS_MODE_ALWAYS
		_window.close_requested.connect(_close)
		_window.window_input.connect(_on_window_input)
		remove_child(_panel)
		_window.add_child(_panel)
		_panel.add_theme_stylebox_override("panel", _style(BG, 0, 18))
		_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		add_child(_window)
	_panel.visible = true
	if _window:
		_window.position = DisplayServer.window_get_position() + Vector2i(40, 40)
		_window.show()
		_window.grab_focus()
	else:
		# Without native windows the panel covers the game, which pauses meanwhile.
		_paused_before = get_tree().paused
		get_tree().paused = true
		var screen := get_viewport().get_visible_rect().size
		_panel.size = Vector2(min(900.0, screen.x - 40.0), min(620.0, screen.y - 40.0))
		_panel.position = Vector2(max(0.0, (screen.x - _panel.size.x) / 2.0), max(0.0, (screen.y - _panel.size.y) / 2.0))
	_subtitle.text = ("O jogo continua rodando  ·  " if _window else "") + "F8 fecha  ·  F7 velocidade"
	_refresh_rows()
	if _tabs.current_tab == 1:
		_search.grab_focus()

func _close() -> void:
	if not _is_open:
		return
	_is_open = false
	var focused := _panel.get_viewport().gui_get_focus_owner()
	if focused:
		focused.release_focus()
	if _window:
		_window.hide()
	else:
		_panel.visible = false
		get_tree().paused = _paused_before

# ---------------------------------------------------------------- interface

func _show_toast(text: String) -> void:
	_toast.text = text
	_toast.visible = true
	_toast_left = 2.5

func _style(color: Color, radius := 8, margin := 14) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = color
	box.set_corner_radius_all(radius)
	box.content_margin_left = margin
	box.content_margin_right = margin
	box.content_margin_top = margin * 0.7
	box.content_margin_bottom = margin * 0.7
	return box

# Flat box with an optional 1 px border.
func _box(color: Color, radius := 8, margin := 12, border := Color(0, 0, 0, 0)) -> StyleBoxFlat:
	var box := _style(color, radius, margin)
	if border.a > 0.0:
		box.border_color = border
		box.set_border_width_all(1)
	return box

func _make_theme() -> Theme:
	var theme := Theme.new()
	theme.default_font_size = 15
	var normal := _box(Color(0.12, 0.137, 0.173), 8, 12, Color(0.18, 0.2, 0.25))
	var hover := _box(Color(0.153, 0.173, 0.216), 8, 12, Color(0.23, 0.26, 0.31))
	var pressed := _box(Color(ACCENT, 0.22), 8, 12, ACCENT)
	for kind in ["Button", "OptionButton", "CheckBox", "CheckButton"]:
		theme.set_color("font_color", kind, TEXT)
		theme.set_color("font_hover_color", kind, Color.WHITE)
		theme.set_color("font_pressed_color", kind, Color.WHITE)
	for kind in ["Button", "OptionButton"]:
		theme.set_stylebox("normal", kind, normal)
		theme.set_stylebox("hover", kind, hover)
		theme.set_stylebox("pressed", kind, pressed)
		theme.set_stylebox("focus", kind, StyleBoxEmpty.new())
	var field := _box(Color(0.043, 0.05, 0.067), 8, 10, Color(0.17, 0.19, 0.235))
	theme.set_stylebox("normal", "LineEdit", field)
	theme.set_stylebox("focus", "LineEdit", _box(Color(0.043, 0.05, 0.067), 8, 10, ACCENT))
	theme.set_color("font_color", "LineEdit", TEXT)
	theme.set_color("font_placeholder_color", "LineEdit", MUTED)
	theme.set_stylebox("panel", "TabContainer", _box(SIDE, 10, 16, LINE))
	theme.set_stylebox("tab_selected", "TabContainer", _box(Color(ACCENT, 0.18), 8, 14, ACCENT))
	theme.set_stylebox("tab_hovered", "TabContainer", _box(Color(0.12, 0.137, 0.173), 8, 14))
	theme.set_stylebox("tab_unselected", "TabContainer", _box(Color(0, 0, 0, 0), 8, 14))
	theme.set_color("font_selected_color", "TabContainer", Color.WHITE)
	theme.set_color("font_hovered_color", "TabContainer", TEXT)
	theme.set_color("font_unselected_color", "TabContainer", MUTED)
	theme.set_color("font_color", "Label", TEXT)
	return theme

func _label(text: String, size := 15, color := Color(0.92, 0.93, 0.95)) -> Label:
	var label := Label.new()
	label.text = text
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", color)
	return label

func _build() -> void:
	_toast = _label("", 15)
	_toast.add_theme_stylebox_override("normal", _style(Color(0.08, 0.08, 0.1, 0.92), 6, 10))
	_toast.position = Vector2(16, 16)
	add_child(_toast)

	_panel = PanelContainer.new()
	_panel.theme = _make_theme()
	_panel.add_theme_stylebox_override("panel", _style(BG, 12, 18))
	_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_panel)

	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 10)
	_panel.add_child(column)

	var header := HBoxContainer.new()
	header.mouse_filter = Control.MOUSE_FILTER_STOP
	header.gui_input.connect(_on_header_input)
	header.add_theme_constant_override("separation", 12)
	var logo := _label("OT", 14, BG)
	logo.custom_minimum_size = Vector2(34, 34)
	logo.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	logo.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	logo.add_theme_stylebox_override("normal", _box(ACCENT, 9, 0))
	logo.mouse_filter = Control.MOUSE_FILTER_PASS
	header.add_child(logo)
	var titles := VBoxContainer.new()
	titles.add_theme_constant_override("separation", 0)
	titles.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	titles.mouse_filter = Control.MOUSE_FILTER_PASS
	var heading := _label("Cheats", 18, TEXT)
	heading.mouse_filter = Control.MOUSE_FILTER_PASS
	titles.add_child(heading)
	_subtitle = _label("F8 fecha  ·  F7 velocidade", 13, MUTED)
	_subtitle.mouse_filter = Control.MOUSE_FILTER_PASS
	titles.add_child(_subtitle)
	header.add_child(titles)
	var close := Button.new()
	close.text = "Fechar"
	close.pressed.connect(_close)
	header.add_child(close)
	column.add_child(header)

	_tabs = TabContainer.new()
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.tab_changed.connect(_on_tab_changed)
	column.add_child(_tabs)
	_tabs.add_child(_build_shortcuts())
	_tabs.add_child(_build_values())
	_tabs.add_child(_build_speed())

# Dragging the header moves the panel.
func _on_header_input(event: InputEvent) -> void:
	if _window:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_dragging = event.pressed
	elif event is InputEventMouseMotion and _dragging:
		_panel.position += event.relative

func _on_tab_changed(tab: int) -> void:
	if tab == 1:
		_refresh_rows()
		_search.grab_focus()

func _build_shortcuts() -> Control:
	var box := VBoxContainer.new()
	box.name = "Atalhos"
	box.add_theme_constant_override("separation", 12)
	var freeze := CheckButton.new()
	freeze.text = "Congelar dia e horário (ações não passam o tempo)"
	freeze.toggled.connect(_freeze_time)
	box.add_child(freeze)
	var stamina := CheckButton.new()
	stamina.text = "Resistência infinita (sempre no máximo)"
	stamina.toggled.connect(_infinite_stamina)
	box.add_child(stamina)
	var money := HBoxContainer.new()
	money.add_child(_label("Dinheiro"))
	_money_box = SpinBox.new()
	_money_box.max_value = 99999999
	_money_box.value = 99999
	_money_box.custom_minimum_size = Vector2(160, 0)
	money.add_child(_money_box)
	var apply := Button.new()
	apply.text = "Aplicar"
	apply.pressed.connect(_set_money)
	money.add_child(apply)
	box.add_child(money)
	_info = _label("", 14, MUTED)
	_info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_info)
	var hint := _label("Os valores travados voltam ao valor escolhido a cada quadro. Nada é gravado nos saves: ao fechar o jogo, tudo volta ao normal. Na aba Valores dá para pesquisar, editar ou travar qualquer número do jogo.", 13, MUTED)
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(hint)
	return box

func _build_values() -> Control:
	var box := VBoxContainer.new()
	box.name = "Valores"
	box.add_theme_constant_override("separation", 8)
	var bar := HBoxContainer.new()
	_search = LineEdit.new()
	_search.placeholder_text = "Pesquisar: dia, dinheiro, resistência, afeição, stamina..."
	_search.clear_button_enabled = true
	_search.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_search.text_changed.connect(_on_filter_changed)
	bar.add_child(_search)
	_category = OptionButton.new()
	for category in CATEGORIES:
		_category.add_item(category[0])
	_category.item_selected.connect(_on_filter_changed)
	bar.add_child(_category)
	box.add_child(bar)
	var options := HBoxContainer.new()
	_show_all = CheckBox.new()
	_show_all.text = "Mostrar também liga/desliga internos"
	_show_all.toggled.connect(_on_filter_changed)
	options.add_child(_show_all)
	_count = _label("", 13, MUTED)
	_count.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_count.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	options.add_child(_count)
	box.add_child(options)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	box.add_child(scroll)
	_list = VBoxContainer.new()
	_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_list.add_theme_constant_override("separation", 4)
	scroll.add_child(_list)
	return box

func _build_speed() -> Control:
	var box := VBoxContainer.new()
	box.name = "Velocidade"
	box.add_theme_constant_override("separation", 12)
	_speed_label = _label("Velocidade atual: x1")
	box.add_child(_speed_label)
	var row := HBoxContainer.new()
	for speed in SPEEDS:
		var button := Button.new()
		button.text = "x" + str(speed)
		button.pressed.connect(_set_speed.bind(speed))
		row.add_child(button)
	box.add_child(row)
	var hint := _label("F7 liga e desliga a velocidade rápida em qualquer parte do jogo; Shift+F7 troca a velocidade rápida.", 13, MUTED)
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(hint)
	return box

func _on_filter_changed(_value = null) -> void:
	_refresh_rows()

func _matches(entry: Dictionary, words: Array, pattern: RegEx) -> bool:
	var haystack: String = (entry.label + " " + entry.raw + " " + entry.group).to_lower()
	for word in words:
		if not haystack.contains(word):
			return false
	if pattern == null:
		return true
	# "Tempo e dia" lists at least everything the "freeze day and time" shortcut locks.
	if CATEGORIES[_category.selected][0] == "Tempo e dia" and _is_time_value(entry):
		return true
	return pattern.search(entry.raw) != null

func _is_time_value(entry: Dictionary) -> bool:
	var prop: String = entry.prop if entry.keys.is_empty() else str(entry.keys[-1])
	return _re_time_value.search(prop) != null and _re_time_exclude.search(prop) == null

func _refresh_rows() -> void:
	if _list == null or not _panel.visible:
		return
	for child in _list.get_children():
		child.queue_free()
	_rows.clear()
	var words := Array(_search.text.strip_edges().to_lower().split(" ", false))
	var pattern: RegEx = null
	var category: String = CATEGORIES[_category.selected][1]
	if category != "":
		pattern = RegEx.create_from_string("(?i)" + category)
	var total := 0
	var shown := 0
	var last_group := ""
	for entry in _entries():
		var value = _read(entry.node, entry.prop, entry.keys)
		if value is bool and not _show_all.button_pressed and not _locks.has(entry.id):
			continue
		if not _matches(entry, words, pattern):
			continue
		total += 1
		if shown >= MAX_ROWS:
			continue
		if entry.group != last_group:
			last_group = entry.group
			var title := _label(entry.group, 15, ACCENT)
			_list.add_child(title)
		_list.add_child(_row(entry, value, shown))
		shown += 1
	if total == 0:
		_list.add_child(_label("Nada encontrado. Tente outra palavra (em português ou inglês) ou a categoria Todos.", 14, MUTED))
	_count.text = (str(total) + (" valor" if total == 1 else " valores")) if total <= shown else ("mostrando " + str(shown) + " de " + str(total) + ": refine a pesquisa")

func _row(entry: Dictionary, value, index: int) -> Control:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.035 if index % 2 == 0 else 0.0), 6, 8))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	panel.add_child(row)
	var names := VBoxContainer.new()
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	names.add_theme_constant_override("separation", 0)
	var caption := _label(entry.label, 15)
	caption.clip_text = true
	names.add_child(caption)
	var raw := _label(entry.raw, 11, MUTED)
	raw.clip_text = true
	names.add_child(raw)
	row.add_child(names)
	var control: Control
	if value is bool:
		var check := CheckBox.new()
		check.text = "ligado"
		check.button_pressed = value
		check.toggled.connect(_on_value.bind(entry))
		control = check
	elif value is String:
		var text := LineEdit.new()
		text.text = value
		text.custom_minimum_size = Vector2(150, 0)
		text.text_submitted.connect(_on_value.bind(entry))
		control = text
	else:
		var spin := SpinBox.new()
		spin.allow_greater = true
		spin.allow_lesser = true
		spin.step = 1.0 if value is int else 0.01
		spin.value = float(value)
		spin.custom_minimum_size = Vector2(150, 0)
		spin.value_changed.connect(_on_value.bind(entry))
		control = spin
	row.add_child(control)
	var lock := CheckButton.new()
	lock.text = "Travar"
	lock.button_pressed = _locks.has(entry.id)
	lock.toggled.connect(_on_lock.bind(entry))
	row.add_child(lock)
	_rows.append([entry, control])
	return panel

func _on_value(input, entry: Dictionary) -> void:
	var current = _read(entry.node, entry.prop, entry.keys)
	var value = input
	if current is int:
		value = int(input)
	elif current is bool:
		value = bool(input)
	elif current is String:
		value = str(input)
	_write(entry.node, entry.id, entry.prop, entry.keys, value)
	if _locks.has(entry.id):
		_locks[entry.id].value = value

func _on_lock(on: bool, entry: Dictionary) -> void:
	if on:
		_lock(entry.id, entry.node, entry.prop, entry.keys, _read(entry.node, entry.prop, entry.keys))
	else:
		_locks.erase(entry.id)

# ---------------------------------------------------------------- self-test

# Started with `-- --ot-cheats-selftest`: exercises the panel inside the real
# game and quits. Prints only names and numbers.
func _self_test() -> void:
	_toggle()
	await get_tree().process_frame
	print("[OpenTranslatorCheats] mode: ", ("janela nativa" if not _window.is_embedded() else "janela embutida") if _window else "sobreposto", " paused: ", get_tree().paused)
	_freeze_time(true)
	print("[OpenTranslatorCheats] freeze: ", _info.text)
	_infinite_stamina(true)
	print("[OpenTranslatorCheats] stamina: ", _info.text)
	_tabs.current_tab = 1
	await get_tree().process_frame
	print("[OpenTranslatorCheats] all: ", _count.text, " entries: ", _entries().size())
	# Typing reaches the search field.
	_search.grab_focus()
	for letter in ["d", "i", "a"]:
		var key := InputEventKey.new()
		key.keycode = OS.find_keycode_from_string(letter.to_upper())
		key.unicode = letter.unicode_at(0)
		key.pressed = true
		var release := key.duplicate()
		release.pressed = false
		# Keys typed in the panel window reach that window, not the game.
		if _window:
			_window.push_input(key)
			_window.push_input(release)
		else:
			Input.parse_input_event(key)
			Input.parse_input_event(release)
		await get_tree().process_frame
	await get_tree().process_frame
	print("[OpenTranslatorCheats] typed: '", _search.text, "' -> ", _count.text)
	for search in ["stamina", "resistência", "dinheiro", "afeição", "parâmetros"]:
		_search.text = search
		_refresh_rows()
		print("[OpenTranslatorCheats] search ", search, " -> ", _count.text)
	_search.text = ""
	_category.select(1)
	_refresh_rows()
	print("[OpenTranslatorCheats] category Tempo -> ", _count.text)
	_category.select(0)
	_toggle()
	var restored := 0
	var changed := 0
	for id in _locks:
		var lock: Dictionary = _locks[id]
		var node := get_node_or_null(lock.path)
		var value = _read(node, lock.prop, lock.keys) if node else null
		if value is int or value is float:
			_write(node, id + "#", lock.prop, lock.keys, value - 3)
			changed += 1
	await get_tree().process_frame
	await get_tree().process_frame
	for id in _locks:
		var lock: Dictionary = _locks[id]
		var node := get_node_or_null(lock.path)
		var wanted = node.get(lock.max_of) if lock.max_of != "" else lock.value
		var value = _read(node, lock.prop, lock.keys) if node else null
		if (value is int or value is float) and value == wanted:
			restored += 1
	print("[OpenTranslatorCheats] locks restored: ", restored, "/", changed)
	_set_speed(2.0)
	print("[OpenTranslatorCheats] time_scale: ", Engine.time_scale)
	print("[OpenTranslatorCheats] selftest done")
	get_tree().quit()
