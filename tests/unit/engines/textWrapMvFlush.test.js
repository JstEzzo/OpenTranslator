'use strict';
// Audit 2026-12-15: on an RPG Maker MV game with MPP_MessageEX the wrap
// plugin crashed at the first wrapped line: "Cannot read property 'apply'
// of undefined". It called flushTextState, which MV does not have; the
// plugin's own flushTextState forwards to the missing MZ function.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorTextWrap.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (error) { fail++; console.log('  FAIL', name, '\n       ', error.message); }
}

// A tiny window: 10 px per character, 100 px wide.
function engine(mz) {
  function Window_Base() {}
  if (mz) Window_Base.prototype.flushTextState = function () { this.flushed = (this.flushed || 0) + 1; };
  function Window_Message() {}
  Window_Message.prototype = Object.create(Window_Base.prototype);
  Window_Message.prototype.textWidth = text => String(text).length * 10;
  Window_Message.prototype.processNewLine = function (state) { state.x = 0; this.lines = (this.lines || 0) + 1; };
  Window_Message.prototype.processCharacter = function (state) { state.x += 10; state.index++; };
  // As MPP_MessageEX does: its flushTextState forwards to the base one.
  Window_Message.prototype.flushTextState = function () {
    return Object.getPrototypeOf(Window_Message.prototype).flushTextState.apply(this, arguments);
  };
  const context = { Window_Base, Window_Message };
  vm.runInNewContext(source, context);
  return context;
}
function run(context) {
  const win = new context.Window_Message();
  win.contents = { width: 100 };
  const state = { text: 'aaaa bbbb cccc dddd', index: 0, x: 0, startX: 0 };
  while (state.index < state.text.length) win.processCharacter(state);
  return win;
}

check('MV: a long line wraps without calling the missing flushTextState', () => {
  const win = run(engine(false));
  assert.ok(win.lines >= 1, 'wrapped');
  assert.ok(!win.flushed);
});
check('MZ: the buffered text is flushed before the new line', () => {
  const win = run(engine(true));
  assert.ok(win.lines >= 1, 'wrapped');
  assert.ok(win.flushed >= 1, 'flushed');
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
