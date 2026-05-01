'use strict';

async function run(ctx) {
  const { wpClient, logger, opts, redirectWriter } = ctx;

  if (!redirectWriter) {
    logger.warn('redirects_runner.no_writer', { message: 'redirectWriter not provided in context' });
    return;
  }

  const pending = redirectWriter.loadPending();

  if (!pending || pending.length === 0) {
    logger.warn('redirects_runner.empty', {
      message: 'no redirects collected — did you run other scopes first?',
    });
    return;
  }

  const mode = (opts && opts.htaccessRedirects) ? 'htaccess' : 'db';

  try {
    const count = await redirectWriter.flush(wpClient, mode);
    logger.info('redirects_runner.done', { message: `flushed ${count} redirect(s) via mode=${mode}` });
  } catch (err) {
    logger.error('redirects_runner.flush_error', { message: err.message });
  }
}

module.exports = run;
