'use strict';

const path = require('path');
const fs = require('fs');

const DEFAULT_POST_TYPES = [
  'page', 'post', 'product', 'elementor_library', 'elementskit_content',
  'sp_accordion_faqs', 'brand_section', 'section', 'e-floating-buttons',
  'wp_block',
];

const REQUIRED_BASE = [
  'SITE_NAME', 'WP_BASE_URL', 'WP_USER', 'WP_APP_PASSWORD',
  'SOURCE_LANG', 'TARGET_LANG',
];
const REQUIRED_DEEPL = ['DEEPL_API_KEY', 'DEEPL_ENDPOINT'];

function loadConfig() {
  require('dotenv').config();

  const backend = (process.env.TRANSLATE_BACKEND || 'deepl').toLowerCase();
  const required = backend === 'google' ? REQUIRED_BASE : [...REQUIRED_BASE, ...REQUIRED_DEEPL];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`);
  }

  const baseUrl = process.env.WP_BASE_URL.replace(/\/+$/, '');

  if (!baseUrl.startsWith('https://')) {
    throw new Error(`WP_BASE_URL must start with https:// (got: ${baseUrl})`);
  }

  const postTypes = process.env.WP_POST_TYPES
    ? process.env.WP_POST_TYPES.split(',').map(s => s.trim()).filter(Boolean)
    : DEFAULT_POST_TYPES;

  const glossaryPath = path.resolve(__dirname, '..', 'config', 'glossary-fr-pl.json');
  let glossary = { terms: {} };
  if (fs.existsSync(glossaryPath)) {
    try {
      glossary = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
    } catch (e) {
      // malformed glossary is non-fatal — proceed with empty terms
    }
  }
  if (!glossary.terms || typeof glossary.terms !== 'object') {
    glossary.terms = {};
  }

  return Object.freeze({
    siteName: process.env.SITE_NAME,
    wpBaseUrl: baseUrl,
    wpUser: process.env.WP_USER,
    wpAppPassword: process.env.WP_APP_PASSWORD,
    deeplApiKey: process.env.DEEPL_API_KEY || '',
    deeplEndpoint: process.env.DEEPL_ENDPOINT || '',
    sourceLang: process.env.SOURCE_LANG,
    targetLang: process.env.TARGET_LANG,
    translateBackend: backend,
    myMemoryEmail: process.env.MYMEMORY_EMAIL || '',
    libreTranslateUrl: process.env.LIBRETRANSLATE_URL || 'https://translate.argosopentech.com',
    libreTranslateApiKey: process.env.LIBRETRANSLATE_API_KEY || '',
    postTypes,
    glossary,
  });
}

module.exports = { loadConfig };
