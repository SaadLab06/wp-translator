'use strict';

const assert = require('node:assert');
const { slugifyPL, disambiguate } = require('../src/slug-translator');

// Test 1: Polish transliteration with accent
{
  const result = slugifyPL('Égzoszkielet médical');
  assert.strictEqual(result, 'egzoszkielet-medical', `Test 1 failed: got "${result}"`);
}

// Test 2: Polish special chars
{
  const result = slugifyPL('Łódź');
  assert.strictEqual(result, 'lodz', `Test 2 failed: got "${result}"`);
}

// Test 3: disambiguate — collision on base slug
{
  const result = disambiguate('foo', new Set(['foo']));
  assert.strictEqual(result, 'foo-2', `Test 3 failed: got "${result}"`);
}

// Test 4: disambiguate — multiple collisions
{
  const result = disambiguate('foo', new Set(['foo', 'foo-2', 'foo-3']));
  assert.strictEqual(result, 'foo-4', `Test 4 failed: got "${result}"`);
}

// Test 5: disambiguate — no collision
{
  const result = disambiguate('foo', new Set());
  assert.strictEqual(result, 'foo', `Test 5 failed: got "${result}"`);
}

process.stdout.write('OK\n');
