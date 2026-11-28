import test from 'node:test';
import assert from 'node:assert/strict';
import { clauses, usable, blockedBefore, hits } from '../src/clauses.mjs';
import { wordToNumber, parseNumber, toCm, toMonths, withinPct } from '../src/numbers.mjs';
import { parseSize, sizeKey, isLarge, conversionPairs } from '../src/size-common.mjs';
import { readPage, readDetailRows } from '../src/reader.mjs';
import { sizedImageUrl, isAllowedImageUrl, imageIdOf } from '../src/image-allow.mjs';
import { factsOf, factsOfHtml } from './helpers.mjs';
import { JSDOM } from 'jsdom';

// ---------- clauses ----------
test('clauses split after sentence marks and keep decimals', () => {
  assert.deepEqual(clauses('Slim fit. 4.5 stars; great | value'), ['Slim fit.', '4.5 stars;', 'great |', 'value']);
});
test('usable drops questions and disclaimer wording, including gift and size chart lines', () => {
  assert.equal(usable('Is it slim fit?'), false);
  for (const c of ['Also available in red', 'Colour may vary slightly', 'Model is wearing size M', 'Perfect gift for her', 'Refer to the size chart', 'Actual product may differ']) assert.equal(usable(c), false, c);
  assert.equal(usable('Regular fit cotton shirt'), true);
});
test('negation, comparison and prefix negation', () => {
  assert.equal(blockedBefore('This is not a '), true);
  assert.equal(blockedBefore('Unlike '), true);
  assert.equal(blockedBefore('Regular '), false, 'regular is a value, not a comparison');
  assert.equal(blockedBefore('This is non-', true), true);
  assert.equal(hits('not a slim fit', /slim fit/i).length, 0);
  assert.equal(hits('no assembly required', /assembly required/i).length, 0);
  assert.equal(hits('no assembly required', /no assembly required/i, { ownNegator: true }).length, 1);
});

// ---------- numbers ----------
test('number words, units and months', () => {
  assert.equal(wordToNumber('three'), 3);
  assert.equal(wordToNumber('half dozen'), 6);
  assert.equal(wordToNumber('12'), 12);
  assert.equal(wordToNumber('foo'), null);
  assert.equal(parseNumber('1,250 units'), 1250);
  assert.equal(parseNumber('2.5 m'), 2.5);
  assert.equal(toCm(1, 'in'), 2.54);
  assert.equal(toCm(2, 'm'), 200);
  assert.equal(toMonths(2, 'years'), 24);
  assert.equal(toMonths(1, 'lifetime'), Infinity);
  assert.equal(withinPct(100, 104, 5), true);
  assert.equal(withinPct(100, 110, 5), false);
});
test('size parsing', () => {
  assert.deepEqual({ ...parseSize('UK 8') }, { system: 'uk', number: 8, alpha: null, raw: 'UK 8' });
  assert.equal(parseSize('8 US').system, 'us');
  assert.equal(parseSize('UK/India 9').system, 'uk');
  assert.equal(parseSize('XXL').alpha, '2XL');
  assert.equal(parseSize('Size: M').alpha, 'M');
  assert.equal(parseSize('38').system, null);
  assert.equal(sizeKey('XXL'), sizeKey('2XL'));
  assert.equal(isLarge(parseSize('3XL')), true);
  assert.equal(isLarge(parseSize('XL')), false);
  assert.equal(parseSize('Small'), null);
  assert.ok(conversionPairs(['UK 8 / US 9']).has('uk|us'));
});
test('image url helpers', () => {
  const u = 'https://m.media-amazon.com/images/I/SYNTH123.jpg';
  assert.equal(isAllowedImageUrl(u), true);
  assert.equal(isAllowedImageUrl('https://evil.example.com/images/I/a.jpg'), false);
  assert.equal(isAllowedImageUrl('https://m.media-amazon.com/images/G/a.jpg'), false);
  assert.equal(isAllowedImageUrl('http://m.media-amazon.com/images/I/SYNTHa.jpg'), false);
  assert.equal(sizedImageUrl('https://m.media-amazon.com/images/I/SYNTH123._AC_SY300_SX300_.jpg', 500), 'https://m.media-amazon.com/images/I/SYNTH123._SL500_.jpg');
  assert.equal(sizedImageUrl(u, 500), u);
  assert.equal(imageIdOf('https://m.media-amazon.com/images/I/SYNTH123._SL500_.jpg'), 'SYNTH123');
});

