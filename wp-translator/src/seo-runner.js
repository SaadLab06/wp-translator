'use strict';

const { translateSeo } = require('./seo-translator');

const SEO_POST_TYPES = ['product'];

async function run(ctx) {
  const { wpClient, translator, manifest, backup, logger, config, opts } = ctx;

  const postTypes = [
    ...(config.WP_POST_TYPES || ['post', 'page']),
    ...SEO_POST_TYPES,
  ];

  // Deduplicate
  const types = [...new Set(postTypes)];

  for (const postType of types) {
    let posts;
    try {
      posts = await wpClient.fetchPostsByType(postType);
    } catch (err) {
      logger.error('seo_runner.fetch_list', { message: err.message, postType });
      continue;
    }

    logger.info('seo_runner.type_start', { message: `postType=${postType} count=${posts.length}` });

    for (const post of posts) {
      const id = post.id;
      try {
        // Idempotency check
        if (opts && opts.resume && manifest.isDone(`seo:${id}`)) {
          logger.bump('skipped');
          continue;
        }

        const seoPayload = await wpClient.getSeo(id);
        backup.saveOriginal('seo', id, seoPayload);

        if (opts && opts.dry) {
          logger.info('seo_runner.dry', { message: `id=${id}` });
          continue;
        }

        const translated = await translateSeo(seoPayload, translator, logger);
        await wpClient.setSeo(id, translated);

        manifest.markDone(`seo:${id}`);
        logger.bump('translated');
        logger.info('seo_runner.done', { message: `id=${id}` });
      } catch (err) {
        logger.error('seo_runner.item_error', { message: err.message, id });
        logger.bump('errors');
      }
    }
  }
}

module.exports = run;
