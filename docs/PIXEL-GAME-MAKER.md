# Pixel Game Maker MV resource support

The Cocos2d-x adapter recognizes native projects at `Resources/data/project.json` accompanied by `info.json`. `pixelGameProject.js` reads plain JSON and the supported `enc` block envelope, then extracts locale strings from the recursive `textList` tree. Resource names, scripts, object definitions and asset paths are excluded.

Writes require an unchanged source hash and matching original strings, preserve control commands, create a backup and verify codec roundtripping before replacing the file. The adapter reports the standard apply contract. Other package variants are not implicitly supported.

The original locale keys are preserved. Translating text in an existing locale must not silently switch font or plugin locale configuration. Native text-table extraction does not establish full coverage of image, video or native executable text.

Native Game Data menu fields (`gameInformation.title`, `genre`, and `description`) are also extracted. Author names, locale codes, scripts, database values and developer object names are not indiscriminately translated. Pre-apply validation checks the source and protected commands before any write.

The adapter's resource API inventories referenced images, decodes supported resource envelopes, and reads PNG image dimensions. `readImageResource(gameDir, id)` returns an image with its original source hash. `replaceImageResource(gameDir, id, buffer, sourceHash)` verifies PNG checksums, preserves atlas dimensions and encoding, and returns a backup session identifier. `rollback(gameDir, {sessionId})` restores that session. These APIs provide native resource access; they do not perform automatic OCR, typography or image translation.

Diagnostics explicitly report bitmap fonts, enabled custom plugins and image resources. These are completeness limitations, not automatically confirmed translation support. A game does not become fully compatible by being registered in the library, and the adapter does not register games automatically.

Run `node tests/unit/engines/pixelGameProject.test.js` for codec, extraction, application, stale-source refusal and rollback checks.

The former comparison script `audit_pixel_project.js` was removed; use `opentranslator.cmd verify` and `leftovers` instead.
