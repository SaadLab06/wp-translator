'use strict';

const path = require('path');
const fs = require('fs');

const GLOSSARY_PATH = path.resolve(__dirname, '..', 'config', 'glossary-fr-pl.json');

let _entries = null;

function _load() {
  if (_entries !== null) return;
  const raw = JSON.parse(fs.readFileSync(GLOSSARY_PATH, 'utf8'));
  const terms = raw.terms || {};
  _entries = Object.keys(terms)
    .map(fr => ({ fr, pl: terms[fr] }))
    .sort((a, b) => b.fr.length - a.fr.length);
}

/**
 * Returns [{fr, pl}] sorted by FR length descending.
 */
function getEntries() {
  _load();
  return _entries.slice();
}

/**
 * Replace FR glossary terms in text with PL equivalents (client-side swap).
 * map is the placeholder map used by translator.js; pass {} if standalone.
 */
function applyForward(text) {
  _load();
  let result = text;
  for (const { fr, pl } of _entries) {
    const escaped = fr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'g');
    const replacement = pl !== '' ? pl : fr;
    result = result.replace(re, replacement);
  }
  return result;
}

/**
 * Reverse: replace PL glossary values back with FR originals.
 * mapping is [{fr, pl}] — same shape as getEntries().
 */
function applyReverse(text, mapping) {
  if (!mapping || !mapping.length) return text;
  let result = text;
  // Process longer PL strings first to avoid partial replacements
  const sorted = mapping.slice().sort((a, b) => b.pl.length - a.pl.length);
  for (const { fr, pl } of sorted) {
    if (!pl) continue;
    const escaped = pl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'g');
    result = result.replace(re, fr);
  }
  return result;
}

module.exports = { getEntries, applyForward, applyReverse };
