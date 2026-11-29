// Concatenates src/ modules into classic scripts under extension/ (no bundler).
// Usage: node scripts/build.mjs [--out <dir>]   (default: extension/)
// Fails (exit 1, nothing written) on duplicate top-level names, stray import/export, or banned tokens.
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const oi = process.argv.indexOf('--out');
const outDir = oi >= 0 ? resolve(process.argv[oi + 1]) : join(root, 'extension');
const CHECK_MODULES = ['checks/fit', 'checks/size', 'checks/size-title', 'checks/chart', 'checks/customer-fit', 'checks/gender-age', 'checks/colour', 'checks/material', 'checks/pack', 'checks/dimensions', 'checks/product-class', 'checks/apparel-attrs', 'checks/others', 'checks/index'];
export const BUNDLES = {
  'content.js': { modules: ['text', 'urls', 'image-allow', 'units', 'clauses', 'numbers', 'category', 'colour-families', 'colour-math', 'lexicon-class', 'lexicon-material', 'risk', 'title-zones', 'finding', 'reader', 'size-common', 'chart-read', 'fit-feedback', ...CHECK_MODULES, 'engine', 'message', 'highlight', 'photo-client', 'feedback-schema', 'feedback', 'ui', 'content'], entry: 'main(BUILD_INFO);' },
  'background.js': { modules: ['urls', 'image-allow', 'units', 'colour-families', 'colour-math', 'photo-analyse', 'image-fetch', 'background'], entry: 'initBackground();' },
  'options.js': { modules: ['text', 'feedback-schema', 'options'], entry: 'initOptions(BUILD_INFO);' },
  'popup.js': { modules: ['popup'], entry: 'initPopup(BUILD_INFO);' }
};
export const BANNED = ['innerHTML', 'outerHTML', 'insertAdjacent', 'document.write', 'eval(', 'new Function', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'importScripts', 'document.cookie', 'localStorage', 'sessionStorage'];
// Tokens allowed in named modules only. Network access exists in two modules: image-fetch (service worker, the product image) and chart-read (content script, one same-origin GET of the page's own size-chart URL).
export const BANNED_ALLOWED_IN = { 'fetch(': ['image-fetch', 'chart-read'] };
const REL_IMPORT = /^import\s.*from\s+['"]\.{1,2}\/.*['"];?\s*$/;
function fail(msg) { console.error('build: ' + msg); process.exit(1); }
function prepare(name, srcDir) {
  const text = readFileSync(join(srcDir, name + '.mjs'), 'utf8').replace(/^\uFEFF/, '');
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (REL_IMPORT.test(line)) continue;
    if (/^import\b/.test(line)) fail(`${name}: only single-line relative imports are allowed: ${line}`);
    if (/^export\s+(default\b|\{|\*)/.test(line)) fail(`${name}: unsupported export form: ${line}`);
    lines.push(line.replace(/^export\s+(?=(?:async\s+)?(?:const|let|function|class)\b)/, ''));
  }
  return lines.join('\n');
}
/** srcDir is overridable so tests can inject sources. */
export function buildAll(srcDir = join(root, 'src'), manifestPath = join(root, 'extension', 'manifest.json')) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const info = { version: manifest.version };
  const outputs = {};
  for (const [file, { modules, entry }] of Object.entries(BUNDLES)) {
    const seen = new Map();
    const bodies = modules.map((m) => {
      const body = prepare(m, srcDir);
      for (const tok of BANNED) if (body.includes(tok) && !(BANNED_ALLOWED_IN[tok] || []).includes(m)) fail(`module ${m} contains banned token: ${tok}`);
      // The size-chart module may send one request, and only to the page's own origin.
      if (m === 'chart-read' && (body.split('fetch(').length - 1 > 1 || (body.includes('fetch(') && !body.includes('location.origin')))) fail('chart-read: at most one fetch( and only with location.origin');
      for (const match of body.matchAll(/^(?:async\s+)?(?:const|let|function|class)\s+(\w+)/gm)) {
        if (seen.has(match[1])) fail(`duplicate top-level name "${match[1]}" in ${m} and ${seen.get(match[1])} (${file})`);
        seen.set(match[1], m);
      }
      return `// ---- ${m} ----\n${body}`;
    });
    const code = `(() => {\n'use strict';\nconst BUILD_INFO = Object.freeze(${JSON.stringify(info)});\n${bodies.join('\n')}\n${entry}\n})();\n`;
    if (/^(?:import|export)\s/m.test(code)) fail(`${file} still contains an import or export line`);
    if (file !== 'background.js' && file !== 'content.js' && code.includes('fetch(')) fail(`${file} contains fetch(`);
    outputs[file] = code;
  }
  return outputs;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // LISTINGCHECK_SRC points the build at another source folder (used by the build tests to inject banned tokens).
  const outputs = buildAll(process.env.LISTINGCHECK_SRC ? resolve(process.env.LISTINGCHECK_SRC) : undefined);
  mkdirSync(outDir, { recursive: true });
  for (const [file, code] of Object.entries(outputs)) writeFileSync(join(outDir, file), code);
  console.log('build: wrote ' + Object.keys(outputs).join(', ') + ' to ' + outDir);
}
