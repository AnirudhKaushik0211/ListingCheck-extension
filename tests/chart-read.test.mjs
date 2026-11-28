// Size-chart reading (0.3.0): parsing, strategy A (page data and the one same-origin URL), strategy B (invisible open) and strategy C (brief open).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dom } from './helpers.mjs';
import { tableHtml, blockHtml, TRIGGER } from './helpers/chart.mjs';
import { parseChartTable, mergeCharts, readFromDocument, findTrigger, triggerUrl, sameOriginGet, resetChartFetchGuard, readChart, openAndRead, isSafeTrigger, CHART_TIMING } from '../src/chart-read.mjs';

const parseFirst = (html) => { const d = dom('<!doctype html><body>' + html + '</body>'); return parseChartTable(d.window.document.querySelector('table')); };
const APPAREL_ROWS = [['Small', '34 - 36', '28 - 30'], ['Medium', '38 - 40', '32 - 34'], ['Large', '42 - 44', '36 - 38'], ['X-Large', '46 - 48', '40 - 42']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('parse: a US apparel chart in inches (the live Amazon.com shape)', () => {
  const c = parseFirst(blockHtml('US MEN SHIRT', tableHtml(['Brand Size', 'Chest (in)', 'Waist (in)'], APPAREL_ROWS)));
  assert.deepEqual(c.labels, ['S', 'M', 'L', 'XL']);
  assert.deepEqual(c.measures, ['chest', 'waist']);
  assert.deepEqual(c.units, ['in']);
  assert.deepEqual(c.systems, ['us']);
  assert.equal(c.caption, 'US MEN SHIRT');
  assert.equal(c.orientation, 'rows');
});
test('parse: centimetres, UK sizes, numeric labels and the inseam', () => {
  const c = parseFirst(blockHtml('UK sizes', tableHtml(['Size', 'Waist (cm)', 'Hip (cm)', 'Inseam (cm)'], [['28', '71', '90', '78'], ['30', '76', '95', '79'], ['32', '81', '100', '80']])));
  assert.deepEqual(c.labels, ['28', '30', '32']);
  assert.deepEqual(c.measures, ['waist', 'hip', 'inseam']);
  assert.deepEqual(c.units, ['cm']);
  assert.deepEqual(c.systems, ['uk']);
});
test('parse: EU and IN systems from the title; IN is not confused with the unit in', () => {
  const eu = parseFirst(blockHtml('EU Regular', tableHtml(['Size', 'Chest (cm)'], [['S', '90'], ['M', '96'], ['L', '102']])));
  assert.deepEqual(eu.systems, ['eu']);
  assert.deepEqual(eu.special, ['regular']);
  const ind = parseFirst(blockHtml('IN Regular', tableHtml(['Brand Size', 'Chest (in)'], [['M', '40'], ['L', '42'], ['XL', '44']])));
  assert.deepEqual(ind.systems, ['ind']);
  const none = parseFirst(blockHtml('CHEST IN INCHES', tableHtml(['Size', 'Chest'], [['M', '40'], ['L', '42'], ['XL', '44']])));
  assert.deepEqual(none.systems, []);
  assert.deepEqual(none.units, ['in']);
});
test('parse: a shoe chart with US and EU columns names both systems', () => {
  const c = parseFirst(blockHtml('US Shoe', tableHtml(['Brand Size', 'US Size', 'EU Size', 'Foot Length (cm)'], [['5', '5', '37.5', '22.5'], ['5.5', '5.5', '38', '23'], ['6', '6', '38.5', '23.5']])));
  assert.deepEqual(c.labels, ['5', '5.5', '6']);
  assert.deepEqual(c.systems.sort(), ['eu', 'us']);
  assert.equal(c.systemColumns.length, 2);
  assert.deepEqual(c.measures, ['foot length']);
  assert.deepEqual(c.units, ['cm']);
});
test('parse: a two-axis chart (sizes across the top, measurements down the side)', () => {
  const c = parseFirst(`<table><tr><th>Size</th><th>S</th><th>M</th><th>L</th><th>XL</th></tr><tr><th>Chest (cm)</th><td>90</td><td>96</td><td>102</td><td>108</td></tr><tr><th>Waist (cm)</th><td>76</td><td>82</td><td>88</td><td>94</td></tr></table>`);
  assert.equal(c.orientation, 'columns');
  assert.deepEqual(c.labels, ['S', 'M', 'L', 'XL']);
  assert.deepEqual(c.measures, ['chest', 'waist']);
  assert.deepEqual(c.units, ['cm']);
});
test('parse: labels that name their system, special size types, and tables that are not size charts', () => {
  const uk = parseFirst(tableHtml(['Size', 'Foot (cm)'], [['UK 7', '26'], ['UK 8', '26.7'], ['UK 9', '27.3']]));
  assert.deepEqual(uk.systems, ['uk']);
  const plus = parseFirst(blockHtml("Plus Size Women's", tableHtml(['Size', 'Bust (in)'], [['XL', '42'], ['2XL', '44'], ['3XL', '46']])));
  assert.deepEqual(plus.special, ['plus']);
  assert.deepEqual(plus.measures, ['chest']);
  assert.equal(parseFirst('<table><tr><th>Price</th><td>$28.58</td></tr><tr><th>Shipping</th><td>$13.37</td></tr><tr><th>Total</th><td>$55.37</td></tr></table>'), null);
  assert.equal(parseFirst('<table><tr><th>Size</th><td>M</td></tr></table>'), null);
});
test('merge: several tables of one pop-up become one chart', () => {
  const a = parseFirst(blockHtml('US Regular', tableHtml(['Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44']])));
  const b = parseFirst(blockHtml('US Tall', tableHtml(['Size', 'Chest (in)'], [['L', '44'], ['XL', '48'], ['2XL', '52']]), 1));
  const m = mergeCharts([a, b]);
  assert.deepEqual(m.units, ['in']);
  assert.ok(m.special.includes('regular') && m.special.includes('tall'));
  assert.equal(mergeCharts([]), null);
});
test('strategy A: a chart inside a hidden pop-up preload is read with no click', () => {
  const d = dom(`<!doctype html><body><div class="a-popover-preload" id="a-popover-sizeGuide" style="display:none"><div class="fit-sizechartv2-popover-content">${blockHtml('IN Regular', tableHtml(['Brand Size', 'Chest (in)'], [['M', '40'], ['L', '42'], ['XL', '44']]))}</div></div>${TRIGGER}</body>`);
  const r = readFromDocument(d.window.document);
  assert.deepEqual(r.chart.labels, ['M', 'L', 'XL']);
  assert.equal(r.image, false);
});
test('strategy A: a template, an old-style flyout table and HTML held in a data attribute', () => {
  const tpl = dom(`<!doctype html><body><template><table><tr><th>Size</th><th>Chest (cm)</th></tr><tr><td>S</td><td>90</td></tr><tr><td>M</td><td>96</td></tr><tr><td>L</td><td>102</td></tr></table></template></body>`);
  assert.deepEqual(readFromDocument(tpl.window.document).chart.labels, ['S', 'M', 'L']);
  const old = dom(`<!doctype html><body><table id="sizeChartFlyoutTable"><tr><th>Size</th><th>Chest</th></tr><tr><td>S</td><td>40</td></tr><tr><td>M</td><td>40</td></tr></table></body>`);
  assert.deepEqual(readFromDocument(old.window.document).chart.labels, ['S', 'M']);
  const inner = tableHtml(['Size', 'Chest (cm)'], [['S', '90'], ['M', '96'], ['L', '102']]);
  const attr = dom(`<!doctype html><body><span data-a-popover='${JSON.stringify({ name: 'size', content: '<div>size chart ' + inner + '</div>' }).replace(/'/g, '&#39;')}'></span></body>`);
  assert.deepEqual(readFromDocument(attr.window.document, { DOMParser: attr.window.DOMParser }).chart.labels, ['S', 'M', 'L']);
});
test('strategy A: a chart that is only an image is reported as an image', () => {
  const d = dom(`<!doctype html><body><div class="a-popover-preload" id="a-popover-sizeGuide"><div id="fit-sizechartv2-0"><img src="https://m.media-amazon.com/images/I/SYNTHCHART._SL500_.jpg"></div></div>${TRIGGER}</body>`);
  const r = readFromDocument(d.window.document);
  assert.equal(r.chart, null);
  assert.equal(r.image, true);
});
test('triggers: the live link is found; navigating links, carousel tabs and other buttons are not clicked', () => {
  assert.ok(findTrigger(dom(`<!doctype html><body>${TRIGGER}</body>`).window.document));
  const doc = (h) => dom(`<!doctype html><body>${h}</body>`).window.document;
  assert.equal(findTrigger(doc('<a href="https://www.amazon.in/gp/help/size">Size Chart</a>')), null, 'a real link would navigate');
  assert.equal(findTrigger(doc('<button role="tab"><span>Size Chart</span></button>')), null, 'a carousel tab');
  assert.equal(findTrigger(doc('<form><button>Size Chart</button></form>')), null, 'a submit button');
  assert.ok(findTrigger(doc('<a href="#" role="button">Size guide</a>')));
  assert.ok(findTrigger(doc('<button type="button">View size chart</button>')));
  assert.equal(isSafeTrigger(null), false);
});
test('triggerUrl: only the page origin is accepted', () => {
  const mk = (attrs) => dom(`<!doctype html><body><span class="a-declarative" data-action="a-popover" ${attrs}><a href="javascript:void(0)" role="button">Size Chart</a></span></body>`).window.document.querySelector('a');
  const O = 'https://www.amazon.com';
  const json = (u) => `data-a-popover='${JSON.stringify({ name: 'size', url: u })}'`;
  assert.equal(triggerUrl(mk(json('/gp/size-chart?asin=B0SYNTH001')), O), 'https://www.amazon.com/gp/size-chart?asin=B0SYNTH001');
  assert.equal(triggerUrl(mk(json('https://www.amazon.com/x/y')), O), 'https://www.amazon.com/x/y');
  for (const bad of ['https://evil.example/size', 'https://www.amazon.com.evil.example/size', '//evil.example/size', 'http://www.amazon.com/size', 'javascript:alert(1)', 'https://m.amazon.com/size']) {
    assert.equal(triggerUrl(mk(json(bad)), O), null, bad);
  }
  assert.equal(triggerUrl(mk(''), O), null, 'no URL on the trigger');
});
test('sameOriginGet: one read-only GET to the exact URL, once, never to another origin', async () => {
  resetChartFetchGuard();
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return { ok: true, text: async () => '<table></table>' }; };
  try {
    const O = 'https://www.amazon.in';
    assert.equal(await sameOriginGet('https://www.amazon.in/gp/size?a=1', { origin: O }), '<table></table>');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://www.amazon.in/gp/size?a=1');
    assert.equal(calls[0].opts.method, 'GET');
    assert.equal(calls[0].opts.credentials, 'same-origin');
    assert.equal(calls[0].opts.redirect, 'error');
    assert.ok(!('body' in calls[0].opts) && !('headers' in calls[0].opts));
    assert.equal(await sameOriginGet('https://www.amazon.in/gp/size?a=1', { origin: O }), null, 'a second request for the same URL is not sent');
    for (const u of ['https://www.amazon.com/gp/size', 'https://evil.example/', '//evil.example/x']) assert.equal(await sameOriginGet(u, { origin: O }), null, u);
    assert.equal(calls.length, 1, 'no request left the page origin');
    globalThis.fetch = async () => ({ ok: false, text: async () => 'x' });
    assert.equal(await sameOriginGet('/other', { origin: O }), null);
    globalThis.fetch = async () => { throw new Error('network'); };
    assert.equal(await sameOriginGet('/third', { origin: O }), null);
  } finally { globalThis.fetch = real; resetChartFetchGuard(); }
});
test('readChart: the trigger URL is fetched once and its table is read (strategy A2)', async () => {
  resetChartFetchGuard();
  const real = globalThis.fetch;
  const calls = [];
  const html = `<div>${blockHtml('US MEN SHIRT', tableHtml(['Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44']]))}</div>`;
  globalThis.fetch = async (url) => { calls.push(url); return { ok: true, text: async () => html }; };
  try {
    const d = dom(`<!doctype html><body><span class="a-declarative" data-action="a-popover" data-a-popover='{"name":"size","url":"/gp/size-chart/B0SYNTH001"}'><a href="javascript:void(0)" role="button">Size Chart</a></span></body>`, 'https://www.amazon.com/dp/B0SYNTH001');
    const r = await readChart(d.window.document, { origin: 'https://www.amazon.com', DOMParser: d.window.DOMParser });
    assert.equal(r.status, 'read');
    assert.equal(r.strategy, 'A');
    assert.equal(r.fetched, true);
    assert.deepEqual(r.labels, ['S', 'M', 'L']);
    assert.deepEqual(calls, ['https://www.amazon.com/gp/size-chart/B0SYNTH001']);
  } finally { globalThis.fetch = real; resetChartFetchGuard(); }
});

