#!/usr/bin/env node
'use strict';

const { loadConfig } = require('./config');
const { buildWpClient } = require('./wp-client');
const { Translator } = require('./translator');
const { Logger } = require('./logger');
const { Manifest } = require('./manifest');
const { Backup } = require('./backup');
const { RedirectWriter } = require('./redirect-writer');

const SCOPE_ALLOWLIST = [
  'elementor', 'products', 'posts', 'terms', 'cf7',
  'media', 'menus', 'seo', 'redirects', 'all',
];

// Scopes expanded from 'all' — redirects intentionally excluded (must be a separate explicit run after slug-mutating scopes).
// Order matters: products/posts/terms generate slug mappings; seo+menus+media+cf7 don't depend on each other.
const ALL_SCOPES = [
  'elementor', 'products', 'posts', 'terms', 'cf7', 'media', 'menus', 'seo',
];

// Normalize runner exports: some are `module.exports = run`, others `{ run }`.
function normalize(mod) {
  return typeof mod === 'function' ? mod : mod.run;
}

const RUNNERS = {
  elementor: normalize(require('./elementor-runner')),
  products:  normalize(require('./products-runner')),
  posts:     normalize(require('./posts-runner')),
  terms:     normalize(require('./terms-runner')),
  cf7:       normalize(require('./cf7-runner')),
  media:     normalize(require('./media-runner')),
  menus:     normalize(require('./menus-runner')),
  seo:       normalize(require('./seo-runner')),
  redirects: normalize(require('./redirects-runner')),
};

function parseArgs(argv) {
  const args = {
    dry: false,
    scope: 'all',
    pageId: null,
    unknownWidgets: 'warn',
    resume: false,
    force: false,
    mockDeepl: false,
    htaccessRedirects: false,
    inventory: false,
    help: false,
  };

  for (const arg of argv.slice(2)) {
    if (arg === '--dry') { args.dry = true; continue; }
    if (arg === '--resume') { args.resume = true; continue; }
    if (arg === '--force') { args.force = true; continue; }
    if (arg === '--mock-deepl') { args.mockDeepl = true; continue; }
    if (arg === '--htaccess-redirects') { args.htaccessRedirects = true; continue; }
    if (arg === '--inventory') { args.inventory = true; continue; }
    if (arg === '--help' || arg === '-h') { args.help = true; continue; }

    const scopeMatch = arg.match(/^--scope=(.+)$/);
    if (scopeMatch) { args.scope = scopeMatch[1]; continue; }

    const pageMatch = arg.match(/^--page-id=(\d+)$/);
    if (pageMatch) { args.pageId = parseInt(pageMatch[1], 10); continue; }

    const widgetsMatch = arg.match(/^--unknown-widgets=(warn|skip|dump)$/);
    if (widgetsMatch) { args.unknownWidgets = widgetsMatch[1]; continue; }
  }

  return args;
}

function printHelp() {
  process.stdout.write(`wp-translator — Bulk FR->PL WordPress/Elementor/WooCommerce translator

Flags:
  --dry                      Dry run: read + translate but do NOT write to WP
  --scope=<csv>              Comma-separated scopes (default: all)
                             Allowed: ${SCOPE_ALLOWLIST.join(', ')}
  --page-id=<n>              Translate a single resource by ID
  --unknown-widgets=warn|skip|dump
                             How to handle unknown Elementor widget types (default: warn)
  --resume                   Skip items already present in manifest (idempotent)
  --force                    Bypass manifest drift check, always re-translate
  --mock-deepl               POST to local mock DeepL server instead of real API
  --htaccess-redirects       Write redirects to .htaccess in addition to DB
  --inventory                Print site inventory and exit
  --help, -h                 Print this help and exit
`);
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  // 1. Load config — fail loud
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    process.stderr.write(`[ERROR] config: ${err.message}\n`);
    process.exit(1);
  }

  // 2. Build WP client + assert server limits
  const wpClient = buildWpClient(config);

  if (args.inventory) {
    const inv = await wpClient.getInventory();
    process.stdout.write(JSON.stringify(inv, null, 2) + '\n');
    process.exit(0);
  }

  try {
    await wpClient.assertServerLimits();
  } catch (err) {
    process.stderr.write(`[ERROR] server-limits: ${err.message}\n`);
    process.exit(1);
  }

  // 3. Build Translator
  const translator = new Translator(config, config.glossary, { mock: args.mockDeepl });

  // 4. Build Logger, Manifest, Backup
  const logger = new Logger(config.siteName);
  const manifest = new Manifest(config.siteName);
  const backup = new Backup(config.siteName);
  const redirectWriter = new RedirectWriter(config.siteName, logger);
  redirectWriter.loadPending();

  // 5. Validate and expand scopes
  const rawScopes = args.scope.split(',').map(s => s.trim()).filter(Boolean);
  const invalid = rawScopes.filter(s => !SCOPE_ALLOWLIST.includes(s));
  if (invalid.length) {
    process.stderr.write(`[ERROR] Unknown scope(s): ${invalid.join(', ')}\n`);
    process.stderr.write(`Allowed: ${SCOPE_ALLOWLIST.join(', ')}\n`);
    process.exit(1);
  }

  let scopes;
  if (rawScopes.includes('all')) {
    scopes = ALL_SCOPES.slice();
    // If redirects was explicitly requested alongside all, include it
    if (rawScopes.includes('redirects')) scopes.push('redirects');
  } else {
    scopes = rawScopes;
  }

  // 6. Safety guard for non-dry runs
  if (!args.dry) {
    try {
      manifest.load();
    } catch (err) {
      throw new Error(`Manifest failed to load — aborting before any write: ${err.message}`);
    }
  }

  // 7. Dispatch each scope
  const opts = args;
  const context = { config, wpClient, translator, logger, manifest, backup, redirectWriter, opts, args };

  for (const scope of scopes) {
    if (RUNNERS[scope]) {
      logger.info('scope.start', { message: `scope=${scope}` });
      await RUNNERS[scope](context);
      logger.info('scope.done', { message: `scope=${scope}` });
    } else {
      logger.info('scope.stub', { message: `scope=${scope} not yet wired (Phase 3B/3C)` });
    }
  }

  // 8. Summary — pull real counts from translator into logger
  logger.bump('chars', translator.totalChars);
  logger.bump('deeplRequests', translator.getRequestCount ? translator.getRequestCount() : translator._requestCount || 0);
  logger.summary();
}

main().catch(err => {
  process.stderr.write(`[ERROR] fatal: ${err.message}\n`);
  process.exit(1);
});
