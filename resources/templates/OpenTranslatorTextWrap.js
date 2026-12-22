/* OpenTranslator: pixel-measured dialogue wrapping for RPG Maker MV/MZ. */
(function () {
    "use strict";
    if (typeof Window_Message !== "function") return;
    var proto = Window_Message.prototype;
    if (proto._openTranslatorPixelWrap) return;
    var original = proto.processCharacter;
    var hasEngineFlush = typeof Window_Base === "function" && typeof Window_Base.prototype.flushTextState === "function";
    if (typeof original !== "function") return;
    Object.defineProperty(proto, "_openTranslatorPixelWrap", { value: true });
    proto.processCharacter = function (state) {
        if (state && state.text && this.contents && !state.rtl) {
            var character = state.text.charAt(state.index);
            if (character && character.charCodeAt(0) >= 32 && !/\s/.test(character)) {
                var buffered = typeof state.buffer === "string" ? state.buffer : "";
                var position = state.x + (buffered ? this.textWidth(buffered) : 0);
                var left = typeof state.startX === "number" ? state.startX : 0;
                var width = this.contents.width;
                var preceding = state.index ? state.text.charAt(state.index - 1) : "";
                var boundary = !preceding || /[\s\]]/.test(preceding);
                var nextWord = state.text.slice(state.index).match(/^[^\s\x1b]+/);
                var needed = this.textWidth(boundary && nextWord ? nextWord[0] : character);
                // Very long words still wrap at character boundaries.
                if (needed > width - left) needed = this.textWidth(character);
                if (position > left && position + needed > width) {
                    // Only RPG Maker MZ buffers text (state.buffer) and has its
                    // own Window_Base.flushTextState. On MV a plugin may still
                    // define a flushTextState that forwards to the missing MZ
                    // one (MPP_MessageEX: "Cannot read property 'apply' of
                    // undefined"), so it is called only where the engine has it.
                    if (hasEngineFlush && typeof this.flushTextState === "function") this.flushTextState(state);
                    this.processNewLine(state);
                    // A new message page must wait without consuming its first character.
                    if (this.pause) return;
                }
            }
        }
        return original.call(this, state);
    };
})();

// Names the game looks up by their text (items, weapons, armors, skills) keep
// their original "name"; OpenTranslator stores the translation in
// "otDisplayName". Menus, shops and equipment draw the translation, while the
// game's own lookups still see the original name.
(function () {
    "use strict";
    if (typeof Window_Base === "undefined") return;
    var proto = Window_Base.prototype;
    if (proto._openTranslatorDisplayNames || typeof proto.drawItemName !== "function") return;
    Object.defineProperty(proto, "_openTranslatorDisplayNames", { value: true });
    var drawItemName = proto.drawItemName;
    proto.drawItemName = function (item, x, y, width) {
        if (!item || typeof item.otDisplayName !== "string" || !item.otDisplayName) {
            return drawItemName.apply(this, arguments);
        }
        var name = item.name;
        item.name = item.otDisplayName;
        try { return drawItemName.apply(this, arguments); } finally { item.name = name; }
    };
})();
