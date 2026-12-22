'use strict';
// 2026-12-20: one line of a translation file that Ren'Py cannot read stops the
// whole game from opening. The game's own engine reads the translation files in
// a temporary folder, without the game's scripts, pictures or saves, and says
// which lines it refuses. Nothing in the game folder changes.
// A line the engine reads may still stop the game when it is shown ("97% d..."),
// so each translation is also formatted as the engine does on screen; only what
// fails while its original does not is a problem of the translation.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const LANGUAGE = path.join('game', 'tl', 'pt_BR');

const LINES = 'ot-lines.json';
// Runs inside the engine (Python 2 or 3). Writes places and kinds, no text.
const PROBE = `python early:
    def _ot_check_lines():
        import ast, io, json, os, re
        class Any(dict):
            def __missing__(self, key):
                return ""
        def problem(s):
            if renpy.config.old_substitutions:
                try:
                    s % Any()
                except Exception:
                    return "percent"
            try:
                if renpy.text.extras.check_text_tags(s):
                    return "tag"
            except Exception:
                return "tag"
            return None
        folder = os.path.join(renpy.config.gamedir, "tl", "pt_BR")
        result = {"checked": 0, "problems": []}
        for name in sorted(os.listdir(folder)):
            if not name.endswith(".rpy"):
                continue
            old = None
            with io.open(os.path.join(folder, name), encoding="utf-8") as source:
                for number, line in enumerate(source, 1):
                    found = re.match(r'^\\s+(old|new) (".*")\\s*$', line)
                    if not found:
                        continue
                    try:
                        text = ast.literal_eval(("u" if str is bytes else "") + found.group(2))
                    except Exception:
                        continue
                    if found.group(1) == "old":
                        old = text
                    elif old is not None:
                        result["checked"] += 1
                        kind = problem(text)
                        if kind and not problem(old):
                            result["problems"].append([name, number, kind])
                        old = None
        with io.open(os.path.join(renpy.config.basedir, "ot-lines.json"), "wb") as out:
            out.write(json.dumps(result).encode("ascii"))
    _ot_check_lines()

label start:
    return
`;

// Name.exe starts Name.py beside it; without the pair it is not the game's.
function findEngine(gameDir) {
  if (!fs.existsSync(path.join(gameDir, 'renpy')) || !fs.existsSync(path.join(gameDir, 'lib'))) return null;
  const names = fs.readdirSync(gameDir);
  const script = names.find(name => /\.py$/i.test(name) && names.some(other => other.toLowerCase() === name.slice(0, -3).toLowerCase() + '.exe'));
  return script ? { script, exe: names.find(name => name.toLowerCase() === script.slice(0, -3).toLowerCase() + '.exe') } : null;
}

function launch(exe, dir, timeoutMs) {
  return new Promise(resolve => {
    const child = spawn(exe, [dir, 'compile'], { cwd: dir, stdio: 'ignore', windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    const end = result => { clearTimeout(timer); resolve(result); };
    child.on('error', error => end({ code: null, error: error.message }));
    child.on('exit', code => end({ code, timedOut }));
  });
}

// Places only: errors.txt also quotes the game's lines.
function refusedLines(report) {
  const found = new Map();
  for (const [, file, line] of report.matchAll(/File "([^"\n]+)", line (\d+)/g)) {
    const name = file.replace(/\\/g, '/').split('/').pop();
    found.set(name + ':' + line, { file: name, line: Number(line) });
  }
  return [...found.values()];
}

async function run(gameDir, { run: start = launch, timeoutMs = 90000, tempDir = os.tmpdir() } = {}) {
  const engine = findEngine(gameDir), translation = path.join(gameDir, LANGUAGE);
  if (!engine) return { ok: false, status: 'GAME_EXECUTABLE_NOT_FOUND' };
  const scripts = fs.existsSync(translation) ? fs.readdirSync(translation).filter(name => /\.rpy$/i.test(name)) : [];
  if (!scripts.length) return { ok: false, status: 'RENPY_NO_TRANSLATION' };
  const dir = fs.mkdtempSync(path.join(tempDir, 'ot-renpy-'));
  try {
    for (const name of ['lib', 'renpy', engine.exe, engine.script]) await fs.promises.cp(path.join(gameDir, name), path.join(dir, name), { recursive: true });
    fs.mkdirSync(path.join(dir, LANGUAGE), { recursive: true });
    for (const name of scripts) fs.copyFileSync(path.join(translation, name), path.join(dir, LANGUAGE, name));
    fs.writeFileSync(path.join(dir, 'game', 'script.rpy'), PROBE);
    const done = await start(path.join(dir, engine.exe), dir, timeoutMs);
    const report = path.join(dir, 'errors.txt');
    const errors = fs.existsSync(report) ? refusedLines(fs.readFileSync(report, 'utf8')) : [];
    const accepted = scripts.filter(name => fs.existsSync(path.join(dir, LANGUAGE, name + 'c'))).length;
    let shown = null;
    try { shown = JSON.parse(fs.readFileSync(path.join(dir, LINES), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const [file, line, kind] of shown?.problems || []) errors.push({ file, line, kind });
    const ok = done.code === 0 && shown !== null && !errors.length && !fs.existsSync(report) && accepted === scripts.length;
    return { ok, status: ok ? 'RENPY_SCRIPTS_ACCEPTED' : done.timedOut ? 'RENPY_CHECK_TIMEOUT' : errors.length ? 'RENPY_SCRIPT_ERRORS' : 'RENPY_CHECK_FAILED',
      files: scripts.length, accepted, linesChecked: shown?.checked ?? null, errors };
  } finally {
    try { await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
    catch (error) { global.log?.('warn', `[Ren'Py] A pasta temporária não pôde ser apagada: ${dir} (${error.message})`); }
  }
}

function describe(result) {
  const lines = [];
  if (result.status === 'RENPY_NO_TRANSLATION') return 'Teste não feito: o jogo não tem tradução do OpenTranslator.';
  if (result.ok) lines.push(`O motor do jogo leu os ${result.files} arquivos da tradução e aceitou as ${Number(result.linesChecked || 0).toLocaleString('pt-BR')} falas e textos, um por um.`);
  else if (result.status === 'RENPY_SCRIPT_ERRORS') {
    lines.push(`O motor do jogo recusou ${result.errors.length} linha(s) da tradução: o jogo trava ao abrir ou ao chegar nelas.`);
    for (const { file, line, kind } of result.errors.slice(0, 8)) lines.push(`    ${file}, linha ${line}${kind === 'percent' ? ' (sinal %)' : kind === 'tag' ? ' (código de formatação { })' : ''}`);
  } else lines.push('O motor do jogo não terminou o teste: não dá para dizer se está tudo certo.');
  lines.push('Testado numa pasta temporária, sem abrir as telas do jogo: o jogo e os saves não foram alterados.');
  return lines.join('\n');
}

module.exports = { run, describe, findEngine, refusedLines };
