'use strict';
// Google answers a fast pace with a CAPTCHA page and a 5-minute pause, with no
// 429 first. Each CAPTCHA spaces Google's requests further apart (up to 4x), a
// long run of successes brings the pace back, and other services are not touched.
const assert = require('assert');
global.log = () => {};
const Gateway = require('../../../src/core/providers/providerGateway');

Gateway.googleBackoffFactor = 1;
Gateway.googleSuccesses = 0;
assert.strictEqual(Gateway.googleBackoff(), 1, 'normal pace at start');
Gateway.noteGoogleOutcome('google:gtx', 'CAPTCHA_OR_BLOCK');
assert.strictEqual(Gateway.googleBackoff(), 1.5, 'one CAPTCHA: 1.5x');
for (let i = 0; i < 10; i++) Gateway.noteGoogleOutcome('google:gtx', 'CAPTCHA_OR_BLOCK');
assert.strictEqual(Gateway.googleBackoff(), 4, 'capped at 4x');
Gateway.noteGoogleOutcome('bing', 'CAPTCHA_OR_BLOCK');
Gateway.noteGoogleOutcome('papago', null);
assert.strictEqual(Gateway.googleBackoff(), 4, 'other services do not change Google');
for (let i = 0; i < 19; i++) Gateway.noteGoogleOutcome('google:gtx', null);
assert.strictEqual(Gateway.googleBackoff(), 4, 'nothing back before 20 successes');
Gateway.noteGoogleOutcome('google:gtx', null);
assert.strictEqual(Gateway.googleBackoff(), 3.6, '20 successes take 10% back');
for (let i = 0; i < 2000; i++) Gateway.noteGoogleOutcome('google:gtx', null);
assert.strictEqual(Gateway.googleBackoff(), 1, 'back to the normal pace, never below');
console.log('pass=1 fail=0');
