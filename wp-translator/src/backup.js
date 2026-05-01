'use strict';

const fs = require('fs');
const path = require('path');

class Backup {
  constructor(siteName) {
    this.siteName = siteName;
    this._baseDir = path.resolve(__dirname, '..', 'logs', 'backups', siteName);
  }

  _ensureDir() {
    fs.mkdirSync(this._baseDir, { recursive: true });
  }

  _originalPath(type, id) {
    return path.join(this._baseDir, `${type}-${id}-original.json`);
  }

  /**
   * Write-once original backup. Returns existing path without overwriting.
   */
  saveOriginal(type, id, data) {
    this._ensureDir();
    const p = this._originalPath(type, id);
    if (fs.existsSync(p)) {
      return p;
    }
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
    return p;
  }

  /**
   * Always writes a new timestamped backup.
   */
  saveTimestamped(type, id, data) {
    this._ensureDir();
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const p = path.join(this._baseDir, `${type}-${id}-${ts}.json`);
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
    return p;
  }

  /**
   * Read original backup. Throws if missing.
   */
  restore(type, id) {
    const p = this._originalPath(type, id);
    if (!fs.existsSync(p)) {
      throw new Error(`No original backup found for ${type}-${id} at ${p}`);
    }
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
}

module.exports = { Backup };
