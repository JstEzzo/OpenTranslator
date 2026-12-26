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

// Descriptions, help and profiles: the engine draws them in a window of fixed
// size and never breaks a line, so a longer translation was cut. The lines are
// broken at the spaces and, when that is still too tall, the letters shrink.
// A text that already fits is drawn by the engine exactly as before.
(function () {
    "use strict";
    if (typeof Window_Help !== "function" || typeof Window_Base !== "function") return;
    if (typeof Window_Help.prototype.drawTextEx !== "function" || Window_Base.prototype._openTranslatorFit) return;
    Object.defineProperty(Window_Base.prototype, "_openTranslatorFit", { value: true });
    var STEP = 2, SMALLEST = 0.6;
    // A code of the engine or of a plugin, a run of spaces, a line break or one letter.
    var PIECE = /\x1b(?:[$.|^!><{}\\]|[A-Za-z]+(?:\[[^\]]*\]|<[^>]*>)?)|\n|[^\S\n]+|[^\s\x1b]+|\x1b/g;
    // Languages without spaces break between any two letters.
    var WIDE = /[\u3000-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/;

    function iconWidth() {
        if (typeof ImageManager === "object" && ImageManager && ImageManager.iconWidth) return ImageManager.iconWidth + 4;
        return (Window_Base._iconWidth || 32) + 4;
    }
    // Lays the text out with letters of `size`: the lines, and how much room they take.
    function layOut(win, text, size, width) {
        var spacing = Math.max(0, win.lineHeight() - win._otBaseSize), now = size;
        var out = "", x = 0, tallest = size, height = 0, widest = 0, space = "", spaceWidth = 0, whole = true;
        function measure(value) { win.contents.fontSize = now; return win.textWidth(value); }
        function newLine() {
            widest = Math.max(widest, x);
            height += tallest + spacing;
            out += "\n"; x = 0; tallest = now; space = ""; spaceWidth = 0;
        }
        function put(value) {
            var wide = measure(value);
            if (x > 0 && x + spaceWidth + wide > width) newLine();
            else { out += space; x += spaceWidth; }
            space = ""; spaceWidth = 0;
            if (x === 0 && wide > width && value.length > 1) whole = false;
            out += value; x += wide;
        }
        (text.match(PIECE) || []).forEach(function (piece) {
            if (piece === "\n") return newLine();
            if (piece.charAt(0) === "\x1b") {
                if (/^\x1bI\[/i.test(piece)) {
                    var icon = iconWidth();
                    if (x > 0 && x + spaceWidth + icon > width) newLine();
                    out += space; x += spaceWidth + icon; space = ""; spaceWidth = 0;
                } else if (piece === "\x1b{" && now <= 96) now += 12;
                else if (piece === "\x1b}" && now >= 24) now -= 12;
                tallest = Math.max(tallest, now);
                out += piece;
                return;
            }
            if (/^\s/.test(piece)) {
                if (!x) { out += piece; x += measure(piece); } else { space = piece; spaceWidth = measure(piece); }
                return;
            }
            if (WIDE.test(piece)) piece.split("").forEach(put); else put(piece);
        });
        widest = Math.max(widest, x);
        return { text: out, height: height + tallest + spacing, fits: whole && widest <= width };
    }

    function fitted(win, draw, text, x, y, args) {
        var contents = win.contents, value = String(text === undefined || text === null ? "" : text);
        // Another plugin may break the lines by itself.
        if (!value || !contents || win._wordWrap || /<wordwrap>/i.test(value)) return draw.apply(win, args);
        var before = contents.fontSize, converted = win.convertEscapeCharacters(value), best = null, plain = null, size;
        var width = contents.width - x, height = contents.height - y;
        win.resetFontSettings();
        var base = contents.fontSize;
        win._otBaseSize = base;
        plain = layOut(win, converted, base, Infinity);
        // Drawn on one line by the engine, whatever the width.
        var lines = converted.split("\n").map(function (line) { return layOut(win, line, base, width); });
        var fits = plain.height <= height && lines.every(function (line) { return line.fits && line.text.indexOf("\n") < 0; });
        if (!fits && width > 0 && height > 0) {
            for (size = base; size >= Math.max(10, base * SMALLEST); size -= STEP) {
                best = layOut(win, converted, size, width);
                best.size = size;
                if (best.fits && best.height <= height) break;
            }
        }
        contents.fontSize = before;
        var report = typeof window === "object" && window.OpenTranslatorScreen;
        if (report) report.checked(value, !best || (best.fits && best.height <= height) ? null : "cut", 0);
        if (!best) return draw.apply(win, args);

        // The engine converts the text and resets the letters while it draws:
        // for this one drawing it receives the lines and the size chosen above.
        var ownConvert = Object.getOwnPropertyDescriptor(win, "convertEscapeCharacters");
        var ownReset = Object.getOwnPropertyDescriptor(win, "resetFontSettings");
        var convert = win.convertEscapeCharacters, reset = win.resetFontSettings;
        function giveBack(name, own) { if (own) Object.defineProperty(win, name, own); else delete win[name]; }
        win.convertEscapeCharacters = function (asked) { return asked === text ? best.text : convert.apply(this, arguments); };
        win.resetFontSettings = function () { reset.apply(this, arguments); this.contents.fontSize = best.size; };
        contents.fontSize = best.size;
        try { return draw.apply(win, args); }
        finally {
            giveBack("convertEscapeCharacters", ownConvert);
            giveBack("resetFontSettings", ownReset);
            contents.fontSize = before;
        }
    }

    var drawHelp = Window_Help.prototype.drawTextEx;
    Window_Help.prototype.drawTextEx = function (text, x, y) { return fitted(this, drawHelp, text, x, y, arguments); };

    // RPG Maker MV draws the profile inside the status window (MZ uses a help window).
    if (typeof Window_Status === "function" && typeof Window_Status.prototype.drawProfile === "function") {
        var drawProfile = Window_Status.prototype.drawProfile, drawStatus = Window_Status.prototype.drawTextEx;
        Window_Status.prototype.drawProfile = function () {
            this._otProfile = true;
            try { return drawProfile.apply(this, arguments); } finally { this._otProfile = false; }
        };
        Window_Status.prototype.drawTextEx = function (text, x, y) {
            return this._otProfile ? fitted(this, drawStatus, text, x, y, arguments) : drawStatus.apply(this, arguments);
        };
    }
})();
