'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

class Manifest {
  constructor(siteName) {
    this.siteName = siteName;
    this._dir = path.resolve(__dirname, '..', 'logs', 'manifest');
    this._filePath = path.join(this._dir, `${siteName}.json`);
    this._data = null;
  }

  _ensureLoaded() {
    if (this._data === null) {
      this._data = this.load();
    }
  }

  load() {
    if (!fs.existsSync(this._filePath)) {
      return {};
    }
    try {
      return JSON.parse(fs.readFileSync(this._filePath, 'utf8'));
    } catch (e) {
      return {};
    }
  }

  _save() {
    fs.mkdirSync(this._dir, { recursive: true });
    const tmp = this._filePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this._data, null, 2));
    // atomic rename
    fs.renameSync(tmp, this._filePath);
  }

  /**
   * Returns 'skip' | 'translate' | 'drift'
   */
  check(typeId, currentHash) {
    this._ensureLoaded();
    const entry = this._data[typeId];
    if (!entry) {
      return 'translate';
    }
    if (currentHash === entry.translatedHash) {
      return 'skip';
    }
    if (currentHash === entry.originalHash) {
      return 'translate';
    }
    return 'drift';
  }

  mark(typeId, { originalHash, translatedHash, originalBackupPath, status }) {
    this._ensureLoaded();
    this._data[typeId] = {
      originalHash,
      translatedHash,
      originalBackupPath,
      lastRunISO: new Date().toISOString(),
      status,
    };
    this._save();
  }

  static hash(value) {
    return sha256(JSON.stringify(value));
  }
}

module.exports = { Manifest };
