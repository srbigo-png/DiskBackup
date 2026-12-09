'use strict';
// Runs only in the virtual machine (the creator's rule since 25.11.2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeLicense, TRIAL_DAYS, FREE_MAX_FILES, FREE_MAX_BYTES } = require('../src/main/license');

const DAY = 864e5;
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'diskbackup-lic-'));

test('a new user gets the full version for the trial, then the free version', () => {
  let t = Date.UTC(2026, 11, 9);
  const d = dir();
  const lic = makeLicense({ dir: d, now: () => t });
  lic.touch();
  assert.strictEqual(lic.status().state, 'trial');
  assert.strictEqual(lic.status().daysLeft, TRIAL_DAYS);
  t += (TRIAL_DAYS - 1) * DAY;
  assert.strictEqual(lic.status().full, true);
  t += DAY;
  assert.strictEqual(lic.status().state, 'free');
  assert.strictEqual(lic.status().full, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('setting the clock back does not add trial days', () => {
  let t = Date.UTC(2026, 11, 9);
  const d = dir();
  const lic = makeLicense({ dir: d, now: () => t });
  lic.touch();
  t += 20 * DAY;
  lic.touch();
  t -= 19 * DAY;
  assert.strictEqual(lic.status().state, 'free');
  fs.rmSync(d, { recursive: true, force: true });
});

test('the free version limits each backup; the full version does not', () => {
  let t = Date.UTC(2026, 11, 9);
  const d = dir();
  const lic = makeLicense({ dir: d, now: () => t, isTestBuild: true });
  lic.touch();
  const many = Array.from({ length: FREE_MAX_FILES + 1 }, () => ({ size: 1 }));
  const big = [{ size: FREE_MAX_BYTES + 1 }];
  const ok = Array.from({ length: FREE_MAX_FILES }, () => ({ size: 1 }));
  assert.strictEqual(lic.overLimit(many), false); // trial = full
  t += TRIAL_DAYS * DAY;
  assert.strictEqual(lic.overLimit(many), true);
  assert.strictEqual(lic.overLimit(big), true);
  assert.strictEqual(lic.overLimit(ok), false);
  assert.strictEqual(lic.markPurchased(), true);
  assert.strictEqual(lic.status().state, 'purchased');
  assert.strictEqual(lic.overLimit(many), false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('buying is not possible outside a test build until the Store is connected', () => {
  const d = dir();
  const lic = makeLicense({ dir: d });
  assert.strictEqual(lic.markPurchased(), false);
  assert.notStrictEqual(lic.status().state, 'purchased');
  fs.rmSync(d, { recursive: true, force: true });
});

test('the owner build is always the full version: no trial, no limit, no purchase or test buttons', () => {
  let t = Date.UTC(2026, 11, 9);
  const lic = makeLicense({ dir: dir(), isOwnerBuild: true, now: () => t });
  lic.touch();
  t += 400 * DAY;
  const st = lic.status();
  assert.strictEqual(st.full, true);
  assert.strictEqual(st.state, 'purchased');
  assert.strictEqual(st.owner, true);
  assert.strictEqual(st.testBuild, false);
  assert.strictEqual(lic.overLimit(Array.from({ length: FREE_MAX_FILES + 1 }, () => ({ size: 1 }))), false);
});

test('the Store license opens the full version, is kept for offline launches, and a refund closes it again', () => {
  let t = Date.UTC(2026, 11, 9);
  const d = dir();
  const lic = makeLicense({ dir: d, now: () => t });
  lic.touch();
  t += (TRIAL_DAYS + 1) * DAY;
  assert.strictEqual(lic.status().state, 'free');
  assert.strictEqual(lic.setStoreLicense(true), true); // changed
  assert.strictEqual(lic.setStoreLicense(true), false); // same answer again: nothing to tell the window
  assert.strictEqual(lic.status().state, 'purchased');
  // a new launch without internet still has the full version
  assert.strictEqual(makeLicense({ dir: d, now: () => t }).status().full, true);
  lic.setStoreLicense(false); // refund
  assert.strictEqual(lic.status().state, 'free');
});
