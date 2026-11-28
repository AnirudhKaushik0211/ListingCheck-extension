// Real browser test (Edge and Chrome) for 0.3.0: automatic size-chart reading and customer fit feedback, on amazon.in and amazon.com.
// Pages are synthetic and served through context.route; nothing reaches the real Amazon.
// Scenarios: (a) chart embedded in the page (strategy A), (b) chart behind a pop-up that is never visible (strategy B), (c) US/EU conflict is High,
// (d) "Runs small 60%" with no size advice is a High note, (e) "True to size" is clean, (f) option off means no chart reading, (g) the one same-origin request.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launchWithExtension } from './launch.mjs';
import { pageHtml } from '../helpers/page.mjs';
import { tableHtml, blockHtml, TRIGGER } from '../helpers/chart.mjs';

const CHANNELS = ['msedge', 'chrome'];
const HOSTS = [
  { id: 'in', origin: 'https://www.amazon.in', crumb: ['Clothing & Accessories', 'Shirts'], shoe: ['Shoes & Handbags', 'Shoes'] },
  { id: 'com', origin: 'https://www.amazon.com', crumb: ['Clothing, Shoes & Jewelry', 'Clothing', 'Shirts'], shoe: ['Clothing, Shoes & Jewelry', 'Shoes'] }
];
const CHART = blockHtml('US MEN SHIRT', tableHtml(['Brand Size', 'Chest (in)'], [['Small', '36'], ['Medium', '40'], ['Large', '44'], ['X-Large', '48']]));
const SHOE_CHART = blockHtml('US Shoe', tableHtml(['Brand Size', 'US Size', 'Foot Length (cm)'], [['41', '8', '26'], ['42', '9', '27'], ['43', '10', '28']]));
const base = (h, o = {}) => pageHtml({
  breadcrumb: o.crumb || h.crumb, title: o.title || "Zentra Men's Cotton Shirt", bullets: o.bullets || ['Soft cotton shirt for daily wear', 'Machine washable fabric'],
  variants: { size_name: { selected: o.selected || 'M', options: o.options || ['S', 'M', 'L', 'XL', 'XXL'] } }, rows: o.rows, extra: o.extra
});
/** The page's own script: a size-chart link that opens a pop-up with the chart 40 ms after the click (like an ajax load) and a close button. It samples the pop-up every frame. */
const popoverScript = (chart) => `<script>
window.__lc = { clicks: 0, opened: 0, closed: 0, frames: 0, visibleFrames: 0 };
(function () {
  var trig = document.querySelector('a[data-csa-c-slot-id="sizeguide-desktop-popover"]');
  var pop = null;
  trig.addEventListener('click', function (e) {
    e.preventDefault(); window.__lc.clicks++;
    if (pop) return;
    setTimeout(function () {
      pop = document.createElement('div'); pop.id = 'lc-pop'; pop.className = 'a-popover a-popover-modal';
      pop.style.cssText = 'position:fixed;top:40px;left:40px;width:420px;height:300px;background:#fff;z-index:99999;border:1px solid #000';
      pop.innerHTML = '<div class="a-popover-header"><button class="a-button-close" aria-label="Close">x</button></div><div class="a-popover-inner">Loading</div>';
      document.body.appendChild(pop); window.__lc.opened++;
      pop.querySelector('.a-button-close').addEventListener('click', function () { pop.remove(); pop = null; window.__lc.closed++; });
      setTimeout(function () { if (pop) pop.querySelector('.a-popover-inner').innerHTML = ${JSON.stringify(chart)}; }, 150);
    }, 40);
  });
  function sample() {
    var p = document.getElementById('lc-pop');
    if (!p) return;
    window.__lc.frames++;
    var cs = getComputedStyle(p); var r = p.getBoundingClientRect();
    if (cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0' && r.width > 0 && r.height > 0) window.__lc.visibleFrames++;
  }
  function frame() { sample(); requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
  setInterval(sample, 3);
})();
</script>`;
/** A pop-up that renders its chart only while it is visible (so strategy B finds nothing and C is needed). It records when it was clicked, first visible and removed. stuck: the close button does nothing. */
const visibleOnlyScript = (chart, stuck) => `<script>
window.__lc = { clicks: 0, clickAt: [], removedAt: [], firstVisibleAt: [], lastVisibleAt: 0 };
(function () {
  var trig = document.querySelector('a[data-csa-c-slot-id="sizeguide-desktop-popover"]');
  var pop = null; var stuck = ${stuck ? 'true' : 'false'};
  new MutationObserver(function (recs) { recs.forEach(function (r) { r.removedNodes.forEach(function (n) { if (n.id === 'lc-pop') { window.__lc.removedAt.push(performance.now()); } }); }); }).observe(document.body, { childList: true });
  trig.addEventListener('click', function (e) {
    e.preventDefault(); window.__lc.clicks++; window.__lc.clickAt.push(performance.now());
    if (pop && pop.isConnected) return;
    pop = document.createElement('div'); pop.id = 'lc-pop'; pop.className = 'a-popover a-popover-modal';
    pop.style.cssText = 'position:fixed;top:40px;left:40px;width:420px;height:300px;background:#fff;z-index:99999;border:1px solid #000';
    pop.innerHTML = '<div class="a-popover-header"><button class="a-button-close" aria-label="Close">x</button></div><div class="a-popover-inner">Loading</div>';
    document.body.appendChild(pop);
    var mine = pop; var seen = false;
    mine.querySelector('.a-button-close').addEventListener('click', function () { if (!stuck) mine.remove(); });
    var iv = setInterval(function () {
      if (!mine.isConnected) { clearInterval(iv); return; }
      var cs = getComputedStyle(mine);
      if (cs.visibility !== 'hidden' && cs.display !== 'none') {
        if (!seen) { seen = true; window.__lc.firstVisibleAt.push(performance.now()); }
        window.__lc.lastVisibleAt = performance.now();
        if (!mine.querySelector('table')) mine.querySelector('.a-popover-inner').innerHTML = ${JSON.stringify(chart)};
      }
    }, 5);
  });
})();
</script>`;
const PATHS = {
  a: (h) => base(h, { extra: `<div class="a-popover-preload" id="a-popover-sizeGuide" style="display:none">${CHART}</div>${TRIGGER}` }),
  b: (h) => base(h, { extra: TRIGGER + popoverScript(CHART) }),
  c: (h) => base(h, { crumb: h.shoe, title: "Zentra Men's Running Shoes EU 42", selected: 'EU 42', options: ['EU 41', 'EU 42', 'EU 43'], extra: `<div class="a-popover-preload" id="a-popover-sizeGuide" style="display:none">${SHOE_CHART}</div>${TRIGGER}` }),
  d: (h) => base(h, { extra: '<div id="fit-summary"><span>Fit: Runs small 60%</span></div>' }),
  e: (h) => base(h, { rows: [['Fit to Size Sentiment', 'fits true to size']] }),
  f: (h) => base(h, { extra: TRIGGER + popoverScript(CHART) }),
  h: (h) => base(h, { extra: TRIGGER + visibleOnlyScript(CHART, false) }),
  i: (h) => base(h, { extra: TRIGGER + visibleOnlyScript(CHART, true) }),
  g: (h) => base(h, { extra: `<span class="a-declarative" data-action="a-popover" data-a-popover='{"name":"sizeGuide","url":"/gp/size-chart/B0SYNTH30G"}'><a data-csa-c-slot-id="sizeguide-desktop-popover" href="javascript:void(0)" role="button"><span>Size Chart</span></a></span><script>window.__lc={clicks:0};document.querySelector('a[data-csa-c-slot-id]').addEventListener('click',function(){window.__lc.clicks++;});</script>` })
};
const ASIN = { a: 'B0SYNTH30A', b: 'B0SYNTH30B', c: 'B0SYNTH30C', d: 'B0SYNTH30D', e: 'B0SYNTH30E', f: 'B0SYNTH30F', g: 'B0SYNTH30G', h: 'B0SYNTH30H', i: 'B0SYNTH30I' };
let loaded = 0;
const failures = [];
for (const channel of CHANNELS) {
  describe(`size chart and fit feedback, real browser: ${channel}`, () => {
    let b;
    const requests = [];
    before(async () => {
      try { b = await launchWithExtension(channel); } catch (e) { failures.push(e.message); return; }
      loaded++;
      b.ctx.on('request', (r) => requests.push({ url: r.url(), method: r.method(), type: r.resourceType(), headers: r.headers() }));
      await b.ctx.route(/^https?:\/\/(?!www\.amazon\.(?:in|com)\/|m\.media-amazon\.com\/images\/I\/)/, (r) => { requests.push({ url: 'BLOCKED ' + r.request().url(), method: r.request().method() }); r.abort(); });
      await b.ctx.route(/^https:\/\/m\.media-amazon\.com\/images\/I\//, (r) => r.abort());
      for (const h of HOSTS) {
        await b.ctx.route(new RegExp('^' + h.origin.replace(/[.]/g, '\\.') + '/'), (r) => {
          const u = new URL(r.request().url());
          const m = /^\/dp\/B0SYNTH30([A-I])$/.exec(u.pathname);
          if (m) { r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PATHS[m[1].toLowerCase()](h) }); return; }
          if (u.pathname === '/gp/size-chart/B0SYNTH30G') { r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<div>${CHART}</div>` }); return; }
          r.fulfill({ status: 404, contentType: 'text/plain', body: 'not a fixture' });
        });
      }
    });
    after(async () => { if (b) await b.close(); });
    const skip = (t) => { if (!b) { t.skip('extension not loaded in ' + channel); return true; } return false; };
    const open = async (h, key) => {
      const page = await b.ctx.newPage();
      await page.goto(`${h.origin}/dp/${ASIN[key]}`);
      await page.waitForSelector('[data-listingcheck="host"]', { state: 'attached', timeout: 15000 });
      return page;
    };
    const card = (page, attr) => page.locator(`.card[data-lc-attr="${attr}"]`);
    const pill = (page) => page.locator('button.pill').innerText();
    const notCheckable = async (page) => { await page.locator('details.notcheck').evaluate((d) => { d.open = true; }); return page.locator('details.notcheck').innerText({ timeout: 3000 }); };
    const setOption = async (value) => {
      const opt = await b.ctx.newPage();
      await opt.goto(`chrome-extension://${b.id}/options.html`);
      const box = opt.locator('#readCharts');
      if (value) await box.check(); else await box.uncheck();
      await opt.waitForTimeout(300);
      await opt.close();
    };
    for (const h of HOSTS) {
      describe(h.id, () => {
        test('(a) a chart embedded in the page (strategy A) with a missing size gives a note, with no click and no request', async (t) => {
          if (skip(t)) return;
          const n0 = requests.length;
          const page = await open(h, 'a');
          await card(page, 'chart-coverage').waitFor({ state: 'attached', timeout: 10000 });
          await page.locator('button.pill').click();
          const text = await card(page, 'chart-coverage').innerText();
          assert.match(text, /Size options offer '2XL' \u2014 but the size chart does not list it\./);
          assert.match(text, /Return risk: Medium/);
          assert.equal(await card(page, 'chart-coverage').getAttribute('data-lc-tier'), 'note');
          assert.equal(await page.locator('.a-popover:not(.a-popover-preload)').count(), 0);
          assert.deepEqual(requests.slice(n0).filter((r) => /size-chart|BLOCKED/.test(r.url)), []);
          const host = page.locator('[data-listingcheck="host"]');
          assert.deepEqual([await host.getAttribute('data-lc-chart'), await host.getAttribute('data-lc-chart-strategy'), await host.getAttribute('data-lc-chart-flash'), await host.getAttribute('data-lc-chart-units'), await host.getAttribute('data-lc-chart-systems')], ['read', 'A', 'no', 'in', 'us']);
          await page.close();
        });
        test('(b) a chart behind a pop-up trigger (strategy B) is read and the pop-up is never visible', async (t) => {
          if (skip(t)) return;
          const page = await open(h, 'b');
          await card(page, 'chart-coverage').waitFor({ state: 'attached', timeout: 10000 });
          await page.waitForFunction(() => window.__lc.closed >= 1, null, { timeout: 5000 });
          const lc = await page.evaluate(() => window.__lc);
          assert.equal(lc.clicks, 1, 'the trigger was clicked once');
          assert.equal(lc.opened, 1);
          assert.equal(lc.closed, 1, 'the pop-up was closed again');
          assert.ok(lc.frames >= 1, 'the pop-up existed during at least one sampled frame (' + lc.frames + ')');
          assert.equal(lc.visibleFrames, 0, 'the pop-up was never visible in a sampled frame');
          assert.equal(await page.locator('#lc-pop').count(), 0, 'nothing left open');
          assert.equal(await page.evaluate(() => document.body.getAttribute('style')), null);
          const host = page.locator('[data-listingcheck="host"]');
          assert.deepEqual([await host.getAttribute('data-lc-chart'), await host.getAttribute('data-lc-chart-strategy'), await host.getAttribute('data-lc-chart-flash')], ['read', 'B', 'no']);
          await page.locator('button.pill').click();
          assert.match(await card(page, 'chart-coverage').innerText(), /Size options offer '2XL' \u2014 but the size chart does not list it/);
          await page.close();
        });
        test('(c) a US chart against an EU size system is a High apparent inconsistency', async (t) => {
          if (skip(t)) return;
          const page = await open(h, 'c');
          await card(page, 'chart-system').waitFor({ state: 'attached', timeout: 10000 });
          assert.match(await pill(page), /high-risk inconsisten/);
          await page.locator('button.pill').click();
          const text = await card(page, 'chart-system').innerText();
          assert.match(text, /Listing says 'EU 42' \(.+\) \u2014 but the size chart is in US sizes, with no conversion\./);
          assert.match(text, /Return risk: High/);
          assert.equal(await card(page, 'chart-system').getAttribute('data-lc-tier'), 'inconsistent');
          await page.close();
        });
        test('(d) "Runs small 60%" with no size advice gives a High note that says it is customer feedback', async (t) => {
          if (skip(t)) return;
          const page = await open(h, 'd');
          await card(page, 'fit-feedback').waitFor({ state: 'attached', timeout: 10000 });
          assert.match(await pill(page), /1 high-risk note/);
          await page.locator('button.pill').click();
          const text = await card(page, 'fit-feedback').innerText();
          assert.match(text, /Customers say it runs small \(60%\) \u2014 but the listing gives no sizing advice\./);
          assert.match(text, /From customer reviews, not the listing\./);
          assert.match(text, /Return risk: High/);
          assert.equal(await card(page, 'fit-feedback').getAttribute('data-lc-tier'), 'note');
          await page.close();
        });
        test('(e) "True to size" gives a clean page', async (t) => {
          if (skip(t)) return;
          const page = await open(h, 'e');
          await page.waitForFunction(() => /consistent/.test(document.querySelector('[data-listingcheck="host"]').shadowRoot.querySelector('.pill').textContent), null, { timeout: 10000 });
          assert.match(await pill(page), /^ListingCheck: \u2713 \d+ attributes? consistent$/);
          await page.locator('button.pill').click();
          assert.equal(await page.locator('.panel > .card').count(), 0);
          await page.locator('details.okgroup > summary').click();
          assert.match(await page.locator('details.okgroup').innerText(), /Customer fit feedback/);
          await page.close();
        });
        test('(f) with "Read size charts automatically" off, the chart is not read and the trigger is never clicked', async (t) => {
          if (skip(t)) return;
          await setOption(false);
          try {
            const page = await open(h, 'f');
            await page.waitForTimeout(3500);
            const lc = await page.evaluate(() => window.__lc);
            assert.deepEqual({ clicks: lc.clicks, opened: lc.opened }, { clicks: 0, opened: 0 });
            assert.equal(await card(page, 'chart-coverage').count(), 0);
            await page.locator('button.pill').click();
            assert.match(await notCheckable(page).catch(() => ''), /Can't check size chart sizes \u2014 automatic size-chart reading is off/);
            await page.close();
          } finally { await setOption(true); }
        });
        test('(g) a trigger that carries a URL: one read-only GET to the page\'s own origin, then the chart is read without any click', async (t) => {
          if (skip(t)) return;
          const n0 = requests.length;
          const page = await open(h, 'g');
          await card(page, 'chart-coverage').waitFor({ state: 'attached', timeout: 10000 });
          const mine = requests.slice(n0).filter((r) => r.url.includes('/gp/size-chart/'));
          assert.equal(mine.length, 1, 'exactly one request for the chart');
          assert.equal(mine[0].url, `${h.origin}/gp/size-chart/B0SYNTH30G`, 'the exact URL, no extra parameters');
          assert.equal(mine[0].method, 'GET');
          assert.equal(requests.slice(n0).filter((r) => /BLOCKED/.test(r.url)).length, 0);
          assert.equal((await page.evaluate(() => window.__lc)).clicks, 0, 'no click was needed');
          assert.equal(await page.locator('[data-listingcheck="host"]').getAttribute('data-lc-chart-strategy'), 'A');
          await page.close();
        });
        for (const [key, label, stuck] of [['h', '(h)', false], ['i', '(i) even when the pop-up ignores its close button', true]]) {
          test(`${label} strategy C (the fallback): the visible window from click to fully closed is under 500 ms, and nothing is left open`, async (t) => {
            if (skip(t)) return;
            const page = await open(h, key);
            await card(page, 'chart-coverage').waitFor({ state: 'attached', timeout: 10000 });
            await page.waitForFunction(() => window.__lc.removedAt.length >= 2, null, { timeout: 5000 });
            const lc = await page.evaluate(() => window.__lc);
            assert.equal(lc.clicks, 2, 'B clicked once (invisible, found nothing), C clicked once');
            assert.equal(lc.firstVisibleAt.length, 1, 'only the strategy C pop-up was ever visible');
            const last = lc.clickAt.length - 1;
            const open_ms = lc.removedAt[last] - lc.clickAt[last];
            const seen_ms = lc.removedAt[last] - lc.firstVisibleAt[0];
            assert.ok(open_ms < 500, `strategy C open-to-closed took ${Math.round(open_ms)} ms${stuck ? ' (forced removal)' : ''}`);
            assert.ok(seen_ms < 500 && seen_ms >= 0, `visible for ${Math.round(seen_ms)} ms`);
            assert.equal(await page.locator('#lc-pop').count(), 0, 'nothing left open');
            const host = page.locator('[data-listingcheck="host"]');
            assert.deepEqual([await host.getAttribute('data-lc-chart'), await host.getAttribute('data-lc-chart-strategy'), await host.getAttribute('data-lc-chart-flash')], ['read', 'C', 'yes']);
            assert.equal(await page.evaluate(() => document.body.getAttribute('style')), null);
            await page.close();
          });
        }
      });
    }
  });
}
test('at least one browser loaded the extension', () => {
  assert.ok(loaded >= 1, 'no browser could load the extension: ' + failures.join(' | '));
});
