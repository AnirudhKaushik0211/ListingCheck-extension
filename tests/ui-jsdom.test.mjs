import test from 'node:test';
import assert from 'node:assert/strict';
import { runContent, syntheticHtml, makeChrome, pageUrl, dom, CONTENT_JS } from './helpers.mjs';

const pill = (r) => r.shadow.querySelector('.pill');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const OK_PHOTO = { ok: true, result: { status: 'ok', width: 96, height: 96, fgShare: 0.4, skinShare: 0, borderBg: 1, families: [{ family: 'blue', share: 0.95 }], clusters: [] } };

test('Case A: High and Medium expanded, Low collapsed, badge counts High and Medium only', () => {
  const r = runContent(syntheticHtml('apparel-mixed'), pageUrl());
  assert.equal(pill(r).textContent, 'ListingCheck: 1 high-risk, 2 medium-risk inconsistencies');
  assert.equal(pill(r).getAttribute('data-lc-top'), 'high');
  const cards = [...r.shadow.querySelectorAll('.panel > .card')];
  assert.deepEqual(cards.map((c) => c.getAttribute('data-lc-risk')), ['high', 'medium', 'medium']);
  const low = r.shadow.querySelector('details.lowrisk');
  assert.ok(low);
  assert.equal(low.open, false);
  assert.equal(low.querySelector('summary').textContent, 'Low-risk notes (1)');
  assert.equal(low.querySelectorAll('.card').length, 1);
  assert.equal(r.shadow.querySelector('details.notcheck').open, false);
  for (const d of r.shadow.querySelectorAll('details.rule')) assert.equal(d.open, false);
  assert.match(cards[0].textContent, /Return risk: High/);
  assert.match(cards[0].querySelector('p.msg').textContent, /^Listing says '.+' \(.+\) \u2014 but '.+' \(.+\)\.$/);
  assert.ok(cards[0].querySelector('p.why'), 'one line on why it matters for returns');
  assert.doesNotMatch(cards[0].textContent, /may have an explanation/);
});
test('Case B: Low findings are listed normally with no collapsed Low group', () => {
  const r = runContent(syntheticHtml('apparel-low-only'), pageUrl());
  assert.equal(pill(r).textContent, 'ListingCheck: 2 low-risk notes');
  assert.equal(r.shadow.querySelector('details.lowrisk'), null);
  assert.equal(r.shadow.querySelectorAll('.panel > .card').length, 2);
});
test('Case C: consistent page', () => {
  const r = runContent(syntheticHtml('apparel-consistent'), pageUrl());
  const m = /^ListingCheck: \u2713 (\d+) attributes consistent$/.exec(pill(r).textContent);
  assert.ok(m, pill(r).textContent);
  assert.ok(Number(m[1]) >= 5);
  assert.equal(pill(r).getAttribute('data-lc-top'), 'pass');
  assert.equal(r.shadow.querySelectorAll('.panel > .card').length, 0);
  assert.equal(r.shadow.querySelector('details.okgroup').open, false);
  assert.match(r.shadow.querySelector('.verdict').textContent, /No apparent inconsistencies/);
});
test('Case D: nothing checkable, with the not checkable group collapsed', () => {
  const r = runContent(syntheticHtml('empty'), pageUrl());
  assert.equal(pill(r).textContent, 'ListingCheck: Nothing checkable');
  assert.equal(r.shadow.querySelector('details.notcheck').open, false);
});
test('page text never becomes markup', () => {
  const r = runContent(syntheticHtml('xss'), pageUrl());
  assert.equal(r.shadow.querySelectorAll('img, script, b, i, iframe').length, 0);
  assert.equal(r.document.querySelectorAll('img, iframe').length, 0);
  assert.ok(r.host);
});
test('wording: never mismatch, fake or fraud in the panel; honest framing', () => {
  const r = runContent(syntheticHtml('apparel-mixed'), pageUrl());
  const t = r.shadow.textContent;
  assert.ok(!/mismatch|fake|fraud|misleading/i.test(t));
  assert.match(t, /Not an accuracy claim/);
});
test('the panel opens from the pill and Escape closes it', () => {
  const r = runContent(syntheticHtml('apparel-mixed'), pageUrl());
  const panel = r.shadow.querySelector('.panel');
  assert.equal(panel.hidden, true);
  pill(r).click();
  assert.equal(panel.hidden, false);
  assert.equal(pill(r).getAttribute('aria-expanded'), 'true');
  const ev = new r.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
  panel.dispatchEvent(ev);
  assert.equal(panel.hidden, true);
});
test('Wrong flag? saves a local record and nothing else', async () => {
  const chrome = makeChrome();
  const r = runContent(syntheticHtml('apparel-mixed'), pageUrl(), { chrome });
  const card = r.shadow.querySelector('.panel > .card');
  const flag = [...card.querySelectorAll('button')].find((b) => b.textContent === 'Wrong flag?');
  flag.click();
  const radio = card.querySelector('input[type=radio][value="value-misread"]');
  radio.checked = true;
  radio.dispatchEvent(new r.window.Event('change'));
  card.querySelector('textarea').value = 'checked the page';
  [...card.querySelectorAll('button')].find((b) => b.textContent === 'Save').click();
  await sleep(30);
  const keys = Object.keys(chrome.store).filter((k) => k.startsWith('fb:'));
  assert.equal(keys.length, 1);
  const rec = chrome.store[keys[0]];
  assert.equal(rec.schema, 1);
  assert.equal(rec.attr, 'fit-class');
  assert.equal(rec.reason, 'value-misread');
  assert.equal(rec.asin, 'B0SYNTH001');
  assert.ok(rec.values.every((v) => v.length <= 60));
  assert.ok(!('text' in rec) && !('html' in rec));
});
test('photo: the service worker reply adds a colour note, and one request is sent', async () => {
  const chrome = makeChrome({ photoReply: OK_PHOTO });
  const r = runContent(syntheticHtml('photo-colour-red'), pageUrl(), { chrome });
  await sleep(80);
  assert.equal(chrome.sent.length, 1);
  assert.equal(chrome.sent[0].type, 'lc-photo');
  assert.match(chrome.sent[0].url, /^https:\/\/m\.media-amazon\.com\/images\/I\/SYNTHNAVY02\._SL500_\.jpg$/);
  assert.match(r.shadow.textContent, /Listing says 'Red' \(Product details: Colour\) \u2014 but the main photo looks mostly blue \(95%\)\./);
  assert.match(r.shadow.textContent, /Read from the main photo; lighting can shift colours\./);
  assert.match(pill(r).textContent, /medium-risk note/);
});
test('photo: the stated colour agrees, so no photo note', async () => {
  const chrome = makeChrome({ photoReply: OK_PHOTO });
  const r = runContent(syntheticHtml('photo-colour-blue'), pageUrl(), { chrome });
  await sleep(80);
  assert.doesNotMatch(r.shadow.textContent, /Main photo looks/);
});
test('photo: the setting turns the request off', async () => {
  const chrome = makeChrome({ photoReply: OK_PHOTO });
  chrome.store.settings = { photoColour: false };
  runContent(syntheticHtml('photo-colour-red'), pageUrl(), { chrome });
  await sleep(80);
  assert.equal(chrome.sent.length, 0);
});
test('no badge on cart, sign-in, search and non-product pages', () => {
  for (const u of ['https://www.amazon.in/gp/cart/view.html', 'https://www.amazon.in/ap/signin', 'https://www.amazon.in/s?k=shirt', 'https://www.amazon.in/deals']) {
    assert.equal(runContent(syntheticHtml('apparel-mixed'), u).host, null, u);
  }
});
test('a new ASIN without a reload replaces the badge', async () => {
  const r = runContent(syntheticHtml('apparel-mixed'), pageUrl('B0SYNTH001'));
  assert.match(pill(r).textContent, /high-risk/);
  const next = dom(syntheticHtml('empty'), pageUrl('B0SYNTH001'));
  r.document.body.innerHTML = next.window.document.body.innerHTML;
  r.window.history.pushState({}, '', '/dp/B0SYNTH002');
  await sleep(1900);
  const hosts = r.document.querySelectorAll('[data-listingcheck="host"]');
  assert.equal(hosts.length, 1);
  assert.equal(hosts[0].shadowRoot.querySelector('.pill').textContent, 'ListingCheck: Nothing checkable');
});
test('the built content script has one fetch (the same-origin size-chart read) and no banned words', () => {
  const js = CONTENT_JS();
  assert.equal(js.split('fetch(').length - 1, 1);
  assert.ok(!/mismatch|fake/i.test(js));
});
