'use strict';

const crypto = require('crypto');
const { translatePost } = require('./post-translator');

function hash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

const POST_TYPES = ['post', 'page'];

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts } = ctx;
  const { dry = false, pageId, force = false } = opts || {};

  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const postType of POST_TYPES) {
    let posts;
    try {
      posts = await wpClient.fetchPostsByType(postType);
    } catch (err) {
      logger.error('posts-runner:fetchPostsByType', { postType, msg: err.message });
      continue;
    }

    if (pageId) {
      posts = posts.filter(p => String(p.id) === String(pageId));
    }

    for (const post of posts) {
      const id = post.id;
      const typeId = `post:${id}`;
      try {
        let coreData;
        try {
          coreData = await wpClient.getCore(id);
        } catch (err) {
          logger.error('posts-runner:getCore', { id, msg: err.message });
          failed++;
          continue;
        }

        if (!coreData) {
          failed++;
          continue;
        }

        const originalHash = hash(coreData);
        const manifestStatus = manifest.check(typeId, originalHash);

        if (!force && manifestStatus === 'skip') {
          logger.info('posts-runner:skip-idempotent', { id });
          skipped++;
          continue;
        }

        if (manifestStatus === 'drift') {
          logger.warn('posts-runner:drift', { id });
        }

        const backupPath = backup.saveOriginal('post', id, coreData);

        if (dry) {
          logger.info('posts-runner:dry', { id });
          skipped++;
          continue;
        }

        let translated;
        try {
          translated = await translatePost({ post: coreData, translator, logger });
        } catch (err) {
          logger.error('posts-runner:translatePost', { id, msg: err.message });
          failed++;
          continue;
        }

        try {
          await wpClient.setCore(id, translated);
        } catch (err) {
          logger.error('posts-runner:setCore', { id, msg: err.message });
          failed++;
          continue;
        }

        const translatedHash = hash(translated);
        manifest.mark(typeId, { originalHash, translatedHash, originalBackupPath: backupPath, status: 'translated' });
        logger.info('posts-runner:done', { id });
        logger.bump('translated', 1);
        processed++;
      } catch (err) {
        logger.error('posts-runner:unexpected', { id, msg: err.message });
        failed++;
      }
    }
  }

  return { processed, skipped, failed };
}

module.exports = { run };
