'use strict';

const LIMITS = {
  title: 60,
  description: 155,
  og_title: 60,
  og_description: 155,
};

/**
 * Trim translated text at a word boundary not exceeding maxLen.
 */
function trimAtWord(text, maxLen) {
  if (text.length <= maxLen) return text;
  const sub = text.slice(0, maxLen);
  const lastSpace = sub.lastIndexOf(' ');
  return lastSpace > 0 ? sub.slice(0, lastSpace) : sub;
}

/**
 * Translate a single SEO field, enforcing the char limit.
 * Truncates at word boundary and logs a warning if over limit after translation.
 */
async function translateField(text, limit, kind, translator, logger) {
  if (!text) return text;
  let translated = await translator.translateOne(text);
  if (translated.length > limit) {
    translated = trimAtWord(translated, limit);
    if (logger) {
      logger.warn('seo_truncated', { kind, original: text, translated });
    }
  }
  return translated;
}

/**
 * Translate all SEO fields of a post's SEO payload.
 * post: result of wpClient.getSeo(id)
 * translator: Translator instance
 * logger: Logger instance (optional)
 *
 * Returns a new object with translated fields, preserving unrecognised keys.
 */
async function translateSeo(post, translator, logger) {
  const result = Object.assign({}, post);

  if (post.title !== undefined) {
    result.title = await translateField(post.title, LIMITS.title, 'title', translator, logger);
  }

  if (post.description !== undefined) {
    result.description = await translateField(
      post.description, LIMITS.description, 'description', translator, logger
    );
  }

  if (post.og_title !== undefined) {
    result.og_title = await translateField(
      post.og_title, LIMITS.og_title, 'og_title', translator, logger
    );
  }

  if (post.og_description !== undefined) {
    result.og_description = await translateField(
      post.og_description, LIMITS.og_description, 'og_description', translator, logger
    );
  }

  if (post.focus_keyword !== undefined && post.focus_keyword) {
    result.focus_keyword = await translator.translateOne(post.focus_keyword);
  }

  return result;
}

module.exports = { translateSeo, trimAtWord };
