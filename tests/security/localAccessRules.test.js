'use strict';
// Who may talk to the local server, and which files it hands out.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const guard = require('../../src/security/sessionGuard');
const assets = require('../../src/security/staticAssetPolicy');
let pass = 0;
const test = (name, run) => { run(); pass++; console.log('  ok ' + name); };

const token = guard.mintSessionToken();
const ask = (headers, requireToken = true) => guard.guardRequest({ req: { headers }, requireToken, expectedToken: token });
const good = { host: '127.0.0.1:8080', origin: 'http://127.0.0.1:8080', 'x-opentranslator-token': token };

test('the page itself is accepted, and every session has its own token', () => {
  assert.strictEqual(ask(good).ok, true);
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.notStrictEqual(guard.mintSessionToken(), token);
});
test('another host, another site or a wrong token is refused with the reason', () => {
  for (const [change, reason] of [
    [{ host: undefined }, 'MISSING_HOST'], [{ host: 'evil.example' }, 'HOST_NOT_ALLOWED'], [{ host: '127.0.0.1.evil.example' }, 'HOST_NOT_ALLOWED'],
    [{ origin: 'https://evil.example' }, 'ORIGIN_NOT_ALLOWED'], [{ origin: 'http://localhost.evil.example' }, 'ORIGIN_NOT_ALLOWED'], [{ origin: 'null' }, 'ORIGIN_NULL'],
    [{ 'x-opentranslator-token': undefined }, 'TOKEN_MISSING'], [{ 'x-opentranslator-token': token.slice(1) }, 'TOKEN_INVALID'],
    [{ 'x-opentranslator-token': token + '\0' }, 'TOKEN_INVALID'], [{ 'x-opentranslator-token': 'a'.repeat(513) }, 'TOKEN_TOO_LONG']
  ]) {
    const result = ask({ ...good, ...change });
    assert.deepStrictEqual([result.ok, result.reason], [false, reason], JSON.stringify(change).slice(0, 80));
  }
});
test('no session yet means nobody enters, and other sites get no permission header', () => {
  assert.strictEqual(guard.validateToken('x', '').reason, 'SESSION_UNINITIALIZED');
  assert.deepStrictEqual(guard.corsHeaders(null), {});
  assert.strictEqual(guard.corsHeaders('http://localhost:1')['Access-Control-Allow-Origin'], 'http://localhost:1');
});

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-assets-'));
try {
  const write = file => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), 'x'); };
  ['ui/index.html', 'ui/app/core.js', 'ui/tool.exe', 'ui/folder.js/inner.txt', 'ui-private/a.js', 'secret.json', 'resources/OpenTranslator.png', 'resources/x.png', 'loaders/x.ttf', 'loaders/opent_PGMMV_font.ttf'].forEach(write);
  const get = urlPath => assets.resolveStaticAsset({ urlPath, rootDir: root, wwwDir: path.join(root, 'ui') });
  test('the screen files and the two allowed files outside ui are served', () => {
    for (const [url, file] of [['/', 'ui/index.html'], ['/app/core.js', 'ui/app/core.js'], ['/resources/OpenTranslator.png', 'resources/OpenTranslator.png'], ['/loaders/opent_PGMMV_font.ttf', 'loaders/opent_PGMMV_font.ttf']]) {
      assert.strictEqual(get(url).absolutePath, path.join(root, file), url);
    }
    assert.match(get('/app/core.js').contentType, /javascript/);
  });
  test('everything else is refused', () => {
    for (const url of ['/resources/x.png', '/loaders/x.ttf', '/app/../loaders/x.ttf', '/tool.exe', '/missing.js', '/folder.js', '/../secret.json', '/../ui-private/a.js', '\\..\\secret.json']) {
      assert.strictEqual(get(url).ok, false, url);
    }
    assert.strictEqual(assets.isInside(path.join(root, 'ui'), path.join(root, 'ui-private')), false);
  });
} finally { fs.rmSync(root, { recursive: true, force: true }); }
console.log(`pass=${pass} fail=0`);
