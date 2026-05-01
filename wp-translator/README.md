# wp-translator

One-shot CLI to bulk-translate WordPress sites built with Elementor + WooCommerce from French to Polish via the DeepL API.

**Status: Phase 1 scaffold. Implementation in progress.** See `../.omc/plans/elementor-fr-pl-translator.md` for the full plan.

## Setup (per site)

1. Copy `.env.example` to `.env` and fill in:
   - `SITE_NAME` — short slug, used for backup/manifest folder names.
   - `WP_BASE_URL` — must be `https://...` (tool refuses non-HTTPS).
   - `WP_USER` / `WP_APP_PASSWORD` — generate at WP Admin -> Users -> Profile -> Application Passwords. Capability: Administrator (or at minimum: `edit_posts`, `manage_categories`, `manage_options`).
   - `DEEPL_API_KEY` — DeepL Free key (ends with `:fx`).
2. `npm install`
3. Install the helper plugin (`helper-plugin/elementor-translator-api.php`) on the target site. Activate. (Phase 2 — coming.)
4. **Run `--inventory` first**: prints content counts and char estimate. No writes, no DeepL spend.
5. **Run `--dry --scope=elementor` next**: simulates translation, prints diff, no writes, no DeepL spend.
6. Live runs go scope-by-scope (see Workflow below).

## Workflow (per site)

| Step | Command | Purpose |
|------|---------|---------|
| 1 | `npm run inventory` | Counts content, server limits check |
| 2 | `node src/index.js --dry --scope=elementor` | Preview Elementor translations |
| 3 | `node src/index.js --scope=elementor` | Live: translate Elementor content |
| 4 | `node src/index.js --scope=products` | Live: WC products |
| 5 | `node src/index.js --scope=posts` | Live: blog posts (Gutenberg) |
| 6 | `node src/index.js --scope=terms` | Live: taxonomy terms |
| 7 | `node src/index.js --scope=cf7` | Live: Contact Form 7 |
| 8 | `node src/index.js --scope=media` | Live: image alt/title/caption |
| 9 | `node src/index.js --scope=menus` | Live: nav menu labels |
| 10 | `node src/index.js --scope=seo` | Live: Yoast meta titles + descriptions |
| 11 | (Manual in WP Admin) | WC Settings -> Permalinks -> change `/product/` to `/produkt/`, `/product-category/` to `/kategoria-produktu/` |
| 12 | `node src/index.js --scope=redirects` | Live: write 301 redirects from collected slug mappings |

## CLI flags

- `--dry` — simulate, no writes, no DeepL spend (cached counts only).
- `--scope=<list>` — comma-separated subset: `elementor`, `products`, `posts`, `terms`, `cf7`, `media`, `menus`, `seo`, `redirects`. Default: `all`.
- `--page-id=<id>` — restrict to one resource by ID (handy for first-page testing).
- `--unknown-widgets=warn|skip|dump` — behavior on unmapped Elementor widgets. `dump` writes JSON to `logs/unknown-widgets/` for later widget-map extension.
- `--resume` — skip resources already marked `complete` in the manifest.
- `--force` — override the "content drifted since last translation" guard.
- `--mock-deepl` — point translator at the local mock server (`test/mock-deepl.js`) instead of real DeepL. Used by `npm run test:mock`.
- `--htaccess-redirects` — opt-in: write redirects to `.htaccess` instead of the DB table. Fails loud if file is not writable.
- `--inventory` — print content counts + server limits, exit. No writes, no DeepL.

## After translation (manual steps)

1. Deactivate + delete `elementor-translator-api.php` (the redirect mu-plugin at `wp-content/mu-plugins/translator-redirects.php` stays — it serves the 301s).
2. Install Polish language packs:
   ```bash
   wp language core install pl_PL --activate
   wp language plugin install --all pl_PL
   wp language theme install --all pl_PL
   ```
   If WP-CLI is unavailable on LWS: WP Admin -> Settings -> General -> Site Language -> "Polski" (auto-installs core); plugin/theme `.mo` files via Loco Translate plugin or manual upload.
3. Yoast: Tools -> regenerate XML sitemap (or wait for auto-rebuild).
4. Verify a few 301s with `curl -I https://moj-egzoszkielet.pl/<old-french-slug>/`.

## Out of scope (do manually, not via this tool)

- WC email templates (WooCommerce -> Settings -> Emails)
- WP Customizer (site title, tagline, copyright)
- WC currency switch (manual decision; we keep EUR)
- Image content baked into JPG/PNG banners
- Pods custom field content (audit Pods admin manually)
- Hardcoded French strings in any custom theme/plugin code (the `exosquelette/v1` REST namespace)
- Jetpack subscription form labels
- WC permalink base (do manually in WC Settings before step 12 above)
- Product attribute taxonomy slug rename (e.g. `pa_couleur` -> `pa_kolor`) — only term names within attributes are translated

## Safety

- Every resource is backed up to `logs/backups/<site>/<type>-<id>-original.json` before any write (write-once).
- Manifest at `logs/manifest/<site>.json` tracks per-resource translation state.
- Re-runs are idempotent: already-translated resources are skipped via SHA-256 hash compare.
- Free tier note: DeepL Free is 1,000,000 chars/month. `--inventory` estimates spend per site.

## Glossary

`config/glossary-fr-pl.json` controls FR->PL term overrides. With DeepL Free we use pre/post string substitution (less reliable than Pro's Glossary API). Default entries: `exosquelette -> egzoszkielet` and brand names (Wandercraft, Ottobock, Vigx, Japet, Atalante) preserved unchanged.
