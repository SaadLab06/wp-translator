'use strict';

const { Translator } = require('../src/translator');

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

// Minimal config + glossary for unit tests
const config = {
  sourceLang: 'FR',
  targetLang: 'PL',
  deeplApiKey: 'test-key',
  deeplEndpoint: 'http://localhost:9999/translate', // never actually called
};

const glossary = {
  terms: {
    'exosquelette': 'egzoszkielet',
    'Exosquelette': 'Egzoszkielet',
    'Wandercraft': '',   // empty PL -> keep FR token
  },
};

// Monkey-patch _callDeepl to echo inputs back (no HTTP call)
function makeTranslator() {
  const t = new Translator(config, glossary, { mock: false });
  t._callDeepl = async (texts) => {
    // Echo back the processed texts unchanged — placeholders survive "translation"
    return texts.map(s => s);
  };
  return t;
}

async function run() {
  process.stdout.write('translator.test.js\n');

  const t = makeTranslator();

  // --- Glossary swap: lowercase term ---
  {
    const results = await t.translateBatch(['Bonjour exosquelette monde']);
    assert('glossary: lowercase term replaced', results[0] === 'Bonjour egzoszkielet monde');
  }

  // --- Glossary swap: uppercase term ---
  {
    const results = await t.translateBatch(['Exosquelette portable']);
    assert('glossary: uppercase term replaced', results[0] === 'Egzoszkielet portable');
  }

  // --- Glossary: empty PL keeps FR token ---
  {
    const results = await t.translateBatch(['Produit Wandercraft ici']);
    assert('glossary: empty PL keeps FR token', results[0] === 'Produit Wandercraft ici');
  }

  // --- Shortcode swap: bracket shortcode preserved ---
  {
    const input = 'Texte [contact-form-7 id="1"] suite';
    const results = await t.translateBatch([input]);
    assert('shortcode: bracket shortcode preserved', results[0] === input);
  }

  // --- Shortcode swap: mustache preserved ---
  {
    const input = 'Valeur {{dynamic_field}} ici';
    const results = await t.translateBatch([input]);
    assert('shortcode: mustache preserved', results[0] === input);
  }

  // --- Gutenberg block comment preserved ---
  {
    const input = '<!-- wp:paragraph --><p>Texte</p><!-- /wp:paragraph -->';
    const results = await t.translateBatch([input]);
    assert('gutenberg: block comments preserved', results[0] === input);
  }

  // --- Gutenberg block with JSON attrs preserved ---
  {
    const input = '<!-- wp:image {"id":42,"sizeSlug":"large"} -->';
    const results = await t.translateBatch([input]);
    assert('gutenberg: block with attrs preserved', results[0] === input);
  }

  // --- Placeholder counts: no placeholders leak ---
  {
    const input = 'Achetez [product id=5] ou {{promo}} exosquelette';
    const results = await t.translateBatch([input]);
    const out = results[0];
    assert('no __SC_ placeholders in output', !out.includes('__SC_'));
    assert('no __GL_ placeholders in output', !out.includes('__GL_'));
    assert('shortcode preserved in combined input', out.includes('[product id=5]'));
    assert('mustache preserved in combined input', out.includes('{{promo}}'));
    assert('glossary restored in combined input', out.includes('egzoszkielet'));
  }

  // --- totalChars counter increments ---
  {
    const t2 = makeTranslator();
    const text = 'Bonjour exosquelette';
    await t2.translateBatch([text]);
    assert('totalChars tracks original length', t2.totalChars === text.length);
  }

  // --- translateOne convenience wrapper ---
  {
    const t3 = makeTranslator();
    const result = await t3.translateOne('Exosquelette test');
    assert('translateOne returns single string', typeof result === 'string');
    assert('translateOne applies glossary', result === 'Egzoszkielet test');
  }

  process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
  else process.stdout.write('OK\n');
}

run().catch(err => {
  process.stderr.write(`UNCAUGHT: ${err.message}\n${err.stack}\n`);
  process.exit(1);
});
