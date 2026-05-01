'use strict';

const assert = require('node:assert');

// Stub translator — sync-style wrapped in async, prepends "[PL] " to text only.
// Preserves __SC__, __BK__, __GL__ placeholders untouched (they won't appear
// in these tests since we bypass the real Translator, but kept for parity).
const stubTranslator = {
  async translateOne(text) {
    return `[PL] ${text}`;
  },
  async translateBatch(texts) {
    return texts.map(t => `[PL] ${t}`);
  },
};

// We need the real Translator pre-processing logic to verify block preservation.
// Import translator.js and wire it with a mock _callDeepl that prepends "[PL] ".
const { Translator } = require('../src/translator');

// Create a Translator whose _callDeepl prefixes each text with "[PL] "
const realTranslator = new Translator(
  { sourceLang: 'FR', targetLang: 'PL' },
  { terms: {} },
  { mock: false }
);
// Override _callDeepl to avoid real HTTP
realTranslator._callDeepl = async function(texts) {
  return texts.map(t => `[PL] ${t}`);
};

async function runTests() {
  // -------------------------------------------------------------------------
  // Test 1: simple paragraph block — block markers preserved byte-equal
  // -------------------------------------------------------------------------
  {
    const input = '<!-- wp:paragraph -->\n<p>Bonjour le monde</p>\n<!-- /wp:paragraph -->';
    const result = await realTranslator.translateOne(input);

    assert.ok(
      result.includes('<!-- wp:paragraph -->'),
      `Test 1: opening block marker not preserved. Got:\n${result}`
    );
    assert.ok(
      result.includes('<!-- /wp:paragraph -->'),
      `Test 1: closing block marker not preserved. Got:\n${result}`
    );
    assert.ok(
      result.includes('[PL]'),
      `Test 1: text not translated. Got:\n${result}`
    );
    // Block markers must be byte-equal (present verbatim)
    const openIdx = result.indexOf('<!-- wp:paragraph -->');
    const closeIdx = result.indexOf('<!-- /wp:paragraph -->');
    assert.ok(openIdx !== -1 && closeIdx !== -1, 'Test 1: block markers missing');
  }

  // -------------------------------------------------------------------------
  // Test 2: block with embedded JSON attrs — JSON comment preserved byte-equal
  // -------------------------------------------------------------------------
  {
    const blockComment = '<!-- wp:image {"id":42,"sizeSlug":"large"} -->';
    const input = `${blockComment}\n<figure><img src="x.jpg" alt="Alt français"/></figure>\n<!-- /wp:image -->`;
    const result = await realTranslator.translateOne(input);

    assert.ok(
      result.includes(blockComment),
      `Test 2: block comment with JSON not preserved byte-equal. Got:\n${result}`
    );
    assert.ok(
      result.includes('<!-- /wp:image -->'),
      `Test 2: closing block marker not preserved. Got:\n${result}`
    );
  }

  // -------------------------------------------------------------------------
  // Test 3: nested blocks — all four block markers preserved byte-equal
  // -------------------------------------------------------------------------
  {
    const open1 = '<!-- wp:group -->';
    const open2 = '<!-- wp:paragraph -->';
    const close2 = '<!-- /wp:paragraph -->';
    const close1 = '<!-- /wp:group -->';
    const input = `${open1}\n${open2}\n<p>Texte imbriqué</p>\n${close2}\n${close1}`;
    const result = await realTranslator.translateOne(input);

    for (const marker of [open1, open2, close2, close1]) {
      assert.ok(
        result.includes(marker),
        `Test 3: marker "${marker}" not preserved. Got:\n${result}`
      );
    }
    assert.ok(
      result.includes('[PL]'),
      `Test 3: text not translated. Got:\n${result}`
    );
  }

  process.stdout.write('OK\n');
}

runTests().catch(err => {
  process.stderr.write(`FAIL: ${err.message}\n`);
  process.exit(1);
});
