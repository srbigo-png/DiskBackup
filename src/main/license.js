'use strict';
// Free app with a one-time upgrade to the full version (the creator's decision, 09.12.2026).
//
// Free: scan, compare, both file lists, keeping previous versions, and backups of up to
// FREE_MAX_FILES files and FREE_MAX_BYTES each time.
// Full: no limit, the backup log and the write dates on the disk tab (and later features).
// Every new user gets the full version free for TRIAL_DAYS from the first launch.
//
// The state is kept in license.json next to the settings. The window can't change it:
// only these functions (in the main process) do.
//
// Buying: in a test build (a "test-build.flag" file in the app's resources, made by
// `npm run dist -- --test`, or when running from the source) the purchase is simulated, so the
// lock can be tried in the virtual machine. In any other build there is no purchase until the
// Microsoft Store add-on is connected: the button says so, and nothing opens.
//
// Owner build (the creator's own computer, `npm run dist -- --owner`, an "owner.flag" file in the
// resources): always the full version, no trial, no purchase, no test buttons. It is never distributed;
// everyone else gets the app from the Store.

const fs = require('fs');
const path = require('path');

const TRIAL_DAYS = 14;
const FREE_MAX_FILES = 1000;
const FREE_MAX_BYTES = 10 * 1024 ** 3; // 10 GB
const PRICE_USD = 5.99; // shown in the window in the local number format; the Store shows the real local price
const DAY = 24 * 60 * 60 * 1000;

function makeLicense({ dir, isTestBuild = false, isOwnerBuild = false, now = () => Date.now() }) {
  const file = path.join(dir, 'license.json');

  function load() {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        first: Number.isFinite(raw.first) ? raw.first : null,
        last: Number.isFinite(raw.last) ? raw.last : null,
        purchased: raw.purchased === true,
        store: raw.store === true, // the Store's last answer: the user owns the full-version add-on
      };
    } catch {
      return { first: null, last: null, purchased: false, store: false };
    }
  }
  function save(s) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(s, null, 2));
  }

  /** Called on every launch: starts the trial the first time and remembers the latest moment seen. */
  function touch() {
    const s = load();
    const t = now();
    if (s.first == null) s.first = t;
    s.last = Math.max(s.last ?? 0, t);
    save(s);
  }

  /**
   * trial: full version, daysLeft > 0. free: the trial ended. purchased: full version for good.
   * Time is counted to the latest moment seen: setting the clock back doesn't add days.
   */
  function status() {
    const s = load();
    const base = { trialDays: TRIAL_DAYS, maxFiles: FREE_MAX_FILES, maxBytes: FREE_MAX_BYTES, priceUsd: PRICE_USD, testBuild: isTestBuild };
    if (isOwnerBuild) return { ...base, testBuild: false, state: 'purchased', full: true, daysLeft: null, owner: true };
    if (s.purchased || s.store) return { ...base, state: 'purchased', full: true, daysLeft: null };
    if (s.first == null) return { ...base, state: 'trial', full: true, daysLeft: TRIAL_DAYS };
    const latest = Math.max(now(), s.last ?? 0);
    const used = Math.floor(Math.max(0, latest - s.first) / DAY);
    const daysLeft = Math.max(0, TRIAL_DAYS - used);
    return { ...base, state: daysLeft > 0 ? 'trial' : 'free', full: daysLeft > 0, daysLeft };
  }

  /** True if this backup is more than the free version allows (and the full version isn't on). */
  function overLimit(items) {
    if (status().full) return false;
    const bytes = items.reduce((a, it) => a + (it.size || 0), 0);
    return items.length > FREE_MAX_FILES || bytes > FREE_MAX_BYTES;
  }

  /** Marks it bought: only in a test build (simulated) until the Store add-on is connected. */
  function markPurchased() {
    if (!isTestBuild) return false;
    const s = load();
    s.purchased = true;
    save(s);
    return true;
  }

  /** Test build only: ends the trial now (and undoes a simulated purchase), to try the free version. */
  function endTrial() {
    if (!isTestBuild) return false;
    const t = now();
    save({ first: t - TRIAL_DAYS * DAY, last: t, purchased: false, store: false });
    return true;
  }

  /** The Store's answer (Store package only). Saved, so the full version stays open without internet. */
  function setStoreLicense(active) {
    const s = load();
    if (s.store === active) return false;
    s.store = active;
    save(s);
    return true;
  }

  return { touch, status, overLimit, markPurchased, endTrial, setStoreLicense };
}

module.exports = { makeLicense, TRIAL_DAYS, FREE_MAX_FILES, FREE_MAX_BYTES, PRICE_USD };
