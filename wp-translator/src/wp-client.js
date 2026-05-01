'use strict';

const axios = require('axios');

// WP REST API rest_base mapping for known post types.
const REST_BASE_MAP = {
  page: 'pages',
  post: 'posts',
  product: 'products',
  attachment: 'media',
  nav_menu_item: 'menu-items',
};

function parseHumanSize(str) {
  if (!str) return 0;
  const match = String(str).trim().match(/^(\d+(?:\.\d+)?)\s*([kmg]?)$/i);
  if (!match) return parseInt(str, 10) || 0;
  const num = parseFloat(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 'k') return num * 1024;
  if (unit === 'm') return num * 1024 * 1024;
  if (unit === 'g') return num * 1024 * 1024 * 1024;
  return num;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function buildWpClient(config) {
  const auth = Buffer.from(`${config.wpUser}:${config.wpAppPassword}`).toString('base64');

  // Translator-namespace client (translator/v1)
  const translatorAxios = axios.create({
    baseURL: config.wpBaseUrl + '/wp-json/translator/v1',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    timeout: 30000,
  });

  // WP core client (wp/v2)
  const wpCoreAxios = axios.create({
    baseURL: config.wpBaseUrl + '/wp-json/wp/v2/',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    timeout: 30000,
  });

  async function request(instance, method, url, data) {
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await instance.request({ method, url, data });
        return res.data;
      } catch (err) {
        lastErr = err;
        if (!err.response) {
          // Network error — ECONNRESET or similar
          const code = err.code || '';
          if (attempt === 0 && (code === 'ECONNRESET' || code === 'ECONNABORTED')) {
            await sleep(1000);
            continue;
          }
          throw err;
        }
        const status = err.response.status;
        if (attempt === 0 && (status === 502 || status === 504)) {
          await sleep(1000);
          continue;
        }
        if (status === 401) {
          throw new Error('WP Application Password rejected — check WP_USER/WP_APP_PASSWORD');
        }
        if (status === 403) {
          throw new Error('WP user lacks capability — needs Administrator');
        }
        if (status === 404) {
          const body = err.response.data || {};
          const hint = `id=${url} type=unknown`;
          throw new Error(`Resource not found — ${hint} (${body.message || url})`);
        }
        // Pass-through: include response body
        const body = err.response.data;
        const msg = (body && (body.message || JSON.stringify(body))) || err.message;
        throw new Error(`HTTP ${status}: ${msg}`);
      }
    }
    throw lastErr;
  }

  const client = {
    // ---- Elementor ----
    getElementor(id) {
      return request(translatorAxios, 'GET', `/elementor/${id}`);
    },
    setElementor(id, data) {
      return request(translatorAxios, 'POST', `/elementor/${id}`, { elementor_data: data });
    },

    // ---- Post core ----
    getCore(id) {
      return request(translatorAxios, 'GET', `/post/${id}/core`);
    },
    setCore(id, fields) {
      return request(translatorAxios, 'POST', `/post/${id}/core`, fields);
    },

    // ---- SEO ----
    getSeo(id) {
      return request(translatorAxios, 'GET', `/post/${id}/seo`);
    },
    setSeo(id, fields) {
      return request(translatorAxios, 'POST', `/post/${id}/seo`, fields);
    },

    // ---- Media alt ----
    getMediaAlt(id) {
      return request(translatorAxios, 'GET', `/media/${id}/alt`);
    },
    setMediaAlt(id, fields) {
      return request(translatorAxios, 'POST', `/media/${id}/alt`, fields);
    },

    // ---- Term ----
    getTerm(taxonomy, id) {
      return request(translatorAxios, 'GET', `/term/${taxonomy}/${id}`);
    },
    setTerm(taxonomy, id, fields) {
      return request(translatorAxios, 'POST', `/term/${taxonomy}/${id}`, fields);
    },

    // ---- WooCommerce product ----
    getProduct(id) {
      return request(translatorAxios, 'GET', `/woocommerce/product/${id}`);
    },
    setProduct(id, fields) {
      return request(translatorAxios, 'POST', `/woocommerce/product/${id}`, fields);
    },

    // ---- Menu item ----
    getMenuItem(id) {
      return request(translatorAxios, 'GET', `/menu-item/${id}`);
    },
    setMenuItem(id, fields) {
      return request(translatorAxios, 'POST', `/menu-item/${id}`, fields);
    },

    // ---- CF7 ----
    getCf7List() {
      return request(translatorAxios, 'GET', '/cf7/list');
    },
    getCf7(id) {
      return request(translatorAxios, 'GET', `/cf7/${id}`);
    },
    setCf7(id, payload) {
      return request(translatorAxios, 'POST', `/cf7/${id}`, payload);
    },

    // ---- Redirects ----
    postRedirects(rules, mode = 'db') {
      return request(translatorAxios, 'POST', '/redirects', { rules, mode });
    },
    getRedirects() {
      return request(translatorAxios, 'GET', '/redirects');
    },

    // ---- Locale ----
    setLocale(locale) {
      return request(translatorAxios, 'POST', '/locale', { locale });
    },

    // ---- Inventory / server limits ----
    getInventory() {
      return request(translatorAxios, 'GET', '/inventory');
    },
    getServerLimits() {
      return request(translatorAxios, 'GET', '/server-limits');
    },

    async assertServerLimits() {
      const limits = await client.getServerLimits();
      const postMaxBytes = parseHumanSize(limits.post_max_size);
      if (postMaxBytes < 8 * 1024 * 1024) {
        throw new Error(
          `post_max_size is ${limits.post_max_size} — must be at least 8M for Elementor JSON payloads`
        );
      }
      const maxExec = limits.max_execution_time;
      if (maxExec !== 0 && maxExec < 60) {
        throw new Error(
          `max_execution_time is ${maxExec}s — must be 0 (unlimited) or >= 60`
        );
      }
    },

    // ---- Paginated WP core post list ----
    async fetchPostsByType(postType) {
      // WooCommerce products aren't exposed via /wp/v2/products by default.
      // Use the helper plugin's list endpoint which queries via get_posts().
      if (postType === 'product') {
        const items = await request(translatorAxios, 'GET', '/woocommerce/products');
        return Array.isArray(items) ? items : [];
      }

      const restBase = REST_BASE_MAP[postType] || postType;
      const results = [];
      let page = 1;
      while (true) {
        let items;
        try {
          items = await request(wpCoreAxios, 'GET', `${restBase}?per_page=100&page=${page}`);
        } catch (err) {
          // 400 "page X is larger than total pages" signals end of pagination
          if (err.message && err.message.startsWith('HTTP 400')) break;
          throw err;
        }
        if (!Array.isArray(items) || items.length === 0) break;
        for (const item of items) {
          results.push({
            id: item.id,
            title: item.title ? item.title.rendered : (item.name || ''),
            slug: item.slug || '',
            type: item.type || postType,
          });
        }
        if (items.length < 100) break;
        page++;
      }
      return results;
    },
  };

  return client;
}

module.exports = { buildWpClient, parseHumanSize };
