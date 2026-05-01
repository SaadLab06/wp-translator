'use strict';

let slugifyFn;
try {
  const slugTranslator = require('./slug-translator');
  slugifyFn = slugTranslator.slugifyPL;
} catch (_) {
  const slugify = require('slugify');
  slugifyFn = (text) => slugify(text, { lower: true, strict: true, locale: 'pl' });
}

const MAX_SLUG_ATTEMPTS = 5;

/**
 * Translate a single taxonomy term.
 * @param {object} opts
 * @param {string} opts.taxonomy
 * @param {number} opts.id
 * @param {object} opts.wpClient
 * @param {object} opts.translator
 * @param {object} opts.logger
 */
async function translateTerm(opts) {
  const { taxonomy, id, wpClient, translator, logger } = opts;

  let term;
  try {
    term = await wpClient.getTerm(taxonomy, id);
  } catch (err) {
    if (logger) logger.error('term-translator:getTerm', { taxonomy, id, msg: err.message });
    throw err;
  }

  const name = (term.name || '').trim();
  if (!name) {
    if (logger) logger.warn('term-translator:empty-name', { taxonomy, id });
    return null;
  }

  const description = (term.description || '').trim();

  const inputs = [name, description];
  let results;
  try {
    results = await translator.translateBatch(inputs, {});
  } catch (err) {
    if (logger) logger.error('term-translator:translateBatch', { taxonomy, id, msg: err.message });
    throw err;
  }

  const translatedName = results[0] || name;
  const translatedDescription = results[1] || description;
  const baseSlug = slugifyFn(translatedName);

  let updated;
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt++) {
    const slug = attempt === 1 ? baseSlug : `${baseSlug}-${attempt}`;
    try {
      updated = await wpClient.setTerm(taxonomy, id, {
        name: translatedName,
        description: translatedDescription,
        slug,
      });
      break;
    } catch (err) {
      const status = err.response ? err.response.status : (err.message && err.message.startsWith('HTTP 409') ? 409 : null);
      const is409 = status === 409 || (err.message && err.message.includes('409'));
      if (is409 && attempt < MAX_SLUG_ATTEMPTS) {
        if (logger) logger.warn('term-translator:slug-collision', { taxonomy, id, slug, attempt });
        continue;
      }
      if (logger) logger.error('term-translator:setTerm', { taxonomy, id, slug, attempt, msg: err.message });
      throw err;
    }
  }

  return updated;
}

module.exports = { translateTerm };