/** A page whose own script opens a pop-up on click (after 30 ms, like an ajax load) and closes it with its close button. */
function popoverPage({ renderOnlyWhenVisible = false, withTable = true, initialScrollY = 0, stuck = false } = {}) {
  const d = dom(`<!doctype html><body class="page"><input id="q"><div id="main">${TRIGGER}</div></body>`, 'https://www.amazon.com/dp/B0SYNTH001');
  const { window: w } = d;
  const doc = w.document;
  const log = { clicks: 0, samples: [], opened: 0, closed: 0, scrollTo: [], clickAt: [], removedAt: [] };
  let scrollY = initialScrollY;
  Object.defineProperty(w, 'scrollY', { get: () => scrollY, configurable: true });
  w.scrollTo = (o) => { log.scrollTo.push(o); scrollY = o.top; };
  const input = doc.getElementById('q');
  input.focus();
  let popover = null;
  const sample = () => {
    if (!popover) return;
    const cs = w.getComputedStyle(popover);
    log.samples.push({ visibility: cs.visibility, display: cs.display, connected: popover.isConnected });
  };
  doc.querySelector('a[data-csa-c-slot-id]').addEventListener('click', (e) => {
    e.preventDefault();
    log.clicks += 1;
    log.clickAt.push(Date.now());
    if (popover) return;
    popover = doc.createElement('div');
    popover.className = 'a-popover a-popover-modal';
    popover.setAttribute('style', 'position:fixed;top:10px;left:10px;display:block');
    popover.innerHTML = '<div class="a-popover-header"><button class="a-button-close" aria-label="Close">x</button></div><div class="a-popover-inner"></div>';
    doc.body.appendChild(popover);
    doc.body.classList.add('a-modal-scrolling');
    scrollY = 0;
    popover.querySelector('button').focus();
    log.opened += 1;
    queueMicrotask(sample); // after the observer's microtask: the pop-up must already be hidden
    const fill = () => {
      if (!popover) return;
      sample();
      if (renderOnlyWhenVisible && w.getComputedStyle(popover).visibility === 'hidden') { setTimeout(fill, 15); return; }
      if (withTable) popover.querySelector('.a-popover-inner').innerHTML = blockHtml('US MEN SHIRT', tableHtml(['Brand Size', 'Chest (in)'], [['Small', '36'], ['Medium', '40'], ['Large', '44']]));
      else popover.querySelector('.a-popover-inner').innerHTML = '<p>No chart</p>';
    };
    setTimeout(fill, 30);
    popover.querySelector('.a-button-close').addEventListener('click', () => {
      if (stuck) return; // a pop-up that ignores its own close button
      log.closed += 1;
      log.removedAt.push(Date.now());
      popover.remove();
      popover = null;
      doc.body.classList.remove('a-modal-scrolling');
    });
  });
  new w.MutationObserver((recs) => {
    for (const rec of recs) for (const n of rec.removedNodes) if (n === popover) { log.removedAt.push(Date.now()); popover = null; doc.body.classList.remove('a-modal-scrolling'); }
  }).observe(doc.body, { childList: true });
  const timer = w.setInterval(sample, 4);
  return { d, w, doc, log, input, stop: () => w.clearInterval(timer) };
}
test('strategy B: the pop-up is never visible, styles, classes, focus and scroll are restored, nothing is left open', async () => {
  const p = popoverPage({ initialScrollY: 240 });
  const before = { bodyClass: p.doc.body.getAttribute('class'), bodyStyle: p.doc.body.getAttribute('style'), htmlStyle: p.doc.documentElement.getAttribute('style') };
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com', strategies: ['B'] });
  p.stop();
  assert.equal(r.status, 'read');
  assert.equal(r.strategy, 'B');
  assert.equal(r.flash, false);
  assert.deepEqual(r.labels, ['S', 'M', 'L']);
  assert.deepEqual(r.units, ['in']);
  assert.equal(p.log.clicks, 1, 'only the page\'s own trigger was clicked, once');
  assert.ok(p.log.samples.length >= 3, 'the pop-up was observed several times');
  for (const s of p.log.samples.filter((x) => x.connected)) assert.equal(s.visibility, 'hidden', 'visible sample: ' + JSON.stringify(s));
  assert.equal(p.log.closed, 1, 'closed through its own close button');
  assert.equal(p.doc.querySelectorAll('.a-popover').length, 0, 'nothing left open');
  assert.equal(p.doc.activeElement, p.input, 'focus restored');
  assert.equal(p.doc.body.getAttribute('class'), before.bodyClass);
  assert.equal(p.doc.body.getAttribute('style'), before.bodyStyle);
  assert.equal(p.doc.documentElement.getAttribute('style'), before.htmlStyle);
  assert.deepEqual(p.log.scrollTo, [{ left: 0, top: 240, behavior: 'instant' }], 'scroll position restored');
});
test('strategy B: a pop-up that is not closed by its button is closed with Escape or removed; styles of kept nodes are restored', async () => {
  const d = dom(`<!doctype html><body><div id="keep" style="color:red">k</div>${TRIGGER}</body>`);
  const { window: w } = d;
  const doc = w.document;
  let pop = null;
  doc.querySelector('a').addEventListener('click', (e) => {
    e.preventDefault();
    pop = doc.createElement('div');
    pop.className = 'a-popover';
    pop.innerHTML = blockHtml('US Regular', tableHtml(['Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44']]));
    doc.body.appendChild(pop);
    const keep = doc.getElementById('keep');
    keep.className = 'a-popover-open'; // an existing node switched on by the page
  });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { pop.remove(); pop = null; } });
  const r = await readChart(doc, { origin: 'https://www.amazon.in', strategies: ['B'] });
  assert.equal(r.status, 'read');
  assert.equal(doc.querySelectorAll('.a-popover').length, 0);
  assert.equal(doc.getElementById('keep').getAttribute('style'), 'color:red', 'inline style restored exactly');
});
test('strategy C: used only when B found nothing; opens and closes at once, within 500 ms', async () => {
  const p = popoverPage({ renderOnlyWhenVisible: true });
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com' });
  p.stop();
  assert.equal(r.status, 'read');
  assert.equal(r.strategy, 'C');
  assert.equal(r.flash, true);
  assert.ok(p.log.clicks === 2, 'B clicked once, C clicked once');
  assert.ok(CHART_TIMING.cWaitMs < 500);
  assert.ok(r.ms < 2000, `total ${r.ms} ms`);
  const visible = p.log.samples.filter((s) => s.connected && s.visibility !== 'hidden');
  assert.ok(visible.length > 0, 'C is the visible one');
  assert.equal(p.log.closed, 2, 'both pop-ups were closed');
  assert.equal(p.doc.querySelectorAll('.a-popover').length, 0);
  assert.equal(p.doc.activeElement, p.input);
});
test('strategy C: the visible window (click to fully closed) stays under 500 ms, even when the pop-up ignores its close button', async () => {
  const p = popoverPage({ renderOnlyWhenVisible: true, withTable: false, stuck: true });
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com' });
  p.stop();
  assert.equal(r.strategy, 'C');
  assert.equal(r.flash, true);
  assert.equal(p.log.clicks, 2);
  assert.equal(p.doc.querySelectorAll('.a-popover').length, 0, 'nothing left open');
  const measured = p.log.removedAt[p.log.removedAt.length - 1] - p.log.clickAt[1];
  assert.ok(measured < 500, `C was open ${measured} ms`);
  assert.ok(r.visibleMs < 500, `reported visible window ${r.visibleMs} ms`);
  assert.ok(CHART_TIMING.cVisibleMaxMs < 500);
  assert.ok(r.ms < 2500, `total ${r.ms} ms`);
});
test('strategy C: measured visible window on a normal pop-up is under 500 ms', async () => {
  const p = popoverPage({ renderOnlyWhenVisible: true });
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com' });
  p.stop();
  assert.equal(r.strategy, 'C');
  assert.ok(r.visibleMs > 0 && r.visibleMs < 500, `visible ${r.visibleMs} ms`);
  assert.ok(p.log.removedAt[p.log.removedAt.length - 1] - p.log.clickAt[1] < 500);
});
test('no chart anywhere: unread, nothing left open, and a page without a trigger is never clicked', async () => {
  const p = popoverPage({ withTable: false });
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com' });
  p.stop();
  assert.equal(r.status, 'unread');
  assert.equal(p.doc.querySelectorAll('.a-popover').length, 0);
  assert.equal(p.doc.activeElement, p.input);
  const bare = dom('<!doctype html><body><p>No size chart here</p></body>');
  assert.equal((await readChart(bare.window.document, { origin: 'https://www.amazon.in' })).status, 'none');
});
test('a link that would navigate is never clicked', async () => {
  const d = dom('<!doctype html><body><a id="l" href="https://www.amazon.in/gp/help/sizing">Size Chart</a></body>');
  let clicks = 0;
  d.window.document.getElementById('l').addEventListener('click', (e) => { clicks += 1; e.preventDefault(); });
  assert.equal((await readChart(d.window.document, { origin: 'https://www.amazon.in' })).status, 'none');
  assert.equal(clicks, 0);
});
test('cancelling (a page navigation) stops the work before any click', async () => {
  const p = popoverPage();
  const r = await readChart(p.doc, { origin: 'https://www.amazon.com', isCancelled: () => true });
  p.stop();
  assert.equal(r.status, 'unread');
  assert.equal(p.log.clicks, 0);
});
test('openAndRead closes what it opened even when it is cancelled mid-way', async () => {
  const p = popoverPage({ withTable: false });
  const r = await openAndRead(p.doc, p.doc.querySelector('a[data-csa-c-slot-id]'), true, { isCancelled: () => true });
  p.stop();
  assert.equal(r.chart, null);
  assert.equal(p.doc.querySelectorAll('.a-popover').length, 0);
  assert.equal(p.doc.activeElement, p.input);
  await sleep(10);
});
