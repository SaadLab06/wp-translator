'use strict';

const axios = require('axios');
const { translate: googleTranslate } = require('@vitalets/google-translate-api');

const MOCK_DEEPL_PORT = process.env.MOCK_DEEPL_PORT || 3399;

// DeepL batch limits
const MAX_TEXTS_PER_REQUEST = 50;
const MAX_BODY_BYTES = 128 * 1024;

const RETRY_DELAYS = [50, 200, 800];

class Translator {
  constructor(config, glossary, opts = {}) {
    this._config = config;
    this._glossary = glossary || { terms: {} };
    this._mock = !!(opts.mock);
    this.totalChars = 0;
    this._requestCount = 0;
  }

  // -------------------------------------------------------------------------
  // Pre-processing: swap glossary terms, shortcodes, Gutenberg block comments
  // -------------------------------------------------------------------------

  _swapGlossary(text, map) {
    const terms = this._glossary.terms || {};
    let result = text;
    let idx = map.gl ? map.gl.length : 0;
    if (!map.gl) map.gl = [];

    for (const frTerm of Object.keys(terms)) {
      // Word-boundary aware, exact case match
      const escaped = frTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'g');
      result = result.replace(re, () => {
        const placeholder = `__GL_${idx}__`;
        map.gl.push({ placeholder, fr: frTerm, pl: terms[frTerm] });
        idx++;
        return placeholder;
      });
    }
    return result;
  }

  _restoreGlossary(text, map) {
    if (!map.gl) return text;
    let result = text;
    // Restore in reverse order to preserve indices
    for (let i = map.gl.length - 1; i >= 0; i--) {
      const { placeholder, fr, pl } = map.gl[i];
      // Empty PL means keep the original FR token unchanged
      const replacement = pl !== '' ? pl : fr;
      result = result.split(placeholder).join(replacement);
    }
    return result;
  }

  _swapShortcodes(text, map) {
    if (!map.sc) map.sc = [];
    let idx = map.sc.length;

    function replacer(match) {
      const placeholder = `__SC_${idx}__`;
      map.sc.push({ placeholder, value: match });
      idx++;
      return placeholder;
    }

    // [shortcode ...] and {{mustache}}
    let result = text.replace(/\[[^\[\]]+\]/g, replacer);
    result = result.replace(/\{\{[^{}]+\}\}/g, replacer);
    return result;
  }

  _restoreShortcodes(text, map) {
    if (!map.sc) return text;
    let result = text;
    for (let i = map.sc.length - 1; i >= 0; i--) {
      const { placeholder, value } = map.sc[i];
      result = result.split(placeholder).join(value);
    }
    return result;
  }

  _swapBlocks(text, map) {
    if (!map.bk) map.bk = [];
    let idx = map.bk.length;

    // Gutenberg block comments: <!-- wp:block --> and <!-- /wp:block -->
    const blockRe = /<!--\s*\/?wp:[\w/-]+(\s+\{[^}]*\})?\s*\/?-->/g;

    let result = text.replace(blockRe, (match) => {
      const placeholder = `__BK_${idx}__`;
      map.bk.push({ placeholder, value: match });
      idx++;
      return placeholder;
    });
    return result;
  }

  _restoreBlocks(text, map) {
    if (!map.bk) return text;
    let result = text;
    for (let i = map.bk.length - 1; i >= 0; i--) {
      const { placeholder, value } = map.bk[i];
      result = result.split(placeholder).join(value);
    }
    return result;
  }

  _preProcess(text) {
    const map = {};
    let t = this._swapGlossary(text, map);
    t = this._swapShortcodes(t, map);
    t = this._swapBlocks(t, map);
    return { processed: t, map };
  }

  _postProcess(translated, map) {
    let t = this._restoreBlocks(translated, map);
    t = this._restoreShortcodes(t, map);
    t = this._restoreGlossary(t, map);
    return t;
  }

  // -------------------------------------------------------------------------
  // DeepL API call (single batch, already split by caller)
  // -------------------------------------------------------------------------

  async _callDeepl(texts) {
    const endpoint = this._mock
      ? `http://localhost:${MOCK_DEEPL_PORT}/translate`
      : this._config.deeplEndpoint;

    const params = new URLSearchParams();
    for (const t of texts) {
      params.append('text', t);
    }
    params.append('source_lang', this._config.sourceLang);
    params.append('target_lang', this._config.targetLang);
    params.append('tag_handling', 'html');
    params.append('preserve_formatting', '1');

    const headers = this._mock
      ? {}
      : { Authorization: `DeepL-Auth-Key ${this._config.deeplApiKey}` };

    let lastErr;
    for (let attempt = 0; attempt < RETRY_DELAYS.length + 1; attempt++) {
      try {
        const res = await axios.post(endpoint, params.toString(), {
          headers: {
            ...headers,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          timeout: 60000,
        });
        this._requestCount++;
        return res.data.translations.map(t => t.text);
      } catch (err) {
        lastErr = err;
        const status = err.response ? err.response.status : 0;
        if ((status === 429 || status >= 500) && attempt < RETRY_DELAYS.length) {
          await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt]));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  // -------------------------------------------------------------------------
  // Backend router
  // -------------------------------------------------------------------------

  async _callBackend(backend, texts) {
    switch (backend) {
      case 'deepl':        return this._callDeepl(texts);
      case 'google':       return this._callGoogle(texts);
      case 'mymemory':     return this._callMyMemory(texts);
      case 'libretranslate': return this._callLibreTranslate(texts);
      default: throw new Error(`Unknown translate backend: ${backend}`);
    }
  }

  // -------------------------------------------------------------------------
  // Google Translate (free, no key required)
  // -------------------------------------------------------------------------

  async _callGoogle(texts) {
    const from = this._config.sourceLang.toLowerCase();
    const to = this._config.targetLang.toLowerCase();

    // Join all texts into one request using numeric tokens Google preserves
    const SEP = '|||';
    const tagged = texts.map((t, i) => `${SEP}${i}${SEP} ${t}`);
    const combined = tagged.join(`\n${SEP}${texts.length}${SEP}\n`);

    let lastErr;
    for (let attempt = 0; attempt < RETRY_DELAYS.length + 1; attempt++) {
      try {
        const res = await googleTranslate(combined, { from, to });
        this._requestCount++;
        // Split result back by separator pattern
        const parts = res.text.split(/\n?\|\|\|\d+\|\|\|\n?/);
        // parts[0] is empty (before first token), parts[1..n] are translations
        const translated = parts.slice(1).map(s => s.replace(/^\s+/, ''));
        // Small polite delay between batch calls
        await new Promise(r => setTimeout(r, 5000));

        if (translated.length === texts.length) {
          return translated;
        }
        // Separator was mangled — fall back to one-by-one with longer delay
        return this._callGoogleOneByOne(texts, from, to);
      } catch (err) {
        lastErr = err;
        if (attempt < RETRY_DELAYS.length) {
          await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt] * 10));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  async _callGoogleOneByOne(texts, from, to) {
    const results = [];
    for (let i = 0; i < texts.length; i++) {
      const res = await googleTranslate(texts[i], { from, to });
      results.push(res.text);
      if (i < texts.length - 1) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }
    return results;
  }

  // -------------------------------------------------------------------------
  // MyMemory (free, 5K chars/day anonymous, 10K/day with email in config)
  // -------------------------------------------------------------------------

  async _callMyMemory(texts) {
    const from = this._config.sourceLang.toLowerCase();
    const to = this._config.targetLang.toLowerCase();
    const langpair = `${from}|${to}`;
    const email = this._config.myMemoryEmail || '';
    const results = [];

    for (let i = 0; i < texts.length; i++) {
      const params = new URLSearchParams({ q: texts[i], langpair });
      if (email) params.append('de', email);

      let lastErr;
      for (let attempt = 0; attempt < RETRY_DELAYS.length + 1; attempt++) {
        try {
          const res = await axios.get(
            `https://api.mymemory.translated.net/get?${params.toString()}`,
            { timeout: 30000 }
          );
          const data = res.data;
          if (data.responseStatus !== 200) {
            throw new Error(`MyMemory error: ${data.responseDetails}`);
          }
          results.push(data.responseData.translatedText);
          this._requestCount++;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < RETRY_DELAYS.length) {
            await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt] * 5));
            continue;
          }
          throw err;
        }
      }

      if (i < texts.length - 1) {
        await new Promise(r => setTimeout(r, 500));
      }
    }
    return results;
  }

  // -------------------------------------------------------------------------
  // LibreTranslate (free public instances, no key needed)
  // -------------------------------------------------------------------------

  async _callLibreTranslate(texts) {
    const url = (this._config.libreTranslateUrl || 'https://translate.argosopentech.com').replace(/\/$/, '') + '/translate';
    const from = this._config.sourceLang.toLowerCase();
    const to = this._config.targetLang.toLowerCase();
    const results = [];

    for (let i = 0; i < texts.length; i++) {
      let lastErr;
      for (let attempt = 0; attempt < RETRY_DELAYS.length + 1; attempt++) {
        try {
          const res = await axios.post(url, {
            q: texts[i],
            source: from,
            target: to,
            format: 'text',
            api_key: this._config.libreTranslateApiKey || '',
          }, { timeout: 30000 });
          results.push(res.data.translatedText);
          this._requestCount++;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < RETRY_DELAYS.length) {
            await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt] * 5));
            continue;
          }
          throw err;
        }
      }

      if (i < texts.length - 1) {
        await new Promise(r => setTimeout(r, 300));
      }
    }
    return results;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Translate a batch of strings.
   * opts.mock overrides the constructor mock flag if needed.
   */
  async translateBatch(texts, opts = {}) {
    if (!texts || texts.length === 0) return [];

    // Pre-process each text
    const entries = texts.map(t => this._preProcess(t));
    const processed = entries.map(e => e.processed);

    // Count chars before placeholder substitution (use original texts)
    const charCount = texts.reduce((sum, t) => sum + t.length, 0);
    this.totalChars += charCount;

    // Split into batches respecting DeepL limits
    const batches = [];
    let batch = [];
    let batchBytes = 0;

    for (const text of processed) {
      const textBytes = Buffer.byteLength(text, 'utf8') + 7; // "text[]=" prefix
      if (
        batch.length > 0 &&
        (batch.length >= MAX_TEXTS_PER_REQUEST || batchBytes + textBytes > MAX_BODY_BYTES)
      ) {
        batches.push(batch);
        batch = [];
        batchBytes = 0;
      }
      batch.push(text);
      batchBytes += textBytes;
    }
    if (batch.length > 0) batches.push(batch);

    // Call translation API for each batch — with auto-fallback across backends
    const backend = this._config.translateBackend || 'deepl';
    // libretranslate only in auto sequence if a custom URL is explicitly configured
    const hasLibre = !!(this._config.libreTranslateUrl && this._config.libreTranslateUrl !== 'https://translate.argosopentech.com');
    const autoOrder = ['deepl', 'google', 'mymemory', ...(hasLibre ? ['libretranslate'] : [])];
    const sequence = backend === 'auto' ? autoOrder : [backend];

    const translatedProcessed = [];
    for (const b of batches) {
      let translated = null;
      let lastErr;
      for (const be of sequence) {
        try {
          translated = await this._callBackend(be, b);
          break;
        } catch (err) {
          lastErr = err;
          // try next backend
        }
      }
      if (!translated) throw lastErr;
      translatedProcessed.push(...translated);
    }

    // Post-process: restore placeholders
    return translatedProcessed.map((t, i) => this._postProcess(t, entries[i].map));
  }

  async translateOne(text) {
    const results = await this.translateBatch([text]);
    return results[0];
  }

  get deeplRequestCount() {
    return this._requestCount;
  }
}

module.exports = { Translator };
