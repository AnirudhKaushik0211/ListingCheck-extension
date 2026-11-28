// The built content script reads the size chart after the panel renders and updates the same panel in place; the option switches it off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runContent, makeChrome, pageUrl, pageUrlCom, OPTIONS_JS } from './helpers.mjs';
import { pageHtml } from './helpers/page.mjs';
import { tableHtml, blockHtml, TRIGGER } from './helpers/chart.mjs';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHART = blockHtml('US MEN SHIRT', tableHtml(['Brand Size', 'Chest (in)'], [['Small', '36'], ['Medium', '40'], ['Large', '44'], ['X-Large', '48']]));
const PAGE = (extra) => pageHtml({
  breadcrumb: ['Clothing & Accessories', 'Shirts'], title: "Zentra Men's Cotton Shirt", bullets: ['Soft cotton shirt', 'Machine washable fabric'],
  variants: { size_name: { selected: 'M', options: ['S', 'M', 'L', 'XL', 'XXL'] } }, extra
});
const HIDDEN = `<div class="a-popover-preload" id="a-popover-sizeGuide" style="display:none">${CHART}</div>${TRIGGER}`;
test('the chart is read after the first render and the same panel is updated in place', async () => {
  for (const url of [pageUrl(), pageUrlCom()]) {
    const r = runContent(PAGE(HIDDEN), url);
    const first = r.host;
    assert.ok(first, 'the panel renders first');
    assert.equal(r.shadow.querySelector('.card[data-lc-attr="chart-coverage"]'), null, 'the chart is not part of the first render');
    await sleep(120);
    const host = r.document.querySelector('[data-listingcheck="host"]');
    assert.equal(r.document.querySelectorAll('[data-listingcheck="host"]').length, 1, 'one panel only');
    const card = host.shadowRoot.querySelector('.card[data-lc-attr="chart-coverage"]');
    assert.ok(card, 'the Size chart sizes card appears');
    assert.equal(card.getAttribute('data-lc-tier'), 'note');
    assert.match(host.shadowRoot.querySelector('.pill').textContent, /medium-risk note/);
    r.window.close();
  }
});
test('with the option off nothing is read or clicked and the panel says so', async () => {
  const chrome = makeChrome();
  chrome.store.settings = { readCharts: false };
  const html = PAGE(TRIGGER);
  const r = runContent(html, pageUrl(), { chrome });
  let clicks = 0;
  r.document.querySelector('a[data-csa-c-slot-id]').addEventListener('click', (e) => { clicks += 1; e.preventDefault(); });
  await sleep(300);
  assert.equal(clicks, 0);
  const host = r.document.querySelector('[data-listingcheck="host"]');
  assert.equal(host.shadowRoot.querySelector('.card[data-lc-attr="chart-coverage"]'), null);
  assert.match(host.shadowRoot.querySelector('details.notcheck').textContent, /Can't check size chart sizes \u2014 automatic size-chart reading is off in the options\./);
  r.window.close();
});
test('an image-only chart is reported as "Size chart is an image; not read"', async () => {
  const r = runContent(PAGE(`<div class="a-popover-preload" id="a-popover-sizeGuide"><div id="fit-sizechartv2-0"><img src="https://m.media-amazon.com/images/I/SYNTHCHART._SL500_.jpg"></div></div>${TRIGGER}`), pageUrl());
  await sleep(150);
  assert.match(r.shadow.querySelector('details.notcheck').textContent, /Can't check size chart sizes \u2014 size chart is an image; not read\./);
  r.window.close();
});
test('the options page carries the "Read size charts automatically" setting, on by default, stored as readCharts', async () => {
  const html = readFileSync(join(ROOT, 'extension/options.html'), 'utf8');
  assert.match(html, /Read size charts automatically/);
  const d = new JSDOM(html, { url: 'chrome-extension://abc/options.html', runScripts: 'outside-only' });
  const w = d.window;
  const chrome = makeChrome();
  w.chrome = chrome;
  w.eval(OPTIONS_JS());
  await sleep(30);
  const box = w.document.getElementById('readCharts');
  assert.equal(box.checked, true);
  box.checked = false;
  box.dispatchEvent(new w.Event('change'));
  await sleep(20);
  assert.equal(chrome.store.settings.readCharts, false);
  assert.equal(chrome.store.settings.photoColour, undefined, 'the other setting is untouched');
  const p = w.document.getElementById('photoColour');
  p.checked = false;
  p.dispatchEvent(new w.Event('change'));
  await sleep(20);
  assert.deepEqual(chrome.store.settings, { readCharts: false, photoColour: false });
  w.close();
});
