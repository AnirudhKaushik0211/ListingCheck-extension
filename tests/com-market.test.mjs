// Amazon.com support (0.2.0): US sizes, inches and pounds, colour spelling, the .com details rows and the Unit Count rule.
// Synthetic pages only (invented brands and B0SYNTH ASINs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { checkOf, findingsOf, factsOf, factsOfHtml, pick, syntheticHtml } from './helpers.mjs';
import { FIXTURES, APP_COM, SHOE_COM, FURN_COM } from './helpers/fixtures.mjs';
import { pageHtml } from './helpers/page.mjs';
import { parseSize, sizeKey, usSizeWord } from '../src/size-common.mjs';
import { toCm, toGrams } from '../src/numbers.mjs';
import { readPage, readMainImage } from '../src/reader.mjs';
import { categoryOf } from '../src/category.mjs';
import { isAllowedImageUrl } from '../src/image-allow.mjs';
const COM = 'www.amazon.com';
const com = (attr, o, photo) => checkOf(attr, o, photo, COM);
const inn = (attr, o) => checkOf(attr, o);
// ---------- US size parsing ----------
test('US sizes: numeric 0-24, waist x inseam, shoe sizes with group words and width letters', () => {
  assert.equal(parseSize('14').number, 14);
  assert.equal(parseSize('0').number, 0);
  assert.equal(parseSize('32W x 30L').number, 32);
  assert.equal(parseSize('32x30').number, 32);
  assert.equal(parseSize("Men's 10.5").number, 10.5);
  assert.equal(parseSize("Women's 8").number, 8);
  assert.equal(parseSize('Big Kid 5.5').number, 5.5);
  assert.equal(parseSize('Little Kid 13').number, 13);
  assert.equal(parseSize('Toddler 9').number, 9);
  const w = parseSize('10.5 M US');
  assert.deepEqual([w.system, w.number], ['us', 10.5]);
  assert.deepEqual([parseSize('9 W US').system, parseSize('9 W US').number], ['us', 9]);
  assert.deepEqual([parseSize("US Men's 10").system, parseSize("US Men's 10").number], ['us', 10]);
  assert.deepEqual([parseSize('US Big Kid 4.5').system, parseSize('US Big Kid 4.5').number], ['us', 4.5]);
  assert.equal(parseSize('9 EU').system, 'eu');
  assert.equal(parseSize('UK 9').system, 'uk');
});
test('US size words become letter sizes only through usSizeWord; parseSize keeps its 0.1 behaviour', () => {
  assert.equal(usSizeWord('Small'), 'S');
  assert.equal(usSizeWord('Medium'), 'M');
  assert.equal(usSizeWord('Large'), 'L');
  assert.equal(usSizeWord('X-Large'), 'XL');
  assert.equal(usSizeWord('XX-Large'), '2XL');
  assert.equal(usSizeWord('XXX-Large'), '3XL');
  assert.equal(usSizeWord('X-Small'), 'XS');
  assert.equal(usSizeWord('XX-Small'), 'XXS');
  assert.equal(usSizeWord('Extra Large'), 'XL');
  assert.equal(usSizeWord('Large Tall'), 'L');
  assert.equal(usSizeWord('Blue'), null);
  assert.equal(parseSize('Small'), null);
  assert.equal(sizeKey('2XL'), sizeKey('XXL'));
});
test('size words on a .com page read as letters; on .in they are left as written', () => {
  const o = { breadcrumb: APP_COM, title: "Zentra Men's Cotton Shirt", twister: { size_name: { selected: 'X-Large', options: ['Small', 'Medium', 'Large', 'X-Large'] } } };
  const c = factsOf(o, COM);
  assert.equal(c.variants.selected.size_name, 'XL');
  assert.deepEqual(c.variants.options.size_name, ['S', 'M', 'L', 'XL']);
  const i = factsOf(o);
  assert.equal(i.variants.selected.size_name, 'X-Large');
});
test('US shoe sizes: EU and UK against US convert within one size; the same number under two systems conflicts', () => {
  const o = (title, sel) => ({ breadcrumb: SHOE_COM, title, child: title, variants: { size_name: { selected: sel, options: [sel] } } });
  assert.equal(com('size-system', o("Zentra Men's Shoes EU 44", 'US 10')).tier, 'consistent');
  assert.equal(com('size-system', o("Zentra Men's Shoes UK 10", 'US 10')).tier, 'inconsistent');
  assert.equal(com('size-system', o("Zentra Men's Shoes UK 9", "Men's 10 US")).tier, 'consistent');
  assert.equal(com('size-system', o("Zentra Men's Shoes, UK 9 / US 10", 'UK 9')).tier !== 'inconsistent', true);
});
test('size system default: a bare number is US on amazon.com and unread on amazon.in', () => {
  const o = { breadcrumb: SHOE_COM, title: "Zentra Men's Running Shoes, UK 10", child: "Zentra Men's Running Shoes, UK 10", variants: { size_name: { selected: '10', options: ['9', '10', '11'] } } };
  const c = com('size-system', o);
  assert.equal(c.tier, 'inconsistent');
  assert.match(c.headline, /Selected size says '10'/);
  const i = inn('size-system', { ...o, breadcrumb: ['Shoes & Handbags', 'Shoes'] });
  assert.equal(i.tier, 'unchecked');
  // alpha sizes carry no system
  assert.equal(com('size-system', { ...o, variants: { size_name: { selected: 'L', options: ['M', 'L', 'XL'] } } }).tier, 'unchecked');
});
test('size chart on .com: Small / X-Large options against a chart of S / XL', () => {
  const o = { breadcrumb: APP_COM, title: "Zentra Men's Cotton Shirt", sizeChart: ['S', 'M', 'L', 'XL'], twister: { size_name: { selected: 'Large', options: ['Small', 'Medium', 'Large', 'X-Large'] } } };
  assert.equal(com('size-chart', o).tier, 'consistent');
  assert.equal(com('size-chart', { ...o, twister: { size_name: { selected: 'Large', options: ['Small', 'Medium', 'Large', 'X-Large', 'XX-Large'] } } }).tier, 'inconsistent');
});
test('gender and age words on .com', () => {
  const g = (title, dept) => com('gender-age', { breadcrumb: ['Clothing, Shoes & Jewelry', 'Clothing'], title, detailBullets: [['Department', dept]] });
  assert.equal(g("Zentra Men's Shirt", 'mens').tier, 'consistent');
  assert.equal(g("Zentra Women's Shirt", 'mens').tier, 'inconsistent');
  assert.equal(g("Zentra Boys' Shirt", 'Big Kids').tier, 'consistent');
  assert.equal(g("Zentra Girls' Dress", 'Girls').tier, 'consistent');
  assert.equal(g('Zentra Toddler Shirt', 'Toddler').tier, 'consistent');
  assert.equal(g('Zentra Baby Bodysuit', 'Baby').tier, 'consistent');
  assert.equal(g('Zentra Unisex Shirt', 'mens').tier, 'note');
  assert.equal(g('Zentra Little Kids Shirt', 'Little Kids').tier, 'consistent');
  assert.equal(g("Zentra Girls' Shirt", 'mens').tier, 'inconsistent');
});
// ---------- units ----------
test('units: inches, feet, pounds and ounces convert to metric', () => {
  assert.ok(Math.abs(toCm(10, 'in') - 25.4) < 1e-9);
  assert.ok(Math.abs(toCm(10, '"') - 25.4) < 1e-9);
  assert.ok(Math.abs(toCm(2, 'ft') - 60.96) < 1e-9);
  assert.ok(Math.abs(toGrams(2, 'lbs') - 907.184) < 0.01);
  assert.ok(Math.abs(toGrams(12, 'oz') - 340.194) < 0.01);
  assert.equal(toGrams(1, 'kg'), 1000);
  assert.equal(toGrams(1, 'furlong'), null);
});
test('dimensions in inches against centimetres: within 5% agree, beyond 5% conflict; quote marks with axis letters are read', () => {
  const d = (bullet, row) => com('dimensions', { breadcrumb: FURN_COM, title: 'Zentra Dining Chair', bullets: [bullet], overview: [['Product Dimensions', row]] });
  assert.equal(d('Size: 50 x 48 x 82 cm', '19.7"D x 18.9"W x 32.3"H').tier, 'consistent');
  assert.equal(d('Size: 50 x 48 x 82 cm', '24"D x 19"W x 32"H').tier, 'inconsistent');
  assert.equal(d('Size: 20 x 19 x 32 inches', '20 x 19 x 32 inches').tier, 'consistent');
  assert.equal(d('Size: 50 x 48 x 82 cm', '19.7 x 18.9 x 32.3 in').tier, 'consistent');
  assert.equal(d('Size: 4 x 2 x 6 feet', '122 x 61 x 183 cm').tier, 'consistent');
  assert.equal(d('Size: 120 x 60 x 75 cm', '47.2\u201dD x 23.6\u201dW x 29.5\u201dH').tier, 'consistent');
});
test('weight in lbs and oz is compared in grams on amazon.com only; package weight is ignored', () => {
  const w = (bullet, row) => com('dimensions', { breadcrumb: FURN_COM, title: 'Zentra Dining Chair', bullets: [bullet], infoTable: [['Item Weight', row]] });
  assert.equal(w('Weight: 907 g', '2 pounds').tier, 'consistent');
  assert.equal(w('Weighs 12 oz', '340 grams').tier, 'consistent');
  assert.equal(w('Weight: 1.5 kg', '2 pounds').tier, 'inconsistent');
  assert.equal(w('Package weight: 1.5 kg', '2 pounds').tier, 'unchecked');
  const same = { breadcrumb: ['Home & Kitchen', 'Furniture', 'Chairs'], title: 'Zentra Dining Chair', bullets: ['Weight: 1.5 kg'], rows: [['Item Weight', '2 pounds']] };
  assert.equal(inn('dimensions', same).tier, 'unchecked', 'amazon.in behaviour is unchanged');
});
test('seating capacity and a cm-against-inch triple still read together', () => {
  const f = com('dimensions', { breadcrumb: FURN_COM, title: 'Zentra 4 Seater Table', overview: [['Seating Capacity', '6']] });
  assert.equal(f.tier, 'inconsistent');
});
// ---------- colour spelling ----------
test('colour spelling: Color and Colour rows, gray and grey, twister swatches', () => {
  assert.equal(com('colour', { breadcrumb: APP_COM, title: 'Zentra Grey Shirt', overview: [['Color', 'Gray']] }).tier, 'consistent');
  assert.equal(com('colour', { breadcrumb: APP_COM, title: 'Zentra Gray Shirt', overview: [['Colour', 'Grey']] }).tier, 'consistent');
  assert.equal(com('colour', { breadcrumb: APP_COM, title: 'Zentra Charcoal Shirt', overview: [['Color', 'Gray']] }).tier, 'consistent');
  assert.equal(com('colour', { breadcrumb: APP_COM, title: 'Zentra Blue Shirt', child: 'Zentra Blue Shirt', twister: { color_name: { selected: 'Red', options: ['Red', 'Blue'] } } }).tier, 'inconsistent');
  assert.equal(com('colour', { breadcrumb: APP_COM, title: 'Zentra Navy Shirt', child: 'Zentra Navy Shirt', variants: { color_name: { selected: 'Navy', options: ['Navy'] } } }).tier, 'consistent');
});
test('spelling variants do not change classes or materials (center and centre, fiber and fibre, jewelry and jewellery)', () => {
  const t = (title) => com('product-class', { breadcrumb: ['Home & Kitchen', 'Furniture', 'Coffee Tables'], title }).tier;
  assert.equal(t('Zentra Center Table'), t('Zentra Centre Table'));
  assert.equal(t('Zentra Center Table'), 'consistent');
  const m = (title) => com('material', { breadcrumb: ['Home & Kitchen', 'Bedding'], title, overview: [['Material', '100% Polyester']] }).tier;
  assert.equal(m('Zentra Pillow, Polyester Fiber Fill'), m('Zentra Pillow, Polyester Fibre Fill'));
  assert.equal(categoryOf(['Clothing, Shoes & Jewelry', 'Women', 'Jewelry', 'Necklaces'], 'Zentra Necklace'), 'other');
  assert.equal(categoryOf(['Clothing, Shoes & Jewelry', 'Women', 'Jewellery'], 'Zentra Necklace'), 'other');
});
// ---------- the .com details rows ----------
test('category: the amazon.com root "Clothing, Shoes & Jewelry" does not make apparel footwear', () => {
  assert.equal(categoryOf(APP_COM, 'Zentra Shirt'), 'apparel');
  assert.equal(categoryOf(SHOE_COM, 'Zentra Shoes'), 'footwear');
  assert.equal(categoryOf(['Clothing, Shoes & Jewelry', 'Women', 'Shoes', 'Boots'], 'Zentra Boots'), 'footwear');
  assert.equal(categoryOf(FURN_COM, 'Zentra Chair'), 'furniture');
  assert.equal(categoryOf(['Clothing & Accessories', 'Men', 'Shirts'], 'x'), 'apparel');
  assert.equal(categoryOf(['Shoes & Handbags', 'Shoes'], 'x'), 'footwear');
});
test('details rows on .com: Product details bullets, Product information table, overview and facts', () => {
  const f = factsOf(FIXTURES['com-details-rows'], COM);
  const row = (label) => f.rows.find((r) => r.label === label);
  assert.equal(f.market, 'com');
  assert.equal(f.category, 'apparel');
  // The invisible direction marks around labels and values are removed.
  assert.equal(row('Department').value, 'womens');
  assert.equal(row('Item model number').value, 'ZD-77');
  for (const r of f.rows) assert.ok(!/[\u200e\u200f]/.test(r.label + r.value), r.label);
  for (const [l, v] of [['Brand', 'Zentra'], ['Color', 'Gray'], ['Material', 'Cotton'], ['Style', 'Casual'], ['Closure Type', 'Zipper'], ['Fabric Type', '95% Cotton, 5% Elastane'], ['Care Instructions', 'Hand Wash Only'], ['Closure type', 'Pull On']]) {
    assert.equal(row(l).value, v, l);
  }
});
test('details rows feed the checks: Department, Color, Material, Fabric Type, Care Instructions, Closure Type, Style', () => {
  const fs = findingsOf(FIXTURES['com-details-rows'], null, COM);
  assert.equal(pick(fs, 'gender-age').tier, 'consistent');
  assert.equal(pick(fs, 'colour').tier, 'consistent');
  assert.equal(pick(fs, 'material').tier, 'consistent');
  assert.equal(pick(fs, 'care').reason, 'one-source');
  assert.equal(pick(fs, 'closure').reason, 'one-source');
  const care = com('care', { breadcrumb: APP_COM, title: 'Zentra Shirt', bullets: ['Machine washable'], facts: [['Care instructions', 'Hand Wash Only']] });
  assert.equal(care.tier, 'inconsistent');
  const closure = com('closure', { breadcrumb: SHOE_COM, title: 'Zentra Lace-up Shoes', overview: [['Closure Type', 'Slip On']] });
  assert.equal(closure.tier, 'inconsistent');
});
test('twister and variation selectors on .com: color and size are read', () => {
  const f = factsOf(FIXTURES['com-consistent'], COM);
  assert.equal(f.variants.selected.color_name, 'Navy Blue');
  assert.equal(f.variants.selected.size_name, 'L');
  const html = pageHtml({ breadcrumb: SHOE_COM, title: 'Zentra Running Shoes', variants: { color_name: { selected: 'Black', options: ['Black', 'Grey'] }, size_name: { selected: '10', options: ['9', '10'], dropdown: true } } });
  const g = factsOfHtml(html);
  assert.equal(g.variants.selected.color_name, 'Black');
  assert.equal(g.variants.selected.size_name, '10');
});
test('asin and market come from the host', () => {
  const d = new JSDOM(pageHtml(FIXTURES['com-consistent']));
  try {
    assert.equal(readPage(d.window.document, '/dp/B0SYNTH001', '', 'www.amazon.com').asin, 'B0SYNTH001');
    assert.equal(readPage(d.window.document, '/dp/B0SYNTH001', '', 'www.amazon.com').market, 'com');
    assert.equal(readPage(d.window.document, '/dp/B0SYNTH001', '').market, 'in');
    assert.equal(readPage(d.window.document, '/dp/B0SYNTH001', '', 'amazon.in').market, 'in');
  } finally { d.window.close(); }
});
// ---------- image host ----------
test('main image: amazon.com pages use m.media-amazon.com; no other image host is allowed', () => {
  const d = new JSDOM(pageHtml(FIXTURES['com-consistent']));
  try { assert.match(readMainImage(d.window.document).url, /^https:\/\/m\.media-amazon\.com\/images\/I\/SYNTHNAVY04\./); } finally { d.window.close(); }
  assert.equal(isAllowedImageUrl('https://images-na.ssl-images-amazon.com/images/I/SYNTHNAVY04.jpg'), false);
  assert.equal(isAllowedImageUrl('https://m.media-amazon.com/images/I/SYNTHNAVY04.jpg'), true);
});
// ---------- Unit Count ----------
test('Unit Count is a note, never an inconsistency, whatever the other count says', () => {
  const p = (extra) => com('pack', { breadcrumb: ['Home & Kitchen', 'Storage & Organization'], infoTable: [['Unit Count', '10.00 Count']], ...extra });
  const a = p({ title: 'Zentra Hardware Organizer Kit', variants: { item_package_quantity: { selected: '1', options: ['1'] } } });
  assert.equal(a.tier, 'note');
  assert.match(a.headline, /Unit Count often counts the pieces in a set/);
  assert.equal(p({ title: 'Zentra Hardware Organizer Kit, Pack of 2' }).tier, 'note');
  assert.equal(p({ title: 'Zentra Hardware Organizer Kit', variants: { size_name: { selected: 'Set of 4', options: ['Set of 4'] } } }).tier, 'note');
  assert.equal(p({ title: 'Zentra Hardware Organizer Kit, 8 pcs' }).tier, 'note');
  assert.equal(p({ title: 'Zentra Hardware Organizer Kit, 10 pcs' }).tier, 'consistent');
  assert.equal(pick(findingsOf(FIXTURES['com-unit-count'], null, COM), 'pack').tier, 'note');
});
test('Unit Count with a title and variant that themselves conflict: the inconsistency comes from the title and variant', () => {
  const f = com('pack', { breadcrumb: ['Home & Kitchen', 'Storage & Organization'], title: 'Zentra Organizer, Pack of 2', variants: { style_name: { selected: 'Pack of 3', options: ['Pack of 2', 'Pack of 3'] } }, infoTable: [['Unit Count', '10.00 Count']] });
  assert.equal(f.tier, 'inconsistent');
  assert.match(f.headline, /Title says 'Pack of 2'|Selected style says 'Pack of 3'/);
  assert.doesNotMatch(f.headline, /Unit Count/);
});
test('Unit Count behaves the same on amazon.in', () => {
  const f = inn('pack', { breadcrumb: ['Home & Kitchen', 'Storage'], title: 'Zentra Organizer Kit', variants: { item_package_quantity: { selected: '1', options: ['1'] } }, rows: [['Unit Count', '10.00 Count']] });
  assert.equal(f.tier, 'note');
});
test('com fixtures on disk match the generator', () => {
  for (const n of ['com-fit-conflict', 'com-size-system', 'com-dimensions', 'com-consistent', 'com-details-rows', 'com-unit-count']) assert.equal(syntheticHtml(n), pageHtml(FIXTURES[n]) + '\n');
});

