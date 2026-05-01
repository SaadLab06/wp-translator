'use strict';

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, opts } = ctx;

  let items;
  try {
    items = await wpClient.fetchPostsByType('nav_menu_item');
  } catch (err) {
    logger.error('menus_runner.fetch_list', { message: err.message });
    return;
  }

  logger.info('menus_runner.start', { message: `count=${items.length}` });

  for (const item of items) {
    const id = item.id;
    try {
      if (opts && opts.resume && manifest.isDone(`menu:${id}`)) {
        logger.bump('skipped');
        continue;
      }

      const fields = await wpClient.getMenuItem(id);
      backup.saveOriginal('menu', id, fields);

      if (opts && opts.dry) {
        logger.info('menus_runner.dry', { message: `id=${id}` });
        continue;
      }

      // Only translate these three fields; preserve url, object_id, type, etc.
      const translatableKeys = ['title', 'attr_title', 'description'];
      const toTranslate = translatableKeys.filter(k => fields[k] && fields[k].trim());
      const texts = toTranslate.map(k => fields[k]);

      if (toTranslate.length === 0) {
        continue;
      }

      const translated = await translator.translateBatch(texts);

      const updated = Object.assign({}, fields);
      toTranslate.forEach((k, i) => {
        updated[k] = translated[i];
      });

      await wpClient.setMenuItem(id, updated);

      manifest.markDone(`menu:${id}`);
      logger.bump('translated');
      logger.info('menus_runner.done', { message: `id=${id}` });
    } catch (err) {
      logger.error('menus_runner.item_error', { message: err.message, id });
      logger.bump('errors');
    }
  }
}

module.exports = run;
