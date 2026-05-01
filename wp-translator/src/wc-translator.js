'use strict';

let slugifyFn;
try {
  const slugTranslator = require('./slug-translator');
  slugifyFn = slugTranslator.slugifyPL;
} catch (_) {
  const slugify = require('slugify');
  slugifyFn = (text) => slugify(text, { lower: true, strict: true, locale: 'pl' });
}

const MAX_NAME_LEN = 120;

/**
 * Translate a single WooCommerce product.
 * @param {object} opts
 * @param {number} opts.id
 * @param {object} opts.wpClient
 * @param {object} opts.translator
 * @param {object} opts.logger
 * @param {object} [opts.redirectWriter]
 */
async function translateProduct(opts) {
  const { id, wpClient, translator, logger, redirectWriter } = opts;

  let product;
  try {
    product = await wpClient.getProduct(id);
  } catch (err) {
    if (logger) logger.error('wc-translator:getProduct', { id, msg: err.message });
    throw err;
  }

  const name = (product.name || '').trim();
  const description = (product.description || '').trim();
  const shortDescription = (product.short_description || '').trim();
  const purchaseNote = (product.purchase_note || '').trim();
  const oldSlug = product.slug || '';

  const inputs = [name, description, shortDescription, purchaseNote];
  let results;
  try {
    results = await translator.translateBatch(inputs, { tagHandling: 'html' });
  } catch (err) {
    if (logger) logger.error('wc-translator:translateBatch', { id, msg: err.message });
    throw err;
  }

  let translatedName = results[0] || name;
  if (translatedName.length > MAX_NAME_LEN) {
    if (logger) logger.warn('wc-translator:name-too-long', { id, length: translatedName.length });
  }

  const newSlug = slugifyFn(translatedName);

  const fields = {
    name: translatedName,
    description: results[1] || description,
    short_description: results[2] || shortDescription,
    purchase_note: results[3] || purchaseNote,
    slug: newSlug,
  };

  let updated;
  try {
    updated = await wpClient.setProduct(id, fields);
  } catch (err) {
    if (logger) logger.error('wc-translator:setProduct', { id, msg: err.message });
    throw err;
  }

  if (redirectWriter && typeof redirectWriter.collect === 'function' && oldSlug && newSlug && oldSlug !== newSlug) {
    redirectWriter.collect({ from: '/' + oldSlug + '/', to: '/' + newSlug + '/', context: 'product' });
  }

  return updated;
}

module.exports = { translateProduct };
