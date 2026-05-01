'use strict';

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts } = ctx;

  let attachments;
  try {
    attachments = await wpClient.fetchPostsByType('attachment');
  } catch (err) {
    logger.error('media_runner.fetch_list', { message: err.message });
    return;
  }

  logger.info('media_runner.start', { message: `count=${attachments.length}` });

  for (const att of attachments) {
    const id = att.id;
    try {
      if (opts && opts.resume && manifest.isDone(`media:${id}`)) {
        logger.bump('skipped');
        continue;
      }

      const fields = await wpClient.getMediaAlt(id);

      // Skip if all four fields are empty
      const { alt, title, caption, description } = fields;
      if (!alt && !title && !caption && !description) {
        continue;
      }

      backup.saveOriginal('media', id, fields);

      if (opts && opts.dry) {
        logger.info('media_runner.dry', { message: `id=${id}` });
        continue;
      }

      // Batch translate non-empty fields
      const fieldNames = ['alt', 'title', 'caption', 'description'];
      const toTranslate = fieldNames.filter(f => fields[f]);
      const texts = toTranslate.map(f => fields[f]);
      const translated = await translator.translateBatch(texts);

      const updated = Object.assign({}, fields);
      toTranslate.forEach((f, i) => {
        updated[f] = translated[i];
      });

      await wpClient.setMediaAlt(id, updated);

      manifest.markDone(`media:${id}`);
      logger.bump('translated');
      logger.info('media_runner.done', { message: `id=${id}` });
    } catch (err) {
      logger.error('media_runner.item_error', { message: err.message, id });
      logger.bump('errors');
    }
  }
}

module.exports = run;
