'use strict';

const { translateForm } = require('./cf7-translator');

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts } = ctx;

  let forms;
  try {
    forms = await wpClient.getCf7List();
  } catch (err) {
    logger.error('cf7_runner.fetch_list', { message: err.message });
    return;
  }

  logger.info('cf7_runner.start', { message: `count=${forms.length}` });

  for (const form of forms) {
    const id = form.id;
    try {
      if (opts && opts.resume && manifest.isDone(`cf7:${id}`)) {
        logger.bump('skipped');
        continue;
      }

      const payload = await wpClient.getCf7(id);
      backup.saveOriginal('cf7', id, payload);

      if (opts && opts.dry) {
        logger.info('cf7_runner.dry', { message: `id=${id}` });
        continue;
      }

      const translated = await translateForm(payload, translator);
      await wpClient.setCf7(id, translated);

      manifest.markDone(`cf7:${id}`);
      logger.bump('translated');
      logger.info('cf7_runner.done', { message: `id=${id}` });
    } catch (err) {
      logger.error('cf7_runner.item_error', { message: err.message, id });
      logger.bump('errors');
    }
  }
}

module.exports = run;
