import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';
import { isProductPage } from '../src/urls.mjs';
import { URL_TABLE } from './url-table.mjs';
const m = JSON.parse(readFileSync(join(ROOT, 'extension/manifest.json'), 'utf8'));
test('MV3 with the documented permissions only', () => {
  assert.equal(m.manifest_version, 3);
  assert.equal(typeof m.name, 'string');
  assert.equal(m.version, '0.3.0');
  assert.deepEqual(m.permissions, ['storage']);
  assert.deepEqual(m.host_permissions, ['https://m.media-amazon.com/images/I/*']);
  assert.deepEqual(m.background, { service_worker: 'background.js' });
  for (const k of ['optional_permissions', 'optional_host_permissions', 'web_accessible_resources', 'externally_connectable', 'commands', 'update_url', 'key']) {
    assert.ok(!(k in m), k + ' must be absent');
  }
});
const HOSTS = ['www.amazon.in', 'amazon.in', 'm.amazon.in', 'www.amazon.com', 'amazon.com', 'm.amazon.com'];
test('content script matches the Amazon.in and Amazon.com hosts only and excludes non-product paths', () => {
  assert.equal(m.content_scripts.length, 1);
  const cs = m.content_scripts[0];
  assert.deepEqual([...cs.matches].sort(), HOSTS.map((h) => `https://${h}/*`).sort());
  assert.equal(cs.all_frames, false);
  assert.deepEqual(cs.js, ['content.js']);
  for (const x of cs.exclude_matches) assert.match(x, /^https:\/\/(?:www\.|m\.)?amazon\.(?:in|com)\//);
  for (const p of ['/gp/cart/*', '/gp/buy/*', '/ap/*', '/s?*', '/*/checkout/*', '/hz/wishlist/*', '/gp/css/*', '/your-account/*', '/gp/bestsellers/*', '/product-reviews/*', '/deals/*', '/gp/goldbox/*']) {
    for (const h of HOSTS) assert.ok(cs.exclude_matches.includes('https://' + h + p), h + p);
  }
});
const toRegExp = (pattern) => {
  const [, scheme, host, path] = /^(\w+):\/\/([^/]+)(\/.*)$/.exec(pattern);
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${scheme}://${esc(host)}${esc(path)}$`);
};
const injected = (url) => {
  const u = new URL(url);
  const target = u.origin + u.pathname + u.search;
  const cs = m.content_scripts[0];
  return cs.matches.some((p) => toRegExp(p).test(target)) && !cs.exclude_matches.some((p) => toRegExp(p).test(target));
};
test('manifest patterns and the in-script guard agree on the URL table', () => {
  for (const [url, expected] of URL_TABLE) {
    const u = new URL(url);
    const guard = isProductPage(u.hostname, u.pathname, u.search);
    assert.equal(guard, expected, 'guard: ' + url);
    if (expected) assert.ok(injected(url), 'manifest must inject on ' + url);
    if (!injected(url)) assert.equal(guard, false, 'manifest excludes but guard accepts: ' + url);
  }
});
test('no offscreen, scripting, tabs or activeTab permission and no worker-src', () => {
  assert.ok(!JSON.stringify(m).includes('offscreen'));
  for (const p of ['scripting', 'tabs', 'activeTab']) assert.ok(!m.permissions.includes(p), p);
  assert.ok(!/worker-src|wasm/.test(m.content_security_policy.extension_pages));
  assert.equal(m.content_scripts[0].exclude_matches.length, 23 * HOSTS.length);
});
test('strict extension-page CSP', () => {
  const csp = m.content_security_policy.extension_pages;
  const d = Object.fromEntries(csp.split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
  assert.ok(!/unsafe-/.test(csp));
  assert.ok(!/\*/.test(csp));
  assert.deepEqual(d['connect-src'], ['https://m.media-amazon.com/images/I/']);
  assert.deepEqual(d['script-src'], ["'self'"]);
  assert.deepEqual(d['object-src'], ["'none'"]);
  assert.deepEqual(d['default-src'], ["'none'"]);
  const hosts = csp.match(/https?:\/\/[^\s;]+/g);
  assert.deepEqual(hosts, ['https://m.media-amazon.com/images/I/']);
});
test('every referenced file exists', () => {
  const files = [...m.content_scripts[0].js, m.options_ui.page, m.action.default_popup, m.background.service_worker, ...Object.values(m.icons), ...Object.values(m.action.default_icon)];
  for (const f of files) assert.ok(existsSync(join(ROOT, 'extension', f)), f);
});

