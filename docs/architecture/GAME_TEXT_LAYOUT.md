# Fonts and text layout in games

## Fonts

Keep the game's original font when it contains the required glyphs and renders correctly. Unicode character classification, a font filename, and a recommendation are not proof of actual glyph coverage or successful font installation in a game.

The application uses UI font resources under `ui/NotoSans` as applicable. Game font patches are engine-specific. Noto Sans Regular is not a universal font for every script; CJK, Arabic, fallback chains, shaping, and engine import settings need separate checks.

Record the exact font, license, engine version, locale, fallback configuration, and visual result. Application text-size preferences change the OpenTranslator interface, not all game text.

## Layout

Translation can change text length and wrapping. Character-count heuristics can identify risks but do not prove that text fits the actual rendered game window.

Separate textual validation, wrap/shrink recommendations, and an engine-specific font/layout change. Preserve variables, escape sequences, rich-text tags, newlines, and bidirectional text requirements. Glyph shaping and pixel layout require runtime/visual testing.

Claims about expansion percentages, automatic TMP resizing, or RenPy GUI changes need a source or reproducible implementation test. Validate long menus, dialogue, choices, dynamic values, and supported display sizes in the specific game.

## RPG Maker MV/MZ dialogue

The structured extractor joins consecutive dialogue commands into one message for translation. Application preserves the original command count, positions and event logic. A backed-up plugin measures rendered words and wraps dialogue within the message window. It applies only to the standard message window; custom plugin windows, image text and dynamically generated dialogue require separate verification.

Quality checks reject leaked markers, repeated model output and damaged placeholders before application. A translated file count is not proof that an entire game is translated or playable.
