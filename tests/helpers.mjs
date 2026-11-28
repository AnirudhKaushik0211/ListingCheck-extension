import { JSDOM } from 'jsdom';
import { after } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pageHtml } from './helpers/page.mjs';
import { readPage } from '../src/reader.mjs';
import { evaluate } from '../src/engine.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CONTENT_JS = () => readFileSync(join(ROOT, 'extension/content.js'), 'utf8');
export const OPTIONS_JS = () => readFileSync(join(ROOT, 'extension/options.js'), 'utf8');
export const syntheticHtml = (name) => readFileSync(join(ROOT, 'tests/fixtures/synthetic', name + '.html'), 'utf8');

// The content script keeps a URL watcher running; windows are closed at the end of each test file so the process can exit.
const opened = [];
after(() => { for (const w of opened) { try { w.close(); } catch { /* already closed */ } } });
export function dom(html, url = 'https://www.amazon.in/dp/B0SYNTH001') {
  const d = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  opened.push(d.window);
  return d;
}
/** PageFacts from a page description (see tests/helpers/page.mjs). */
export function factsOf(o, host = 'www.amazon.in') {
  const d = new JSDOM(pageHtml(o));
  try { return readPage(d.window.document, '/dp/B0SYNTH001', '', host); } finally { d.window.close(); }
}
export const factsOfHtml = (html) => { const d = new JSDOM(html); try { return readPage(d.window.document, '/dp/B0SYNTH001', ''); } finally { d.window.close(); } };
/** All findings for a page description. */
export const findingsOf = (o, photo, host) => { const f = factsOf(o, host); if (photo) f.photo = photo; return evaluate(f).findings; };
export const pick = (findings, attr) => findings.find((f) => f.attr === attr);
/** The single finding for one attribute, evaluated from a page description. */
export const checkOf = (attr, o, photo, host) => pick(findingsOf(o, photo, host), attr);

export function makeChrome({ failSet = false, photoReply = null } = {}) {
  const store = {};
  const sent = [];
  return {
    store, sent,
    storage: {
      local: {
        async get(keys) {
          if (keys == null) return JSON.parse(JSON.stringify(store));
          const arr = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(arr.filter((k) => k in store).map((k) => [k, store[k]]));
        },
        async set(obj) { if (failSet) throw new Error('boom'); Object.assign(store, JSON.parse(JSON.stringify(obj))); },
        async remove(keys) { for (const k of [].concat(keys)) delete store[k]; }
      }
    },
    runtime: {
      lastError: null,
      openOptionsPage() { this.opened = true; },
      sendMessage(msg, cb) { sent.push(msg); if (cb) setTimeout(() => cb(photoReply || { ok: false, error: 'unsupported' }), 0); }
    }
  };
}
/** Runs the BUILT content.js inside a jsdom page. Returns { window, document, host, shadow, chrome }. */
export function runContent(html, url, { chrome = makeChrome() } = {}) {
  const d = dom(html, url);
  const w = d.window;
  w.chrome = chrome;
  w.eval(CONTENT_JS());
  const host = w.document.querySelector('[data-listingcheck="host"]');
  return { window: w, document: w.document, host, shadow: host ? host.shadowRoot : null, chrome };
}
export const pageUrl = (asin = 'B0SYNTH001') => `https://www.amazon.in/dp/${asin}`;
export const pageUrlCom = (asin = 'B0SYNTH001') => `https://www.amazon.com/dp/${asin}`;
