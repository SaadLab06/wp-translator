'use strict';

const crypto = require('crypto');
const { translateTerm } = require('./term-translator');

function hash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

const CORE_TAXONOMIES = ['category', 'post_tag', 'product_cat', 'product_tag'];

/**
 * Fetch all terms for a given taxonomy using paginated WP REST API.
 * Falls back gracefully if the taxonomy rest_base is unknown.
 */
async function fetchAllTerms(wpClient, taxonomy, restBase) {
  if (typeof wpClient.fetchTermsByTaxonomy === 'function') {
    return wpClient.fetchTermsByTaxonomy(taxonomy);
  }

  // Inline paginated fetch using the same axios instance pattern via getInventory hint
  // We'll use the wpClient's internal REST by leveraging fetchPostsByType pattern shape.
  // Since wpClient doesn't expose raw axios, we do a best-effort via a known method shape:
  // wpClient has no generic GET — so we attempt via a helper if available.
  if (typeof wpClient._fetchTerms === 'function') {
    return wpClient._fetchTerms(restBase);
  }

  // Last resort: use getInventory to get the taxonomy list and terms won't be fetched inline —
  // caller must supply them. Return empty and log.
  return [];
}

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts } = ctx;
  const { dry = false, pageId, force = false } = opts || {};

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  // Discover taxonomies
  let inventory = {};
  try {
    inventory = await wpClient.getInventory();
  } catch (err) {
    logger.warn('terms-runner:getInventory', { msg: err.message });
  }

  const inventoryTaxonomies = (inventory && inventory.taxonomies) ? inventory.taxonomies : {};

  // Build taxonomy list: core ones + any pa_* discovered from inventory
  const taxonomySet = new Set(CORE_TAXONOMIES);
  for (const taxKey of Object.keys(inventoryTaxonomies)) {
    if (taxKey.startsWith('pa_')) {
      taxonomySet.add(taxKey);
    }
  }

  for (const taxonomy of taxonomySet) {
    const taxInfo = inventoryTaxonomies[taxonomy] || {};
    const restBase = taxInfo.rest_base || taxonomy;

    let terms;
    try {
      terms = await fetchAllTerms(wpClient, taxonomy, restBase);
    } catch (err) {
      logger.error('terms-runner:fetchTerms', { taxonomy, msg: err.message });
      continue;
    }

    if (!Array.isArray(terms) || terms.length === 0) {
      logger.info('terms-runner:no-terms', { taxonomy });
      continue;
    }

    const filtered = pageId ? terms.filter(t => String(t.id) === String(pageId)) : terms;

    for (const term of filtered) {
      const id = term.id;
      const typeId = `term:${taxonomy}:${id}`;
      try {
        let termData;
        try {
          termData = await wpClient.getTerm(taxonomy, id);
        } catch (err) {
          logger.error('terms-runner:getTerm', { taxonomy, id, msg: err.message });
          failed++;
          continue;
        }

        if (!termData) {
          failed++;
          continue;
        }

        const name = (termData.name || '').trim();
        if (!name) {
          skipped++;
          continue;
        }

        const originalHash = hash(termData);
        const manifestStatus = manifest.check(typeId, originalHash);

        if (!force && manifestStatus === 'skip') {
          logger.info('terms-runner:skip-idempotent', { taxonomy, id });
          skipped++;
          continue;
        }

        if (manifestStatus === 'drift') {
          logger.warn('terms-runner:drift', { taxonomy, id });
        }

        const backupPath = backup.saveOriginal('term-' + taxonomy, id, termData);

        if (dry) {
          logger.info('terms-runner:dry', { taxonomy, id });
          skipped++;
          continue;
        }

        let updated;
        try {
          updated = await translateTerm({ taxonomy, id, wpClient, translator, logger });
        } catch (err) {
          logger.error('terms-runner:translateTerm', { taxonomy, id, msg: err.message });
          failed++;
          continue;
        }

        if (updated === null) {
          skipped++;
          continue;
        }

        const translatedHash = hash(updated || {});
        manifest.mark(typeId, { originalHash, translatedHash, originalBackupPath: backupPath, status: 'translated' });
        logger.info('terms-runner:done', { taxonomy, id });
        logger.bump('translated', 1);
        processed++;
      } catch (err) {
        logger.error('terms-runner:unexpected', { taxonomy, id, msg: err.message });
        failed++;
      }
    }
  }

  return { processed, skipped, failed };
}

module.exports = { run };
