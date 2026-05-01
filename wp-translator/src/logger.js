'use strict';

const fs = require('fs');
const path = require('path');

class Logger {
  constructor(siteName) {
    this.siteName = siteName;
    this._counts = {
      translated: 0,
      chars: 0,
      deeplRequests: 0,
      errors: 0,
      skipped: 0,
      unknownWidgets: 0,
      would_translate: 0,
      would_chars: 0,
    };
    const logsDir = path.resolve(__dirname, '..', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    this._logPath = path.join(logsDir, `${ts}-${siteName}.log`);
    this._stream = fs.createWriteStream(this._logPath, { flags: 'a' });

    process.on('exit', () => {
      process.stdout.write(
        '\nREMINDER: deactivate + delete elementor-translator-api.php on this site now. ' +
        'The redirect mu-plugin at wp-content/mu-plugins/translator-redirects.php stays — it serves the 301s.\n'
      );
    });
  }

  _write(level, event, data) {
    const entry = { ts: new Date().toISOString(), level, event, ...data };
    this._stream.write(JSON.stringify(entry) + '\n');
    const summary = data.message || data.msg || JSON.stringify(data);
    process.stdout.write(`[${level}] ${event}: ${summary}\n`);
  }

  info(event, data = {}) {
    this._write('INFO', event, data);
  }

  warn(event, data = {}) {
    this._write('WARN', event, data);
  }

  error(event, data = {}) {
    this._write('ERROR', event, data);
  }

  bump(counter, n = 1) {
    if (counter in this._counts) {
      this._counts[counter] += n;
    }
  }

  summary() {
    const c = this._counts;
    process.stdout.write('\n--- Translation Summary ---\n');
    process.stdout.write(`  Strings translated : ${c.translated}\n`);
    process.stdout.write(`  Chars sent         : ${c.chars}\n`);
    process.stdout.write(`  DeepL requests     : ${c.deeplRequests}\n`);
    process.stdout.write(`  Errors             : ${c.errors}\n`);
    process.stdout.write(`  Skipped (idempotent): ${c.skipped}\n`);
    process.stdout.write(`  Unknown widgets    : ${c.unknownWidgets}\n`);
    if (c.would_translate || c.would_chars) {
      process.stdout.write(`  [DRY] Would translate: ${c.would_translate} strings / ${c.would_chars} chars\n`);
    }
    process.stdout.write('---------------------------\n');
  }
}

module.exports = { Logger };
