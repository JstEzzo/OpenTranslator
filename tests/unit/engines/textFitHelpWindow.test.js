'use strict';
// Longer translations were cut in the windows of descriptions, help and
// profiles. Two invented engines with the drawing order of MV and of MZ.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorTextWrap.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
}

// A letter is half its size wide. BASE + 8 is the height of a line.
function engine({ mz = false, width = 400, height = 72, base = 28 } = {}) {
  const reports = [], context = { window: { OpenTranslatorScreen: { checked: (text, kind) => reports.push(kind) } } };
  vm.runInNewContext(`
    function Window_Base() {}
    Window_Base._iconWidth = 32;
    var P = Window_Base.prototype;
    P.lineHeight = function () { return ${base} + 8; };
    P.resetFontSettings = function () { this.contents.fontSize = ${base}; };
    P.textWidth = function (text) { return text.length * this.contents.fontSize / 2; };
    P.convertEscapeCharacters = function (text) { this.converted++; return text.replace(/\\\\/g, '\\x1b').replace(/\\x1b\\x1b/g, '\\\\'); };
    P.calcTextHeight = function (state) {
      var size = this.contents.fontSize, tallest = size;
      state.text.slice(state.index).split('\\n')[0].replace(/\\x1b[{}]/g, function (code) { size += code === '\\x1b{' ? 12 : -12; tallest = Math.max(tallest, size); });
      return tallest + 8;
    };
    P.run = function (state) {
      while (state.index < state.text.length) {
        var c = state.text[state.index++];
        if (c === '\\n') { state.x = state.left; state.y += state.height; state.height = this.calcTextHeight(state); }
        else if (c === '\\x1b') {
          var code = /^(?:[{}]|[A-Z]+\\[\\d+\\])/.exec(state.text.slice(state.index))[0];
          state.index += code.length;
          if (code[0] === 'I') state.x += 36;
          if (code === '{') this.contents.fontSize += 12;
          if (code === '}') this.contents.fontSize -= 12;
        } else {
          var w = this.textWidth(c);
          this.drawn.push({ c: c, right: state.x + w, bottom: state.y + state.height, y: state.y, size: this.contents.fontSize });
          state.x += w;
        }
      }
    };
    P.drawTextEx = ${mz ? `function (text, x, y, width) {
      this.resetFontSettings();
      var state = { index: 0, x: x, y: y, left: x, text: this.convertEscapeCharacters(text) };
      state.height = this.calcTextHeight(state); this.run(state); return state.x - x; }`
    : `function (text, x, y) {
      var state = { index: 0, x: x, y: y, left: x, text: this.convertEscapeCharacters(text) };
      state.height = this.calcTextHeight(state); this.resetFontSettings(); this.run(state); return state.x - x; }`};
    function Window_Help() {}
    Window_Help.prototype = Object.create(P);
    function Window_Status() {}
    Window_Status.prototype = Object.create(P);
    Window_Status.prototype.drawProfile = function (x, y) { this.drawTextEx(this.profile, x, y); };
  `, context);
  if (mz) context.ImageManager = { iconWidth: 32 };
  const plain = vm.runInNewContext('(Window_Help)', context).prototype.drawTextEx;
  vm.runInNewContext(source, context);
  const open = Kind => Object.assign(new Kind(), { drawn: [], converted: 0, contents: { width, height, fontSize: base } });
  return { context, reports, plain, open };
}
const lines = win => [...win.drawn.reduce((map, d) => map.set(d.y, (map.get(d.y) || '') + d.c), new Map()).values()].map(line => line.trim());
const inside = (win, width = 400, height = 72) => win.drawn.every(d => d.right <= width && d.bottom <= height);

for (const mz of [false, true]) {
  const name = mz ? 'MZ' : 'MV';
  const draw = (text, options = {}, x = 0) => {
    const e = engine({ mz, ...options }), win = e.open(e.context.Window_Help);
    win.drawTextEx(text, x, 0, 400 - x);
    return { win, ...e };
  };
  check(name + ': a text that fits is drawn by the engine as before', () => {
    for (const text of ['Cura um aliado.', 'Uma linha\nOutra linha', '\\C[2]Cura\\C[0] \\I[5]total']) {
      const { win, plain, open, context, reports } = draw(text, {}, 8);
      const other = open(context.Window_Help);
      plain.call(other, text, 8, 0, 392);
      assert.deepEqual(win.drawn, other.drawn);
      assert.equal(win.contents.fontSize, other.contents.fontSize);
      assert.deepEqual(reports, [null]);
    }
  });
  check(name + ': a long line breaks at the spaces, with the same letters', () => {
    const { win } = draw('Restaura a vida de todos os aliados.');
    assert.deepEqual(lines(win), ['Restaura a vida de todos os', 'aliados.']);
    assert.ok(inside(win) && win.drawn.every(d => d.size === 28));
  });
  check(name + ': too many lines make the letters smaller, only as much as needed', () => {
    const text = 'Restaura a vida de todos os aliados e remove o veneno e a paralisia do grupo.';
    const { win, reports } = draw(text);
    assert.ok(inside(win), JSON.stringify(win.drawn.at(-1)));
    assert.ok(win.drawn[0].size < 28 && win.drawn[0].size >= 17);
    assert.equal(lines(win).join(' '), text, 'no letter is lost');
    assert.deepEqual(reports, [null]);
    assert.ok(!Object.hasOwn(win, 'convertEscapeCharacters') && !Object.hasOwn(win, 'resetFontSettings'));
  });
  check(name + ': codes take no room, icons do, and none is broken', () => {
    const { win } = draw('\\C[2]Restaura\\C[0] a vida \\I[64] de todos os aliados \\{agora\\}.');
    assert.ok(inside(win));
    assert.match(lines(win).join(' ').replace(/\s+/g, ' '), /^Restaura a vida de todos os aliados agora\.$/);
  });
  check(name + ': a text without spaces breaks between letters', () => {
    const { win } = draw('味方全員の体力を回復して毒と麻痺を治す不思議な薬。村の店で買える。');
    assert.ok(inside(win));
    assert.ok(lines(win).length > 1);
  });
  check(name + ': what cannot fit is drawn at the smallest size and reported', () => {
    const { win, reports } = draw('palavra '.repeat(60).trim());
    assert.deepEqual(reports, ['cut']);
    assert.ok(win.drawn[0].size >= 16);
  });
  check(name + ': a window that already breaks its lines is left alone', () => {
    const e = engine({ mz }), win = e.open(e.context.Window_Help);
    win._wordWrap = true;
    win.drawTextEx('Restaura a vida de todos os aliados.', 0, 0, 400);
    assert.equal(lines(win).length, 1);
  });
}
check('the profile in the MV status window fits, and its other texts are not touched', () => {
  const e = engine(), win = e.open(e.context.Window_Status);
  win.profile = 'Restaura a vida de todos os aliados.';
  win.drawProfile(6, 0);
  assert.ok(inside(win));
  win.drawn = [];
  win.drawTextEx(win.profile, 0, 0);
  assert.equal(lines(win).length, 1);
});
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