// ---------- reader ----------
test('reader: title, bullets, breadcrumb, description, A+ and category', () => {
  const f = factsOf({ breadcrumb: ['Clothing & Accessories', 'Men', 'Shirts'], title: 'Zentra Shirt', bullets: ['One', 'Two'], description: 'Desc text', aplus: 'Aplus text' });
  assert.equal(f.asin, 'B0SYNTH001');
  assert.equal(f.hasTitle, true);
  assert.deepEqual(f.bullets, ['One', 'Two']);
  assert.deepEqual(f.breadcrumb, ['Clothing & Accessories', 'Men', 'Shirts']);
  assert.equal(f.description, 'Desc text');
  assert.equal(f.aplus, 'Aplus text');
  assert.equal(f.category, 'apparel');
});
test('reader: all details table forms are read with their labels', () => {
  const html = `<html><body><span id="productTitle">T</span>
    <div id="detailBullets_feature_div"><ul><li><span>Fit type : </span><span>Slim</span></li></ul></div>
    <table id="productDetails_techSpec_section_1"><tr><th>Material</th><td>Cotton</td></tr></table>
    <table id="productDetails_techSpec_section_2"><tr><th>Pattern</th><td>Solid</td></tr></table>
    <div id="productOverview_feature_div"><table><tr class="po-colour"><td>Colour</td><td>Navy</td></tr></table></div>
    <div id="productFactsDesktopExpander"><ul><li>Closure type: Zip</li></ul></div>
    <div id="poExpander"><table><tr><td>Sleeve type</td><td>Long</td></tr></table></div>
  </body></html>`;
  const f = factsOfHtml(html);
  const get = (l) => (f.rows.find((r) => r.label === l) || {}).value;
  assert.equal(get('Fit type'), 'Slim');
  assert.equal(get('Material'), 'Cotton');
  assert.equal(get('Pattern'), 'Solid');
  assert.equal(get('Colour'), 'Navy');
  assert.equal(get('Closure type'), 'Zip');
  assert.equal(get('Sleeve type'), 'Long');
});
test('reader: selectors for the selected variant, options and the native dropdown', () => {
  const f = factsOf({
    title: 'T',
    variants: { color_name: { selected: 'Navy', options: ['Navy', 'Red'] }, style_name: { selected: 'Slim', options: ['Regular', 'Slim'] }, size_name: { selected: 'M', options: ['S', 'M', 'L'], dropdown: true } },
    extra: '<div id="inline-twister-expanded-dimension-text-pattern_name">Striped</div><div id="variation_item_package_quantity"><span class="selection">Select</span></div>'
  });
  assert.equal(f.variants.selected.color_name, 'Navy');
  assert.equal(f.variants.selected.style_name, 'Slim');
  assert.equal(f.variants.selected.size_name, 'M');
  assert.equal(f.variants.selected.pattern_name, 'Striped');
  assert.equal(f.variants.selected.item_package_quantity, undefined, 'placeholders are dropped');
  assert.deepEqual(f.variants.options.style_name, ['Regular', 'Slim']);
  assert.deepEqual(f.variants.options.size_name, ['S', 'M', 'L']);
});
test('reader: size chart and main image', () => {
  const f = factsOf({ title: 'T', sizeChart: ['S', 'M', 'L'], image: 'SYNTHIMG001' });
  assert.deepEqual(f.sizeChart.sizes, ['S', 'M', 'L']);
  assert.deepEqual(f.mainImage, { url: 'https://m.media-amazon.com/images/I/SYNTHIMG001._SX679_.jpg', id: 'SYNTHIMG001' });
  const none = factsOf({ title: 'T' });
  assert.equal(none.sizeChart, null);
  assert.equal(none.mainImage, null);
  const bad = factsOfHtml('<span id="productTitle">T</span><img id="landingImage" data-old-hires="https://evil.example.com/a.jpg">');
  assert.equal(bad.mainImage, null);
});
test('reader: limits, clipping and missing sections never throw', () => {
  const long = 'x'.repeat(5000);
  const f = factsOf({ title: long, bullets: Array.from({ length: 30 }, (_, i) => long + i), rows: Array.from({ length: 100 }, (_, i) => ['Label' + i, 'v' + i]), description: 'd'.repeat(40000) });
  assert.equal(f.titleText.length, 300);
  assert.equal(f.bullets.length, 15);
  assert.ok(f.bullets.every((b) => b.length <= 600));
  assert.equal(f.rows.length, 60);
  assert.equal(f.description.length, 20000);
  const empty = readPage(new JSDOM('<html><body></body></html>').window.document, '/dp/B0SYNTH001', '');
  assert.equal(empty.hasTitle, false);
  assert.deepEqual(empty.bullets, []);
  assert.equal(readDetailRows(new JSDOM('<html></html>').window.document).length, 0);
});
test('reader: questions and reviews are never read', () => {
  const f = factsOfHtml('<span id="productTitle">T</span><div id="reviews"><p>great gift for her</p></div><div id="ask-btf_feature_div"><p>Question text</p></div>');
  assert.equal(f.description, '');
  assert.equal(f.aplus, '');
  assert.deepEqual(f.bullets, []);
});
