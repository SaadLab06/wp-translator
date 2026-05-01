'use strict';

const os = require('os');
const path = require('path');
const fs = require('fs');
const { Manifest } = require('../src/manifest');

let passed = 0;
let failed = 0;

function assert(label, condition) {
  if (condition) {
    process.stdout.write(`  PASS: ${label}\n`);
    passed++;
  } else {
    process.stdout.write(`  FAIL: ${label}\n`);
    failed++;
  }
}

// Use a temp directory so tests are isolated
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-test-'));

// Patch Manifest to use tmp dir
class TestManifest extends Manifest {
  constructor(siteName) {
    super(siteName);
    this._dir = path.join(tmpDir, 'manifest');
    this._filePath = path.join(this._dir, `${siteName}.json`);
    this._data = null;
  }
}

function run() {
  process.stdout.write('manifest.test.js\n');

  // --- hash helper ---
  const h1 = Manifest.hash({ foo: 'bar' });
  const h2 = Manifest.hash({ foo: 'bar' });
  const h3 = Manifest.hash({ foo: 'baz' });
  assert('hash is deterministic', h1 === h2);
  assert('hash differs for different input', h1 !== h3);

  // --- check on empty manifest -> translate ---
  const m = new TestManifest('test-site');
  assert('empty manifest returns translate', m.check('page:1', h1) === 'translate');

  // --- mark then check skip ---
  m.mark('page:1', {
    originalHash: h1,
    translatedHash: h3,
    originalBackupPath: '/tmp/page-1-original.json',
    status: 'complete',
  });
  assert('after mark: translatedHash match returns skip', m.check('page:1', h3) === 'skip');
  assert('after mark: originalHash match returns translate', m.check('page:1', h1) === 'translate');

  // --- drift: hash that is neither original nor translated ---
  const hOther = Manifest.hash({ foo: 'qux' });
  assert('hash matching neither returns drift', m.check('page:1', hOther) === 'drift');

  // --- persistence across instances ---
  const m2 = new TestManifest('test-site');
  assert('persisted: translatedHash still returns skip after reload', m2.check('page:1', h3) === 'skip');

  // --- load() returns {} for missing file ---
  const m3 = new TestManifest('does-not-exist');
  const loaded = m3.load();
  assert('load() returns {} for missing file', typeof loaded === 'object' && Object.keys(loaded).length === 0);

  // Cleanup
  fs.rmSync(tmpDir, { recursive: true, force: true });

  process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
  else process.stdout.write('OK\n');
}

run();
