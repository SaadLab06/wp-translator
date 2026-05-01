# wp-translator dashboard

Native desktop app (Tauri + React + shadcn/ui) for the wp-translator CLI. Runs translation scopes, streams live logs, and shows backend health and manifest stats — all in a clean dark-themed UI.

## Architecture

```
wp-translator-dashboard/        ← this app (Tauri + React + shadcn)
└── reads/runs ─────► ../wp-translator/   (existing CLI)
                       ├── .env
                       ├── src/index.js
                       └── logs/manifest/<site>.json
```

The dashboard does **not duplicate translation logic**. It shells out to `node src/index.js --scope=<name>` and streams the CLI's stdout/stderr into the activity log panel.

## Prerequisites

1. **Node.js 18+** — already required by the CLI
2. **Rust toolchain** — Tauri compiles a native binary
   ```
   winget install Rustlang.Rustup
   rustup default stable
   ```
3. **WebView2** — pre-installed on Windows 11

## Setup

```bash
cd wp-translator-dashboard
npm install
npm run tauri:dev
```

The first build compiles Rust dependencies and takes ~5 minutes. Incremental rebuilds are fast.

## Build distributable

```bash
npm run tauri:build
```

Output: `src-tauri/target/release/bundle/` — `.msi` and `.exe` installers on Windows.

## Layout

| Panel | Function |
|-------|----------|
| **Site Status** | Configured WordPress site, source/target language |
| **Translation Backends** | DeepL / Google / MyMemory / LibreTranslate health |
| **Translation Stats** | Total translated entries by post type, last run timestamp |
| **Translation Scopes** | One button per scope. Toggle dry-run or force before clicking |
| **Activity Log** | Live stdout/stderr stream from the CLI |

## Customization

- **Theme tokens**: `src/index.css` (CSS variables for light + dark)
- **Colors**: edit the HSL values under `.dark { ... }` to retune the palette
- **Scopes**: add/remove rows in `src/components/panels/ScopeRunner.tsx` (`SCOPES` array)
