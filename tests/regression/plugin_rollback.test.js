const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const PluginSafePatcher = require("../../src/core/backup/pluginSafePatcher");

function run() {
  console.log("=== TEST SUITE: Plugin Rollback & SHA-256 Byte-Level Integrity ===");
  const patcher = new PluginSafePatcher();

  const fixturePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ot-plugin-rollback-")), "plugin.js");
  // drawText shows its text; a plain variable may be a key, so it must stay as it is.
  const originalCode = `
    this.drawText("Menu", 0, 0);
    this.drawText("Cancel", 0, 30);
    var internalMode = "Menu";
  `;
  fs.writeFileSync(fixturePath, originalCode, "utf8");

  const originalHash = patcher.getHash(fixturePath);
  const originalSize = fs.statSync(fixturePath).size;
  assert(originalSize > 0, "size_original must be > 0");

  const transMap = new Map([
    ["Menu", "Cardápio [PT]"],
    ["Cancel", "Cancelar [PT]"]
  ]);

  const patchRes = patcher.safePatchPlugin(fixturePath, transMap);
  assert.strictEqual(patchRes.success, true);
  const patchedHash = patcher.getHash(fixturePath);

  assert.strictEqual(patchRes.patchedCount, 2);
  const patchedCode = fs.readFileSync(fixturePath, "utf8");
  assert(patchedCode.includes('drawText("Cardápio [PT]"') && patchedCode.includes('drawText("Cancelar [PT]"'));
  assert(patchedCode.includes('internalMode = "Menu"'), "a plain variable is not display text");
  assert.notStrictEqual(originalHash, patchedHash, "SHA256_ORIGINAL !== SHA256_PATCHED");

  // Executa Rollback
  const rollbackRes = patcher.rollbackPlugin(fixturePath, originalCode, originalHash);
  assert.strictEqual(rollbackRes.verified, true, "SHA256_ROLLBACK === SHA256_ORIGINAL");

  const restoredHash = patcher.getHash(fixturePath);
  assert.strictEqual(restoredHash, originalHash);

  fs.rmSync(path.dirname(fixturePath), { recursive: true, force: true });

  console.log("  ✓ SHA256_ORIGINAL !== SHA256_PATCHED confirmed");
  console.log("  ✓ SHA256_ROLLBACK === SHA256_ORIGINAL confirmed byte-by-byte");
  console.log("✓ PASS: Plugin Rollback Test Complete.\n");
}

run();
