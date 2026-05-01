'use strict';

const crypto = require('crypto');
const { translateProduct } = require('./wc-translator');

function hash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts, redirectWriter } = ctx;
  const { dry = false, pageId, force = false } = opts || {};

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  let products;
  try {
    products = await wpClient.fetchPostsByType('product');
  } catch (err) {
    logger.error('products-runner:fetchPostsByType', { msg: err.message });
    return { processed, skipped, failed };
  }

  if (pageId) {
    products = products.filter(p => String(p.id) === String(pageId));
  }

  for (const product of products) {
    const id = product.id;
    const typeId = `product:${id}`;
    try {
      let productData;
      try {
        productData = await wpClient.getProduct(id);
      } catch (err) {
        logger.error('products-runner:getProduct', { id, msg: err.message });
        failed++;
        continue;
      }

      if (!productData) {
        failed++;
        continue;
      }

      const originalHash = hash(productData);
      const manifestStatus = manifest.check(typeId, originalHash);

      if (!force && manifestStatus === 'skip') {
        logger.info('products-runner:skip-idempotent', { id });
        skipped++;
        continue;
      }

      if (manifestStatus === 'drift') {
        logger.warn('products-runner:drift', { id });
      }

      const backupPath = backup.saveOriginal('product', id, productData);

      if (dry) {
        logger.info('products-runner:dry', { id });
        skipped++;
        continue;
      }

      let updated;
      try {
        updated = await translateProduct({ id, wpClient, translator, logger, redirectWriter });
      } catch (err) {
        logger.error('products-runner:translateProduct', { id, msg: err.message });
        failed++;
        continue;
      }

      const translatedHash = hash(updated || {});
      manifest.mark(typeId, { originalHash, translatedHash, originalBackupPath: backupPath, status: 'translated' });
      logger.info('products-runner:done', { id });
      logger.bump('translated', 1);
      processed++;
    } catch (err) {
      logger.error('products-runner:unexpected', { id, msg: err.message });
      failed++;
    }
  }

  return { processed, skipped, failed };
}

module.exports = { run };
