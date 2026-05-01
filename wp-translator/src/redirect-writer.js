'use strict';

const fs = require('fs');
const path = require('path');

class RedirectWriter {
  constructor(siteName, logger) {
    this.siteName = siteName;
    this._logger = logger;
    this._pending = [];
    this._dir = path.resolve(__dirname, '..', 'logs', 'redirects');
    this._pendingFile = path.join(this._dir, `${siteName}-pending.json`);
  }

  _ensureDir() {
    fs.mkdirSync(this._dir, { recursive: true });
  }

  /**
   * Load existing pending redirects from disk (call at startup for resume support).
   * Returns the loaded array.
   */
  loadPending() {
    this._ensureDir();
    if (!fs.existsSync(this._pendingFile)) {
      this._pending = [];
      return [];
    }
    try {
      const data = JSON.parse(fs.readFileSync(this._pendingFile, 'utf8'));
      this._pending = Array.isArray(data) ? data : [];
    } catch (_) {
      this._pending = [];
    }
    return this._pending.slice();
  }

  /**
   * Add a redirect. Dedupes by `from`. Persists to disk after each call.
   */
  collect({ from, to, status_code = 301, context }) {
    this._ensureDir();
    // Dedupe: remove any existing entry with same `from`
    this._pending = this._pending.filter(r => r.from !== from);
    this._pending.push({ from, to, status_code, context: context || null });
    // Persist full deduplicated list
    fs.writeFileSync(this._pendingFile, JSON.stringify(this._pending, null, 2));
  }

  /**
   * Send all pending rules via wpClient.postRedirects().
   * On success, moves pending file to applied archive.
   * mode: 'db' (default) or 'htaccess'
   * Returns count of rules sent.
   */
  async flush(wpClient, mode) {
    const effectiveMode = mode || 'db';
    if (this._pending.length === 0) {
      return 0;
    }
    const rules = this._pending.slice();
    await wpClient.postRedirects(rules, effectiveMode);
    // Archive pending file
    this._ensureDir();
    if (fs.existsSync(this._pendingFile)) {
      const iso = new Date().toISOString().replace(/[:.]/g, '-');
      const appliedFile = path.join(this._dir, `${this.siteName}-applied-${iso}.json`);
      fs.renameSync(this._pendingFile, appliedFile);
    }
    const count = rules.length;
    this._pending = [];
    return count;
  }
}

module.exports = { RedirectWriter };
