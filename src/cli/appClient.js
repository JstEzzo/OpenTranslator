'use strict';

// Audit 2026-12-06: the CLI runs its translations inside the OpenTranslator
// app when the app is open. The job is then the app's own job: same options,
// same process, same log file, and it shows in the app window. Without an open
// app the CLI runs the same code in its own process.

const http = require('node:http');

function request(port, method, pathname, body, token, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, method, path: pathname, timeout: timeoutMs,
      headers: {
        Host: `127.0.0.1:${port}`,
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...(token ? { 'X-OpenTranslator-Token': token } : {}),
      },
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        try { resolve({ status: res.statusCode, body: JSON.parse(text) }); }
        catch { reject(new Error(`The app answered ${res.statusCode} without JSON.`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('The app did not answer in time.')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/** The open app on `port`, or null when no OpenTranslator server answers there. */
async function connect(port) {
  try {
    const { body } = await request(port, 'GET', '/api/health', undefined, null, 1500);
    if (!body || body.ok !== true || body.status !== 'healthy' || !body.token) return null;
    return { port, token: body.token, pid: body.pid };
  } catch {
    return null;
  }
}

/** Calls an app handler and returns its domain result (the `{ok,data}` envelope is unwrapped). */
async function rpc(app, method, params) {
  const { status, body } = await request(app.port, 'POST', '/api/rpc', { method, params }, app.token);
  if (body && body.ok === true && Object.hasOwn(body, 'data')) return body.data;
  if (body && body.ok === false) return body;
  throw new Error(`The app answered ${status} to ${method}.`);
}

// Log lines worth showing while a job runs. Quoted text is masked: game
// texts are never printed by the CLI.
const LOG_LINE = /\[(WARN|ERROR)\s*\]|\[Revezamento\]|\[Pipeline|Status Final|Segunda Passagem|pausad|bloque/i;

function maskGameText(line) {
  return line
    .replace(/"[^"\n]*"/g, '"…"')
    .replace(/'[^'\n]{2,}'/g, "'…'")
    .replace(/「[^」\n]*」/g, '「…」')
    .replace(/“[^”\n]*”/g, '“…”')
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu, '…')
    .slice(0, 400);
}

/** Lines of the app's log worth showing, from `getLogs` entries, game text masked. */
function interestingLines(entries) {
  return entries.map(entry => String(entry.formatted || entry.message || ''))
    .filter(line => LOG_LINE.test(line)).map(maskGameText);
}

module.exports = { connect, rpc, interestingLines, maskGameText };
