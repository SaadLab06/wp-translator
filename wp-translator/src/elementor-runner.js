'use strict';

const crypto = require('crypto');
const { extract, apply } = require('./elementor-walker');

function hash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, config, opts } = ctx;
  const { dry = false, pageId, force = false, unknownWidgets = 'warn' } = opts || {};
  const postTypes = (config && config.postTypes) ? config.postTypes : ['page', 'post'];

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const postType of postTypes) {
    let posts;
    try {
      posts = await wpClient.fetchPostsByType(postType);
    } catch (err) {
      logger.error('elementor-runner:fetchPostsByType', { postType, msg: err.message });
      continue;
    }

    if (pageId) {
      posts = posts.filter(p => String(p.id) === String(pageId));
    }

    for (const post of posts) {
      const id = post.id;
      const typeId = `elementor:${id}`;
      try {
        let data;
        try {
          data = await wpClient.getElementor(id);
        } catch (err) {
          if (err.response && err.response.status === 404) {
            logger.info('elementor-runner:skip-no-meta', { id });
            skipped++;
            continue;
          }
          if (/No _elementor_data meta/i.test(err.message || '') || /Resource not found/i.test(err.message || '')) {
            logger.info('elementor-runner:skip-no-meta', { id });
            skipped++;
            continue;
          }
          logger.error('elementor-runner:getElementor', { id, msg: err.message });
          failed++;
          continue;
        }

        if (!data || data.elementor_data === null || data.elementor_data === undefined) {
          logger.info('elementor-runner:skip-no-elementor', { id });
          skipped++;
          continue;
        }

        let elementorData;
        try {
          elementorData = typeof data.elementor_data === 'string'
            ? JSON.parse(data.elementor_data)
            : data.elementor_data;
        } catch (_) {
          logger.warn('elementor-runner:parse-error', { id });
          failed++;
          continue;
        }

        if (!Array.isArray(elementorData) || elementorData.length === 0) {
          skipped++;
          continue;
        }

        const originalHash = hash(elementorData);
        const manifestStatus = manifest.check(typeId, originalHash);

        if (!force && manifestStatus === 'skip') {
          logger.info('elementor-runner:skip-idempotent', { id });
          skipped++;
          continue;
        }

        if (manifestStatus === 'drift') {
          logger.warn('elementor-runner:drift', { id });
        }

        const backupPath = backup.saveOriginal('elementor', id, elementorData);

        const { strings, unknown } = extract(elementorData, {
          unknownWidgets,
          logger,
          siteName: config && config.WP_SITE_NAME,
        });

        if (strings.length === 0) {
          logger.info('elementor-runner:no-strings', { id });
          skipped++;
          continue;
        }

        if (dry) {
          logger.info('elementor-runner:dry', { id, strings: strings.length });
          logger.bump('would_translate', strings.length);
          const sample = strings.slice(0, 3).map(s => s.text.slice(0, 80));
          logger.bump('would_chars', strings.reduce((a, s) => a + s.text.length, 0));
          if (sample.length) logger.info('elementor-runner:dry-sample', { id, sample });
          skipped++;
          continue;
        }

        const texts = strings.map(s => s.text);
        let translated;
        try {
          translated = await translator.translateBatch(texts, { tagHandling: 'html' });
        } catch (err) {
          logger.error('elementor-runner:translateBatch', { id, msg: err.message });
          failed++;
          continue;
        }

        const translationMap = new Map();
        strings.forEach((s, i) => {
          translationMap.set(s.widgetId + '::' + s.fieldPath, translated[i]);
        });

        const newData = apply(elementorData, translationMap);

        try {
          await wpClient.setElementor(id, newData);
        } catch (err) {
          logger.error('elementor-runner:setElementor', { id, msg: err.message });
          failed++;
          continue;
        }

        const translatedHash = hash(newData);
        manifest.mark(typeId, { originalHash, translatedHash, originalBackupPath: backupPath, status: 'translated' });
        logger.info('elementor-runner:done', { id, strings: strings.length });
        logger.bump('translated', strings.length);
        processed++;
      } catch (err) {
        logger.error('elementor-runner:unexpected', { id, msg: err.message });
        failed++;
      }
    }
  }

  return { processed, skipped, failed };
}

module.exports = { run };
