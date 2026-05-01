# wp-translator — Manual Usage Guide

## Prerequisites

1. Node.js 18+ installed
2. Helper plugin active on WordPress site (`elementor-translator-api.php`)
3. `.env` file filled in (copy `.env.example`, fill values)

---

## .env Quick Reference

```env
SITE_NAME=moj-egzoszkielet
WP_BASE_URL=https://moj-egzoszkielet.pl
WP_USER=admin
WP_APP_PASSWORD=xxxx xxxx xxxx xxxx xxxx xxxx   # WordPress > Users > Application Passwords

DEEPL_API_KEY=your-key:fx
DEEPL_ENDPOINT=https://api-free.deepl.com/v2/translate
SOURCE_LANG=FR
TARGET_LANG=PL

TRANSLATE_BACKEND=auto     # auto | deepl | google | mymemory | libretranslate
MYMEMORY_EMAIL=            # optional — doubles MyMemory daily limit to 10K chars
LIBRETRANSLATE_URL=https://translate.argosopentech.com
```

---

## Translation Backends

| Backend | Free limit | Key needed | Notes |
|---------|-----------|------------|-------|
| `deepl` | 1M chars/month | Yes (free tier) | Best quality. Resets monthly. |
| `google` | Unlimited* | No | Unofficial API. Can hit IP rate limit. |
| `mymemory` | 5K chars/day (10K with email) | No | Reliable fallback. Low daily limit. |
| `libretranslate` | Unlimited* | No | Public community instances. May be slow. |
| `auto` | — | — | Tries deepl → google → mymemory (libretranslate added only if URL configured) |

**Current backend status (May 2026):**
- DeepL: quota usually exhausted (resets monthly)
- Google: best volume option, but watch for IP rate limit. Wait ~1 hour if blocked.
- MyMemory: reliable for small jobs (≤10K chars/day with email)
- LibreTranslate: most public instances are down or now require API keys

Set `TRANSLATE_BACKEND=auto` to automatically fall back if one service fails.

---

## Available Scopes

Run each scope independently with `node src/index.js --scope=<name>`

| Scope | What it translates | Typical time |
|-------|--------------------|-------------|
| `elementor` | All Elementor page builder content (headings, text, buttons) | 5–15 min |
| `posts` | Blog post body (Gutenberg blocks) + page content | 5–20 min |
| `products` | WooCommerce product titles, descriptions, short descriptions | 10–30 min |
| `terms` | Category and tag names/descriptions | 1–3 min |
| `seo` | Yoast/RankMath meta titles and descriptions | 2–5 min |
| `cf7` | Contact Form 7 form fields and labels | 1–2 min |
| `media` | Image alt text and captions | 2–5 min |
| `menus` | Navigation menu item labels | 1 min |
| `redirects` | Generate 301 redirects for old FR slugs | instant |

---

## Commands

### Check inventory (before running anything)
```bash
node src/index.js --inventory
```
Shows post counts, estimated character usage, and whether each scope has already been run.

### Dry run (safe — no changes made)
```bash
node src/index.js --scope=posts --dry
```
Shows which posts would be translated without touching anything.

### Run a scope
```bash
node src/index.js --scope=posts
```

### Run a specific page only
```bash
node src/index.js --scope=posts --page-id=5193
```

### Force re-translate (skip idempotency check)
```bash
node src/index.js --scope=posts --force
```
Use this if you changed something and want to re-run a scope that was already completed.

### Recommended full run order
```bash
node src/index.js --scope=elementor
node src/index.js --scope=posts
node src/index.js --scope=products
node src/index.js --scope=terms
node src/index.js --scope=seo
node src/index.js --scope=cf7
node src/index.js --scope=media
node src/index.js --scope=menus
node src/index.js --scope=redirects
```

---

## Idempotency — Safe to Re-run

The tool tracks every translated post in `manifest.json`. If you run the same scope twice:
- Already-translated posts are **skipped automatically**
- Only new or changed posts are processed
- Use `--force` to override and re-translate everything

---

## Troubleshooting

### DeepL: `Request failed with status code 456`
**Quota exhausted.** DeepL Free resets monthly on your account anniversary date (not the 1st).
- Switch to `TRANSLATE_BACKEND=auto` in `.env` to use free fallbacks
- Or upgrade to DeepL API Pro (~$6.99/mo)

### Google: `Too Many Requests`
**IP rate limited.** Google's unofficial API throttles heavy usage.
- Wait 30–60 minutes then retry
- Switch to `TRANSLATE_BACKEND=mymemory` or `libretranslate` temporarily
- `TRANSLATE_BACKEND=auto` will skip Google and try the next backend

### MyMemory: `QUERY LENGTH LIMIT EXCEEDED`
Post body is too long for one request. The runner will split it automatically. If it still fails, run with `--force --page-id=<id>` on the specific post.

### LibreTranslate: connection error or `403`
The public instance may be down. Try a different one in `.env`:
```env
LIBRETRANSLATE_URL=https://libretranslate.de
# or
LIBRETRANSLATE_URL=https://translate.terraprint.co
```

### Translation looks wrong
The glossary at `config/glossary-fr-pl.json` overrides specific terms. Add custom FR→PL pairs there:
```json
{
  "terms": {
    "exosquelette": "egzoszkielet",
    "rééducation": "rehabilitacja"
  }
}
```
Then re-run with `--force --scope=posts`.

---

## Backups

Every post is backed up before translation to `backups/` as JSON. To restore a post:
1. Find the backup file: `backups/post-<id>-original.json`
2. Use the WordPress REST API or WP admin to paste the original content back

---

## After Translation

1. Deactivate and delete `elementor-translator-api.php` from WordPress plugins (it was only needed during translation)
2. Keep `wp-content/mu-plugins/translator-redirects.php` — it serves 301 redirects for old French URLs
3. Set WooCommerce permalink base to `/produkt/` in WC Settings > Permalinks
