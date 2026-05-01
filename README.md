# wp-translator

Bulk French→Polish (or any DeepL-supported pair) translation for WordPress sites — CLI plus a native desktop dashboard.

## Repo layout

```
wp-translator/             ← Node.js CLI that does the actual translation
wp-translator-dashboard/   ← Tauri + React + shadcn/ui desktop dashboard
```

The dashboard is a thin GUI on top of the CLI: it shells out to `node src/index.js --scope=...` and streams the live output into the UI. All translation logic lives in the CLI.

## Quick start

### 1. CLI

```bash
cd wp-translator
cp .env.example .env
# Fill in WP_BASE_URL, WP_USER, WP_APP_PASSWORD, DEEPL_API_KEY (or set TRANSLATE_BACKEND=auto for free fallbacks)
npm install
node src/index.js --inventory       # check connectivity + content counts
node src/index.js --scope=posts --dry  # safe dry-run
node src/index.js --scope=posts        # translate
```

Full manual: [wp-translator/GUIDE.md](wp-translator/GUIDE.md)

### 2. Dashboard

```bash
# One-time: install Rust toolchain
winget install Rustlang.Rustup
rustup default stable

cd wp-translator-dashboard
npm install
npm run tauri:dev          # dev mode
npm run tauri:build        # native installer (.msi / .dmg / .deb)
```

Setup details: [wp-translator-dashboard/README.md](wp-translator-dashboard/README.md)

## Translation backends

| Backend | Free tier | Key required | Notes |
|---------|-----------|--------------|-------|
| DeepL | 1M chars/month | yes (free signup) | Best quality |
| Google Translate | unlimited\* | no | Unofficial API, IP-rate-limited |
| MyMemory | 5K (10K with email) chars/day | no | Reliable fallback |
| LibreTranslate | varies by instance | varies | Self-host or community instance |

Set `TRANSLATE_BACKEND=auto` to cascade through them automatically.

## Scopes

| Scope | Translates |
|-------|------------|
| `elementor` | Elementor page builder content + theme templates (header/footer) |
| `posts` | Gutenberg/classic blog posts and pages |
| `products` | WooCommerce product titles, descriptions |
| `terms` | Categories, tags |
| `seo` | Yoast / RankMath meta titles & descriptions |
| `cf7` | Contact Form 7 fields |
| `media` | Image alt text & captions |
| `menus` | Navigation labels |
| `redirects` | Generates 301s for old slugs |

## Architecture

```
┌──────────────────────────┐         ┌──────────────────────────┐
│  wp-translator-dashboard │         │       WordPress site     │
│  (Tauri + React + shadcn)│         │                          │
│                          │         │  • elementor-translator- │
│  ┌────────────────────┐  │  REST   │    api.php (helper)      │
│  │  Rust core spawns  ├──┼─────────┼──► WP REST API           │
│  │  Node CLI, streams │  │         │                          │
│  │  stdout to UI      │  │         └──────────────────────────┘
│  └─────────┬──────────┘  │
│            │ exec        │         ┌──────────────────────────┐
│            ▼             │         │   Translation backends   │
│  ┌────────────────────┐  │ HTTPS   │                          │
│  │   wp-translator    ├──┼─────────┼──► DeepL / Google /      │
│  │   (Node.js CLI)    │  │         │    MyMemory / LibreTr.   │
│  └────────────────────┘  │         │                          │
└──────────────────────────┘         └──────────────────────────┘
```

## License

MIT
