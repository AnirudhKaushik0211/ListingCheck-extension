// Real browser test (Edge and Chrome). Pages are served from synthetic fixtures through context.route, so there is no traffic to the real Amazon.
// Image requests from the service worker are answered through context.route with a generated PNG and recorded.
// Run with: npm run test:e2e
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchWithExtension } from './launch.mjs';
import { ROOT } from '../helpers.mjs';
import { FIXTURES } from '../helpers/fixtures.mjs';
import { pageHtml } from '../helpers/page.mjs';
import { navyShirtPng } from '../helpers/png.mjs';

const CHANNELS = ['msedge', 'chrome'];
const fx = (name) => pageHtml(FIXTURES[name]);
const NAVY = navyShirtPng();
const IMG_RE = /^https:\/\/m\.media-amazon\.com\/images\/I\/SYNTHNAVY0\d\._SL500_\.jpg$/;
let loaded = 0;
const failures = [];

for (const channel of CHANNELS) {
  describe(`real browser: ${channel}`, () => {
    let b;
    const requests = [];
    const imageRequests = [];
    before(async () => {
      try { b = await launchWithExtension(channel); } catch (e) { failures.push(e.message); return; }
      loaded++;
      console.log(`[e2e] ${channel} ${b.version}: extension loaded by ${b.method}, id ${b.id}`);
      b.ctx.on('request', (r) => requests.push(r.url()));
      // Catch-all first (lowest priority): any other http(s) host is aborted and recorded.
      await b.ctx.route(/^https?:\/\/(?!www\.amazon\.(?:in|com)\/|m\.media-amazon\.com\/images\/I\/)/, (r) => { requests.push('BLOCKED ' + r.request().url()); r.abort(); });
      // The service worker's image requests are answered here with a generated PNG and recorded; the catch-all above never sees them.
      await b.ctx.route(/^https:\/\/m\.media-amazon\.com\/images\/I\//, (r) => {
        const u = r.request().url();
        imageRequests.push(u);
        r.fulfill({ status: 200, contentType: 'image/png', body: NAVY });
      });
      const same = fx('apparel-fit-conflict');
      const pages = {
        '/dp/B0SYNTH101': fx('apparel-fit-conflict'),
        '/dp/B0SYNTH102': fx('footwear-material-conflict'),
        '/dp/B0SYNTH103': fx('furniture-class-conflict'),
        '/dp/B0SYNTH104': fx('apparel-consistent'),
        '/dp/B0SYNTH105': fx('apparel-mixed'),
        '/dp/B0SYNTH106': fx('apparel-low-only'),
        '/dp/B0SYNTH107': fx('photo-colour-red'),
        '/dp/B0SYNTH108': fx('photo-colour-blue'),
        '/dp/B0SYNTH109': fx('xss').replace(/<img\b[^>]*>/g, '').replace(/<script\b[\s\S]*?<\/script>/g, ''),
        '/dp/B0SYNTH120': same,
        '/dp/B0SYNTH121': fx('empty'),
        '/gp/cart/view.html': same,
        '/ap/signin': same,
        '/s': same,
        '/Some-Slug/dp/B0SYNTH110/ref=sr_1_1': same,
        '/gp/product/B0SYNTH111': same,
        '/gp/aw/d/B0SYNTH112': same,
        '/gp/aw/dp/B0SYNTH113': same,
        '/exec/obidos/ASIN/B0SYNTH114': same,
        '/o/B0SYNTH115': same,
        '/product/B0SYNTH116': same,
        '/gp/product': same
      };
      const comPages = {
        '/dp/B0SYNTH201': fx('com-fit-conflict'),
        '/dp/B0SYNTH202': fx('com-size-system'),
        '/dp/B0SYNTH203': fx('com-dimensions'),
        '/dp/B0SYNTH204': fx('com-consistent'),
        '/dp/B0SYNTH001': fx('com-title-zones'),
        '/Zentra-Chair/dp/B0SYNTH205/ref=sr_1_1': fx('com-fit-conflict'),
        '/gp/product/B0SYNTH206': fx('com-fit-conflict'),
        '/gp/aw/d/B0SYNTH207': fx('com-fit-conflict'),
        '/gp/cart/view.html': fx('com-fit-conflict'),
        '/s': fx('com-fit-conflict'),
        '/ap/signin': fx('com-fit-conflict'),
        '/checkout/entry': fx('com-fit-conflict'),
        '/product-reviews/B0SYNTH201': fx('com-fit-conflict')
      };
      await b.ctx.route(/^https:\/\/www\.amazon\.com\//, (r) => {
        const u = new URL(r.request().url());
        // Synthetic item titles (cart) are keyed by B0SYNTH001; the served page carries the ASIN of its own URL.
        const asin = /(B0SYNTH\d{3})/.exec(u.pathname);
        const body = comPages[u.pathname] && asin ? comPages[u.pathname].split('B0SYNTH001').join(asin[1]) : comPages[u.pathname];
        if (body) r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
        else r.fulfill({ status: 404, contentType: 'text/plain', body: 'not a fixture' });
      });
      await b.ctx.route(/^https:\/\/www\.amazon\.in\//, (r) => {
        const u = new URL(r.request().url());
        const asin = /(B0SYNTH\d{3})/.exec(u.pathname);
        const body = pages[u.pathname] && asin ? pages[u.pathname].split('B0SYNTH001').join(asin[1]) : pages[u.pathname];
        if (body) r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
        else r.fulfill({ status: 404, contentType: 'text/plain', body: 'not a fixture' });
      });
    });
    after(async () => {
      if (b) {
        mkdirSync(join(ROOT, '.tmp'), { recursive: true });
        writeFileSync(join(ROOT, '.tmp', `e2e-requests-${channel}.txt`), requests.join('\n'));
        await b.close();
      }
    });
    const open = async (path, origin = 'https://www.amazon.in') => {
      const page = await b.ctx.newPage();
      await page.goto(origin + path);
      await page.waitForSelector('[data-listingcheck="host"]', { state: 'attached', timeout: 15000 });
      await page.waitForTimeout(500);
      return page;
    };
    const pillText = (page) => page.locator('button.pill').innerText();
    const skip = (t) => { if (!b) { t.skip('extension not loaded in ' + channel); return true; } return false; };

    test('fit conflict: a high-risk inconsistency with both sources on the Fit card', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH101');
      const text = await pillText(page);
      assert.match(text, /high-risk/);
      assert.match(text, /inconsisten/);
      await page.locator('button.pill').click();
      const card = page.locator('.card[data-lc-attr="fit-class"]');
      const t2 = await card.innerText();
      assert.match(t2, /Fit/);
      assert.match(t2, /Selected style/);
      assert.match(t2, /Item title \(cart\)/);
      assert.match(t2, /Return risk: High/);
      await page.close();
    });
    test('material conflict: a medium-risk inconsistency naming both phrases', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH102');
      assert.match(await pillText(page), /medium-risk inconsisten/);
      await page.locator('button.pill').click();
      const t2 = await page.locator('.card[data-lc-attr="material"]').innerText();
      assert.match(t2, /Genuine Leather/i);
      assert.match(t2, /PU/);
      await page.close();
    });
    test('class conflict: breadcrumb Chairs against title Dining Table', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH103');
      assert.match(await pillText(page), /high-risk inconsisten/);
      await page.locator('button.pill').click();
      const t2 = await page.locator('.card[data-lc-attr="product-class"]').innerText();
      assert.match(t2, /Chairs/);
      assert.match(t2, /Dining Table/);
      await page.close();
    });
    test('consistent page: a check mark badge with at least five attributes', async (t) => {
      if (skip(t)) return;
      const n0 = imageRequests.length;
      const page = await open('/dp/B0SYNTH104');
      await page.waitForFunction(() => /consistent/.test(document.querySelector('[data-listingcheck="host"]').shadowRoot.querySelector('.pill').textContent), null, { timeout: 15000 });
      const m = /^ListingCheck: \u2713 (\d+) attributes consistent$/.exec(await pillText(page));
      assert.ok(m, 'badge text');
      assert.ok(Number(m[1]) >= 5, 'N is ' + m[1]);
      await page.locator('button.pill').click();
      assert.equal(await page.locator('.panel > .card').count(), 0);
      assert.ok(imageRequests.length - n0 <= 1);
      await page.close();
    });
    test('title zones and range mentions (0.3.2): no colour, fit or gender finding on a Gold Label jeans page with a fit guide and a brand module', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH001', 'https://www.amazon.com');
      await page.locator('button.pill').click();
      const actionable = await page.locator('.card[data-lc-tier="inconsistent"], .card[data-lc-tier="note"]').evaluateAll((cs) => cs.map((c) => c.getAttribute('data-lc-attr')));
      for (const attr of ['colour', 'fit-class', 'gender-age', 'size-title']) assert.ok(!actionable.includes(attr), attr + ' should not be flagged: ' + actionable.join(','));
      const host = await page.locator('[data-listingcheck="host"]').evaluate((h) => h.shadowRoot.textContent);
      assert.doesNotMatch(host, /'Gold'/);
      assert.equal(await page.locator('.card[data-lc-attr="colour"]').getAttribute('data-lc-tier'), 'consistent');
      await page.close();
    });
    test('mixed page (Case A): badge counts High and Medium, Low sits in a closed group', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH105');
      assert.equal(await pillText(page), 'ListingCheck: 1 high-risk, 2 medium-risk inconsistencies');
      await page.locator('button.pill').click();
      const low = page.locator('details.lowrisk');
      assert.equal(await low.count(), 1);
      assert.equal(await low.evaluate((d) => d.open), false);
      assert.match(await low.locator(':scope > summary').innerText(), /Low-risk notes \(1\)/);
      assert.equal(await page.locator('.panel > .card').count(), 3);
      for (const c of await page.locator('.panel > .card').all()) assert.equal(await c.isVisible(), true);
      assert.equal(await page.locator('details.notcheck').evaluate((d) => d.open), false);
      await page.close();
    });
    test('low-only page (Case B): the Low cards are listed without opening anything', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH106');
      assert.match(await pillText(page), /low-risk note/);
      await page.locator('button.pill').click();
      assert.equal(await page.locator('details.lowrisk').count(), 0);
      const cards = await page.locator('.panel > .card').all();
      assert.ok(cards.length >= 1);
      for (const c of cards) assert.equal(await c.isVisible(), true);
      await page.close();
    });
    test('photo colour: a navy photo against a stated Red is a note; against Blue there is none; one image request each', async (t) => {
      if (skip(t)) return;
      const n0 = imageRequests.length;
      const red = await open('/dp/B0SYNTH107');
      await red.waitForFunction(() => /main photo looks mostly/.test(document.querySelector('[data-listingcheck="host"]').shadowRoot.textContent), null, { timeout: 15000 });
      await red.locator('button.pill').click();
      const card = await red.locator('.card[data-lc-attr="colour"]').innerText();
      assert.match(card, /\u2014 but the main photo looks mostly blue \(\d+%\)\./);
      assert.match(card, /Read from the main photo; lighting can shift colours\./);
      assert.equal(await red.locator('.card[data-lc-attr="colour"]').getAttribute('data-lc-tier'), 'note');
      assert.equal(imageRequests.length - n0, 1);
      await red.close();
      const blue = await open('/dp/B0SYNTH108');
      await blue.waitForTimeout(2500);
      assert.doesNotMatch(await blue.locator('[data-listingcheck="host"]').evaluate((h) => h.shadowRoot.textContent), /main photo looks mostly/);
      assert.equal(imageRequests.length - n0, 2);
      for (const u of imageRequests) assert.match(u, IMG_RE);
      await blue.close();
    });
    test('cart, sign-in and search pages get no badge', async (t) => {
      if (skip(t)) return;
      for (const p of ['/gp/cart/view.html', '/ap/signin', '/s']) {
        const page = await b.ctx.newPage();
        await page.goto('https://www.amazon.in' + p);
        await page.waitForTimeout(1800);
        assert.equal(await page.locator('[data-listingcheck="host"]').count(), 0, p);
        await page.close();
      }
    });
    test('every product URL format gets a badge', async (t) => {
      if (skip(t)) return;
      const paths = ['/Some-Slug/dp/B0SYNTH110/ref=sr_1_1?th=1&psc=1', '/gp/product/B0SYNTH111', '/gp/aw/d/B0SYNTH112', '/gp/aw/dp/B0SYNTH113', '/exec/obidos/ASIN/B0SYNTH114', '/o/B0SYNTH115', '/product/B0SYNTH116', '/gp/product?asin=B0SYNTH117'];
      for (const p of paths) {
        const page = await open(p);
        assert.match(await pillText(page), /^ListingCheck: /, p);
        await page.close();
      }
    });
    test('navigation without a reload updates the badge', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH120');
      assert.match(await pillText(page), /high-risk/);
      const empty = fx('empty');
      await page.evaluate((html) => {
        const d = new DOMParser().parseFromString(html, 'text/html');
        document.querySelector('#productTitle').textContent = d.querySelector('#productTitle').textContent;
        for (const id of ['feature-bullets', 'variation_style_name', 'wayfinding-breadcrumbs_feature_div']) { const e = document.getElementById(id); if (e) e.remove(); }
        for (const e of document.querySelectorAll('table')) e.remove();
        history.pushState({}, '', '/dp/B0SYNTH121');
      }, empty);
      await page.waitForFunction(() => /Nothing checkable/.test(document.querySelector('[data-listingcheck="host"]')?.shadowRoot.querySelector('.pill').textContent || ''), null, { timeout: 15000 });
      assert.equal(await page.locator('[data-listingcheck="host"]').count(), 1);
      await page.close();
    });
    test('page text never becomes markup in a real page', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH109');
      await page.locator('button.pill').click();
      const counts = await page.locator('[data-listingcheck="host"]').evaluate((h) => h.shadowRoot.querySelectorAll('img, script, iframe, b, i').length);
      assert.equal(counts, 0);
      assert.equal(await page.evaluate(() => document.querySelectorAll('img').length), 0);
      await page.close();
    });
    test('Wrong flag? saves a record that the options page lists and exports', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH101');
      await page.locator('button.pill').click();
      const card = page.locator('.card[data-lc-attr="fit-class"]');
      await card.getByRole('button', { name: 'Wrong flag?' }).click();
      await card.locator('input[value="not-comparable"]').check();
      await card.getByRole('button', { name: 'Save' }).click();
      await page.waitForTimeout(500);
      await page.close();
      const opt = await b.ctx.newPage();
      await opt.goto(`chrome-extension://${b.id}/options.html`);
      await opt.waitForSelector('#rows tr');
      assert.match(await opt.locator('#rows').innerText(), /fit-class/);
      const [download] = await Promise.all([opt.waitForEvent('download'), opt.click('#export')]);
      assert.match(download.suggestedFilename(), /^listingcheck-feedback-\d{4}-\d{2}-\d{2}\.json$/);
      const data = JSON.parse(readFileSync(await download.path(), 'utf8'));
      assert.equal(data.schema, 'listingcheck-feedback/1');
      assert.ok(data.records.length >= 1);
      assert.equal(data.records[0].attr, 'fit-class');
      await opt.evaluate(() => new Promise((r) => chrome.storage.local.clear(r)));
      await opt.close();
    });
    test('popup states the privacy position', async (t) => {
      if (skip(t)) return;
      const pop = await b.ctx.newPage();
      await pop.goto(`chrome-extension://${b.id}/popup.html`);
      assert.match(await pop.innerText('body'), /Nothing is sent anywhere/);
      assert.match(await pop.innerText('body'), /main image/);
      const hrefs = await pop.locator('#links a').evaluateAll((as) => as.map((a) => [a.textContent, a.href, a.target, a.rel]));
      assert.deepEqual(hrefs, [['Project website', 'https://anirudhkaushik0211.github.io/ListingCheck-extension/', '_blank', 'noopener noreferrer'], ['Source on GitHub', 'https://github.com/AnirudhKaushik0211/ListingCheck-extension', '_blank', 'noopener noreferrer']]);
      await pop.close();
    });
    const COM = 'https://www.amazon.com';
    test('amazon.com fit conflict: a high-risk inconsistency with both sources on the Fit card', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH201', COM);
      assert.match(await pillText(page), /high-risk inconsisten/);
      await page.locator('button.pill').click();
      const t2 = await page.locator('.card[data-lc-attr="fit-class"]').innerText();
      assert.match(t2, /Fit type/);
      assert.match(t2, /Slim Fit/);
      assert.match(t2, /Return risk: High/);
      await page.close();
    });
    test('amazon.com size system: US in the title against UK in the selected size', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH202', COM);
      assert.match(await pillText(page), /high-risk inconsisten/);
      await page.locator('button.pill').click();
      const t2 = await page.locator('.card[data-lc-attr="size-system"]').innerText();
      assert.match(t2, /UK 8/);
      assert.match(t2, /US 8/);
      await page.close();
    });
    test('amazon.com dimensions: inches against centimetres beyond tolerance', async (t) => {
      if (skip(t)) return;
      const page = await open('/dp/B0SYNTH203', COM);
      assert.match(await pillText(page), /high-risk inconsisten/);
      await page.locator('button.pill').click();
      const t2 = await page.locator('.card[data-lc-attr="dimensions"]').innerText();
      assert.match(t2, /47"D x 23"W x 30"H/);
      assert.match(t2, /90 x 60 x 75 cm/);
      await page.close();
    });
    test('amazon.com consistent page: a check mark badge, and one request for the main image', async (t) => {
      if (skip(t)) return;
      const n0 = imageRequests.length;
      const page = await open('/dp/B0SYNTH204', COM);
      await page.waitForFunction(() => /consistent/.test(document.querySelector('[data-listingcheck="host"]').shadowRoot.querySelector('.pill').textContent), null, { timeout: 15000 });
      const m = /^ListingCheck: \u2713 (\d+) attributes consistent$/.exec(await pillText(page));
      assert.ok(m, 'badge text');
      assert.ok(Number(m[1]) >= 5, 'N is ' + m[1]);
      await page.locator('button.pill').click();
      assert.equal(await page.locator('.panel > .card').count(), 0);
      assert.ok(imageRequests.length - n0 <= 1);
      await page.close();
    });
    test('amazon.com product URL formats get a badge', async (t) => {
      if (skip(t)) return;
      for (const p of ['/Zentra-Chair/dp/B0SYNTH205/ref=sr_1_1?th=1&psc=1', '/gp/product/B0SYNTH206', '/gp/aw/d/B0SYNTH207']) {
        const page = await open(p, COM);
        assert.match(await pillText(page), /^ListingCheck: /, p);
        await page.close();
      }
    });
    test('amazon.com cart, sign-in, checkout, search and review pages run no script and get no badge', async (t) => {
      if (skip(t)) return;
      for (const p of ['/gp/cart/view.html', '/ap/signin', '/s', '/checkout/entry', '/product-reviews/B0SYNTH201']) {
        const page = await b.ctx.newPage();
        await page.goto(COM + p);
        await page.waitForTimeout(1800);
        assert.equal(await page.locator('[data-listingcheck="host"]').count(), 0, p);
        await page.close();
      }
    });
    test('network: only the fixture hosts, extension pages and the image host; nothing blocked', async (t) => {
      if (skip(t)) return;
      const external = requests.filter((u) => !/^(https:\/\/www\.amazon\.(?:in|com)\/|chrome-extension:\/\/|data:|about:|blob:)/.test(u) && !IMG_RE.test(u));
      assert.deepEqual(external, [], 'requests to other hosts: ' + external.join(', '));
      assert.ok(imageRequests.length >= 3, 'image requests were made');
      for (const u of imageRequests) assert.match(u, IMG_RE);
    });
  });
}
test('the extension loaded in Edge and in Chrome', () => {
  assert.equal(loaded, CHANNELS.length, 'extension could not be loaded in every browser: ' + failures.join(' || '));
});