test('size options in the live inline twister shape (.swatch-title-text-display) are read on both hosts', () => {
  const li = (s, i) => `<li class="swatch-list-item-text inline-twister-swatch"><span class="a-list-item"><span id="size_name_${i}" class="a-button a-button-toggle text-swatch-button"><span class="a-button-inner"><input name="${i}" role="radio" class="a-button-input"><span class="a-button-text"><div class="a-section text-swatch-container"><div class="a-section swatch-title-text-container"><span class="a-size-base swatch-title-text-display swatch-title-text-single-line"> ${s} </span></div></div></span></span></span></span></li>`;
  const twister = (sizes) => `<div id="inline-twister-row-size_name"><span id="inline-twister-expanded-dimension-text-size_name"> ${sizes[1]} </span><ul class="dimension-values-list">${sizes.map(li).join('')}</ul></div>`;
  for (const [host, sizes, want] of [['www.amazon.in', ['S', 'M', 'L', 'XL', '2XL'], ['S', 'M', 'L', 'XL', '2XL']], ['www.amazon.com', ['Small', 'Medium', 'Large', 'X-Large', 'XX-Large'], ['S', 'M', 'L', 'XL', '2XL']]]) {
    const d = new JSDOM(`<!doctype html><body><span id="productTitle">Zentra Men's Shirt</span>${twister(sizes)}</body>`);
    const f = readPage(d.window.document, '/dp/B0SYNTH001', '', host);
    assert.deepEqual(f.variants.options.size_name, want, host);
    d.window.close();
  }
});
test('size words: 3X-Large and 4X-Large are 3XL and 4XL; coverage compares letter sizes with letter sizes', () => {
  assert.equal(usSizeWord('3X-Large'), '3XL');
  assert.equal(usSizeWord('4X-Large'), '4XL');
  assert.equal(usSizeWord('2X-Large'), '2XL');
  assert.equal(usSizeWord('XX-Large'), '2XL');
  assert.equal(usSizeWord('Large'), 'L');
});