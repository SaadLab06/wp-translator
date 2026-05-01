'use strict';

const BLOCK_RE = /<!--\s*\/?wp:[\w/-]+(?:\s+\{[^}]*\})?\s*\/?-->/g;
const MAX_TITLE_LEN = 200;

/**
 * Replace Gutenberg block comments with placeholders.
 * Returns { stripped, blocks } where blocks is an ordered array of original strings.
 */
function stripBlocks(html) {
  const blocks = [];
  const stripped = html.replace(BLOCK_RE, (match) => {
    const idx = blocks.length;
    blocks.push(match);
    return `__BK_${idx}__`;
  });
  return { stripped, blocks };
}

/**
 * Restore block comment placeholders.
 */
function restoreBlocks(text, blocks) {
  return text.replace(/__BK_(\d+)__/g, (_, idx) => blocks[parseInt(idx, 10)] || '');
}

/**
 * Translate a single post's core text fields.
 * @param {object} opts
 * @param {object} opts.post - { post_title, post_excerpt, post_content }
 * @param {object} opts.translator - Translator instance
 * @param {object} opts.logger - Logger instance
 * @returns {{ post_title, post_excerpt, post_content }}
 */
async function translatePost(opts) {
  const { post, translator, logger } = opts;
  const title = (post.post_title || '').trim();
  const excerpt = (post.post_excerpt || '').trim();
  const content = (post.post_content || '').trim();

  const { stripped: strippedContent, blocks } = stripBlocks(content);

  const inputs = [title, excerpt, strippedContent];
  let results;
  try {
    results = await translator.translateBatch(inputs, { tagHandling: 'html' });
  } catch (err) {
    if (logger) logger.error('post-translator:batch', { msg: err.message });
    throw err;
  }

  let translatedTitle = results[0] || title;
  if (translatedTitle.length > MAX_TITLE_LEN) {
    if (logger) logger.warn('post-translator:title-truncated', { original: translatedTitle.length, limit: MAX_TITLE_LEN });
    translatedTitle = translatedTitle.slice(0, MAX_TITLE_LEN);
  }

  const translatedExcerpt = results[1] || excerpt;
  const translatedContent = restoreBlocks(results[2] || strippedContent, blocks);

  return {
    post_title: translatedTitle,
    post_excerpt: translatedExcerpt,
    post_content: translatedContent,
  };
}

module.exports = { translatePost, stripBlocks, restoreBlocks };
