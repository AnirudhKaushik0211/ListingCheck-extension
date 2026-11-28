import test from 'node:test';
import assert from 'node:assert/strict';
import { asinFromUrl, isProductPage, marketOf } from '../src/urls.mjs';
import { URL_TABLE } from './url-table.mjs';
test('URL table has at least 60 cases, positive and negative', () => {
  assert.ok(URL_TABLE.length >= 60);
  assert.ok(URL_TABLE.some(([, e]) => e) && URL_TABLE.some(([, e]) => !e));
});
for (const [url, expected] of URL_TABLE) {
  test(`${expected ? 'product' : 'not a product'}: ${url}`, () => {
    const u = new URL(url);
    assert.equal(isProductPage(u.hostname, u.pathname, u.search), expected);
  });
}
test('ASIN extraction', () => {
  const g = (u) => { const x = new URL(u); return asinFromUrl(x.hostname, x.pathname, x.search); };
  assert.equal(g('https://www.amazon.in/Zentra-Simply-Better/dp/B0SYNTH059/ref=sr_1_1_sspa?th=1'), 'B0SYNTH059');
  assert.equal(g('https://www.amazon.in/exec/obidos/ASIN/B0SYNTH001/tag'), 'B0SYNTH001');
  assert.equal(g('https://www.amazon.in/gp/product?asin=B0SYNTH003'), 'B0SYNTH003');
  assert.equal(g('https://www.amazon.in/dp/0123456789'), '0123456789');
  assert.equal(g('https://www.amazon.in/gp/cart/view.html?asin=B0SYNTH001'), null);
  assert.equal(asinFromUrl('www.amazon.in', '/dp/B0SYNTH001', ''), 'B0SYNTH001');
  assert.equal(asinFromUrl('www.amazon.in', undefined, ''), null);
});

test('amazon.com: at least 15 cases, positive and negative, and no other Amazon country', () => {
  const com = URL_TABLE.filter(([u]) => /^https:\/\/(?:www\.|m\.)?amazon\.com\//.test(u));
  assert.ok(com.length >= 15);
  assert.ok(com.some(([, e]) => e) && com.some(([, e]) => !e));
  for (const host of ['smile.amazon.com', 'www.amazon.co.uk', 'www.amazon.de', 'www.amazon.ca', 'www.amazon.com.au', 'www.amazon.com.mx']) {
    assert.equal(isProductPage(host, '/dp/B0SYNTH001', ''), false, host);
  }
});
test('amazon.com ASIN extraction and market', () => {
  const g = (u) => { const x = new URL(u); return asinFromUrl(x.hostname, x.pathname, x.search); };
  assert.equal(g('https://www.amazon.com/Zentra-Chair/dp/B0SYNTH061/ref=sr_1_3?th=1'), 'B0SYNTH061');
  assert.equal(g('https://www.amazon.com/gp/aw/d/B0SYNTH062'), 'B0SYNTH062');
  assert.equal(g('https://www.amazon.com/gp/product/B0SYNTH063?psc=1'), 'B0SYNTH063');
  assert.equal(g('https://www.amazon.com/gp/cart/view.html?asin=B0SYNTH001'), null);
  assert.equal(marketOf('www.amazon.com'), 'com');
  assert.equal(marketOf('amazon.in'), 'in');
  assert.equal(marketOf('www.amazon.co.uk'), null);
});
