# Line review and editor limits

`src/core/quality/lineReview.js` and the "Review and correct lines" dialog list the lines of the last translation with the original, the translation and the reason a line is pending. A correction that loses a game code is refused; an accepted one is written with a backup, without calling a translation service. The list appears only after the game has been translated once with a version that records it.

There is no bulk editor, undo/redo history or keyboard-shortcut set. The former data model `translationEditorCore.js`, described by older plans, was removed. Checks: `tests/unit/quality/lineReview.test.js`, on synthetic games only.
