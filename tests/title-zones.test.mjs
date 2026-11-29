// 0.3.2: title zones (Brand + Department + Style + Colour + Size + Special size type) and range mentions in bullets, description and A+ content.
// Synthetic pages only: invented brands (Aldoro, Zentra, Red Fern Outfitters, Aurelo, Tall Pines) and B0SYNTH ASINs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf, factsOf, findingsOf, pick } from './helpers.mjs';
import { titleZones, colourSegments } from '../src/title-zones.mjs';
import { evaluate, summarize } from '../src/engine.mjs';
import { messageOf } from '../src/message.mjs';

const GUIDE_ALL = 'Our fits. Straight fit, Bootcut, Relaxed fit, Loose fit, Slim fit.';
const HOSTS = ['www.amazon.in', 'www.amazon.com'];
const JEANS = { 'www.amazon.in': ['Clothing & Accessories', 'Men', 'Jeans'], 'www.amazon.com': ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Jeans'] };
// The item title (cart) carries the same text as the page title unless a test says otherwise (0.3.2: the page title is the parent title).
const colourOn = (host, o) => checkOf('colour', { breadcrumb: JEANS[host], child: o.title, ...o }, null, host);

test('zones: brand from the byline is stripped and the department starts the end zone', () => {
  const z = titleZones("Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L", ['Aldoro']);
  assert.equal(z.hasDept, true);
  assert.match(z.brandZone, /Gold Label/);
  assert.doesNotMatch(z.colour, /Gold/);
  assert.deepEqual(colourSegments(z.colour).slice(0, 2), ['Athletic Taper Jeans', 'Indigo Moonrise']);
});
test('zones: a department token past 60% of the title is not used; the brand is stripped and the late half is read', () => {
  const z = titleZones('Aurelo Black Series Cotton Shirt, Navy Blue, Medium', ['Aurelo']);
  assert.equal(z.hasDept, false);
  assert.doesNotMatch(z.colour, /Black/);
  assert.match(z.colour, /Navy Blue/);
});
test('reader: brand from "Visit the X Store", "Brand: X", the Brand row and Manufacturer', () => {
  assert.deepEqual(factsOf({ title: 'x', byline: 'Visit the Red Fern Outfitters Store' }).brands, ['Red Fern Outfitters']);
  assert.deepEqual(factsOf({ title: 'x', byline: 'Brand: Aldoro' }).brands, ['Aldoro']);
  assert.deepEqual(factsOf({ title: 'x', rows: [['Brand', 'Zentra'], ['Manufacturer', 'Zentra Apparel Ltd']] }).brands, ['Zentra', 'Zentra Apparel Ltd']);
});
for (const host of HOSTS) {
  test(`colour (${host}): a colour word in the line name is ignored; the colour zone agrees with the swatch`, () => {
    const f = colourOn(host, { byline: 'Visit the Aldoro Store', title: "Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L", variants: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: ['Indigo Moonrise (No Stretch)'] } } });
    assert.equal(f.tier, 'consistent');
    assert.ok(!f.evidence.some((e) => /gold/i.test(e.text)));
  });
  test(`colour (${host}): no byline, the department token still marks the line name`, () => {
    const f = colourOn(host, { title: "Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L", variants: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: [] } } });
    assert.equal(f.tier, 'consistent');
  });
  test(`colour (${host}): the line name alone never yields a finding of any tier`, () => {
    const f = colourOn(host, { title: "Aldoro Gold Label Men's Athletic Taper Jeans, 32W x 30L", variants: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: [] } } });
    assert.equal(f.tier, 'unchecked');
  });
  test(`colour (${host}): a brand containing Red with a Blue colour zone is consistent with a Blue swatch`, () => {
    const f = colourOn(host, { byline: 'Visit the Red Fern Outfitters Store', title: "Red Fern Outfitters Men's Slim Jeans, Blue, 32W x 32L", variants: { color_name: { selected: 'Blue', options: ['Blue'] } } });
    assert.equal(f.tier, 'consistent');
  });
  test(`colour (${host}): a real conflict after the style name is still inconsistent and keeps the message form`, () => {
    const facts = factsOf({ breadcrumb: JEANS[host], title: "Zentra Men's Slim Jeans, Black, 32W", child: "Zentra Men's Slim Jeans, Black, 32W", variants: { color_name: { selected: 'Indigo', options: ['Indigo', 'Black'] } } }, host);
    const f = pick(evaluate(facts).findings, 'colour');
    assert.equal(f.tier, 'inconsistent');
    assert.match(JSON.stringify(messageOf(f)), /Listing says 'Indigo' \(Selected colour\) \u2014 but 'Black' \(Item title \(cart\)\)\./);
  });
  // Owner ruling 5 (parent vs child): with no item title (cart) the selected colour is still compared with the details rows and bullets.
  const noChild = (o) => pick(evaluate(factsOf({ breadcrumb: JEANS[host], variants: { color_name: { selected: 'Indigo', options: ['Indigo', 'Black'] } }, ...o }, host)).findings, 'colour');
  test(`colour (${host}): no item title; the Colour row says Black and Indigo is selected -> inconsistent`, () => {
    const f = noChild({ title: "Zentra Men's Slim Jeans, 32W", rows: [[host === 'www.amazon.in' ? 'Colour' : 'Color', 'Black']] });
    assert.equal(factsOf({ title: "Zentra Men's Slim Jeans, 32W" }, host).childTitle, null);
    assert.equal(f.tier, 'inconsistent');
    assert.match(JSON.stringify(messageOf(f)), /Listing says 'Indigo' \(Selected colour\) \u2014 but 'Black'/);
  });
  test(`colour (${host}): no item title; a bullet says Colour: Black and Indigo is selected -> inconsistent`, () => {
    assert.equal(noChild({ title: "Zentra Men's Slim Jeans, 32W", bullets: ['Colour: Black'] }).tier, 'inconsistent');
  });
  test(`colour (${host}): no item title; only the parent page title says Black and Indigo is selected -> silent`, () => {
    const f = noChild({ title: "Zentra Men's Slim Jeans, Black, 32W" });
    assert.equal(f.tier, 'unchecked');
  });
  test(`colour (${host}): the item title (cart) says Black and Indigo is selected -> inconsistent`, () => {
    const f = noChild({ title: "Zentra Men's Slim Jeans, 32W", child: "Zentra Men's Slim Jeans, Black, 32W" });
    assert.equal(f.tier, 'inconsistent');
    assert.match(JSON.stringify(messageOf(f)), /'Black' \(Item title \(cart\)\)/);
  });
  test(`colour (${host}): no department: the brand is stripped and only the late half is read`, () => {
    const f = colourOn(host, { byline: 'Brand: Aurelo', title: 'Aurelo Black Series Cotton Shirt, Navy Blue, Medium', variants: { color_name: { selected: 'Navy', options: ['Navy'] } } });
    assert.equal(f.tier, 'consistent');
    const g = colourOn(host, { title: 'Zentra Cotton Oxford Shirt Red', variants: { color_name: { selected: 'Blue', options: ['Blue'] } } });
    assert.equal(g.tier, 'inconsistent');
  });
  test(`colour (${host}): fashion names map by their colour word`, () => {
    for (const [title, sel] of [["Zentra Men's Straight Jeans, Dark Wash, 34W x 32L", 'Blue'], ["Zentra Men's Straight Jeans, Rinse, 34W", 'Indigo'], ["Zentra Men's Chino Pants, Charcoal, 32W", 'Grey'], ["Zentra Men's Chino Pants, Khaki, 32W", 'Beige']]) {
      assert.equal(colourOn(host, { title, variants: { color_name: { selected: sel, options: [sel] } } }).tier, 'consistent', title);
    }
  });
  test(`size system (${host}): a size token inside the brand is not read; the end-zone size is`, () => {
    const o = { breadcrumb: ['Shoes & Handbags', 'Shoes', "Men's Shoes"], byline: 'Visit the US 8 Atelier Store', title: "US 8 Atelier Men's Running Shoes UK 8", child: "US 8 Atelier Men's Running Shoes UK 8", variants: { size_name: { selected: 'UK 8', options: ['UK 7', 'UK 8'] } } };
    assert.equal(checkOf('size-system', o, null, host).tier, 'consistent');
    const p = { ...o, title: "US 8 Atelier Men's Running Shoes US 8", child: "US 8 Atelier Men's Running Shoes US 8" };
    assert.equal(checkOf('size-system', p, null, host).tier, 'inconsistent');
  });
  test(`size type (${host}): Petite in the brand is not a special size type; Petite in the end zone is`, () => {
    const crumb = host === 'www.amazon.in' ? ['Clothing & Accessories', 'Women', 'Dresses'] : ['Clothing, Shoes & Jewelry', 'Women', 'Clothing', 'Dresses'];
    assert.equal(checkOf('size-type', { breadcrumb: crumb, byline: 'Visit the Petite Rose Atelier Store', title: "Petite Rose Atelier Women's Cotton Dress", rows: [['Special size type', 'Regular']] }, null, host).tier, 'unchecked');
    assert.equal(checkOf('size-type', { breadcrumb: crumb, byline: 'Visit the Petite Rose Atelier Store', title: "Petite Rose Atelier Women's Cotton Dress, Petite", rows: [['Special size type', 'Regular']] }, null, host).tier, 'inconsistent');
  });
  // ---------- range mentions (owner rule, every attribute) ----------
  const GUIDE = 'Find your fit. Straight fit: sits at the waist. Bootcut: flares at the hem. Relaxed fit: room through the seat. Loose fit: roomy all over. Slim fit: close to the leg.';
  test(`range (${host}): an A+ fit guide naming five fits gives no fit finding`, () => {
    const f = checkOf('fit-class', { breadcrumb: JEANS[host], title: "Zentra Men's Jeans, Blue, 32W", rows: [['Fit type', 'Straight']], aplus: GUIDE }, null, host);
    assert.equal(f.tier, 'unchecked');
  });
  test(`range (${host}): the same fit list without a guide heading is still a range mention`, () => {
    const f = checkOf('fit-class', { breadcrumb: JEANS[host], title: "Zentra Men's Jeans, Blue, 32W", rows: [['Fit type', 'Straight']], aplus: GUIDE.replace('Find your fit. ', '') }, null, host);
    assert.equal(f.tier, 'unchecked');
  });
  test(`range (${host}): one A+ sentence about this product can still be an inconsistency`, () => {
    const f = checkOf('fit-class', { breadcrumb: JEANS[host], title: "Zentra Men's Jeans, Blue, 32W", rows: [['Fit type', 'Straight']], aplus: 'This jean has a slim fit.' }, null, host);
    assert.equal(f.tier, 'inconsistent');
    assert.equal(f.risk, 'high');
  });
  test(`range (${host}): one A+ value not phrased about this product is a Low note with the variant caution`, () => {
    const f = checkOf('fit-class', { breadcrumb: JEANS[host], title: "Zentra Men's Jeans, Blue, 32W", rows: [['Fit type', 'Straight']], aplus: 'Slim fit, made for movement.' }, null, host);
    assert.equal(f.tier, 'note');
    assert.equal(f.risk, 'low');
    assert.ok(f.cautions.includes('variant-description'));
  });
  test(`range (${host}): a description listing three colours gives no colour finding`, () => {
    const f = colourOn(host, { title: "Zentra Men's Slim Jeans, 32W", variants: { color_name: { selected: 'Black', options: ['Black'] } }, description: 'Available shades: red, green and white. Colour: red, green, white.' });
    assert.equal(f.tier, 'unchecked');
  });
  test(`range (${host}): a bullet listing several colours is ignored; a bullet naming one colour still counts`, () => {
    const base = { title: "Zentra Men's Slim Jeans, 32W", variants: { color_name: { selected: 'Black', options: ['Black'] } } };
    assert.equal(colourOn(host, { ...base, bullets: ['Colour: red, green or white'] }).tier, 'unchecked');
    assert.equal(colourOn(host, { ...base, bullets: ['Colour: Red'] }).tier, 'inconsistent');
  });
}
// ---------- collective mentions (owner rule): values joined as alternatives in one phrase, including the title ----------
const TEES = { 'www.amazon.in': ['Clothing & Accessories', 'Men', 'T-Shirts'], 'www.amazon.com': ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'T-Shirts'] };
for (const host of HOSTS) {
  const tee = (title, extra) => ({ breadcrumb: TEES[host], title, ...extra });
  test(`collective (${host}): 'Short or Long Sleeve' in the title with a Short Sleeve row or selection is consistent`, () => {
    assert.equal(checkOf('sleeve', tee("Zentra Men's Crew Neck T-Shirt, Short or Long Sleeve", { rows: [['Sleeve type', 'Short Sleeve']] }), null, host).tier, 'consistent');
    assert.equal(checkOf('sleeve', tee("Zentra Men's Crew Neck T-Shirt, Short & Long Sleeves", { rows: [['Sleeve type', 'Long Sleeve']] }), null, host).tier, 'consistent');
  });
  test(`collective (${host}): a value outside the collective set is a Low note; a single value is still caught`, () => {
    const n = checkOf('sleeve', tee("Zentra Men's Crew Neck T-Shirt, Short or Long Sleeve", { rows: [['Sleeve type', 'Sleeveless']] }), null, host);
    assert.equal(n.tier, 'note');
    assert.equal(n.risk, 'low');
    assert.equal(checkOf('sleeve', tee("Zentra Men's Crew Neck T-Shirt, Long Sleeve", { rows: [['Sleeve type', 'Short Sleeve']] }), null, host).tier, 'inconsistent');
  });
  test(`collective (${host}): 'Black/Navy' in the title with a Navy swatch is consistent; Red is a Low note`, () => {
    assert.equal(checkOf('colour', tee("Zentra Men's Crew Neck T-Shirt, Black/Navy, Medium", { child: "Zentra Men's Crew Neck T-Shirt, Black/Navy, Medium", variants: { color_name: { selected: 'Navy', options: ['Navy'] } } }), null, host).tier, 'consistent');
    const r = checkOf('colour', tee("Zentra Men's Crew Neck T-Shirt, Black/Navy, Medium", { child: "Zentra Men's Crew Neck T-Shirt, Black/Navy, Medium", variants: { color_name: { selected: 'Red', options: ['Red'] } } }), null, host);
    assert.equal(r.tier, 'note');
    assert.equal(r.risk, 'low');
  });
  test(`collective (${host}): 'Slim or Regular Fit' supports either fit`, () => {
    assert.equal(checkOf('fit-class', tee("Zentra Men's Cotton T-Shirt, Slim or Regular Fit", { rows: [['Fit type', 'Regular']] }), null, host).tier, 'consistent');
  });
}
// ---------- selected size against the title (owner rule 5) ----------
const SHOES = { 'www.amazon.in': ['Shoes & Handbags', 'Shoes', "Men's Shoes"], 'www.amazon.com': ['Clothing, Shoes & Jewelry', 'Men', 'Shoes', 'Athletic'] };
const childJson = (title) => `<script>var twisterData = {"dimensionValuesDisplayData":{"B0SYNTH001":["US 10"]},"childTitles":{"B0SYNTH001":{"asin":"B0SYNTH001","title":"${title}"}}};</script>`;
for (const host of HOSTS) {
  const shoe = (title, selected, extra = {}) => ({ breadcrumb: SHOES[host], title, child: title, variants: { size_name: { selected, options: ['US 9', 'US 10', 'US 11'] } }, ...extra });
  const st = (o) => checkOf('size-title', o, null, host);
  test(`size title (${host}): the same size is consistent; a different size in the same system is a High inconsistency`, () => {
    assert.equal(st(shoe("Zentra Men's Running Shoes, Black, US 10", 'US 10')).tier, 'consistent');
    const f = st(shoe("Zentra Men's Running Shoes, Black, US 9", 'US 10'));
    assert.equal(f.tier, 'inconsistent');
    assert.equal(f.risk, 'high');
    assert.match(JSON.stringify(messageOf(f)), /Listing says 'US 10' \(Size selector\) \u2014 but 'US 9' \(Item title \(cart\)\)\./);
  });
  test(`size title (${host}): another system is an inconsistency, with no conversion`, () => {
    const f = st(shoe("Zentra Men's Running Shoes, Black, UK 9", 'US 10'));
    assert.equal(f.tier, 'inconsistent');
    assert.match(JSON.stringify(messageOf(f)), /'UK 9' \(Item title \(cart\)\)/);
  });
  test(`size title (${host}): a parent title naming a range gives no finding; no size in the title gives no finding`, () => {
    for (const t of ["Zentra Men's Running Shoes, Sizes 6-12", "Zentra Men's Running Shoes, US 8 or 9", "Zentra Men's T-Shirt, S-XXL"]) assert.equal(st(shoe(t, 'US 10')).tier, 'unchecked', t);
    assert.equal(st(shoe("Zentra Men's Running Shoes, Black", 'US 10')).tier, 'unchecked');
  });
  test(`size title (${host}): the item title of the child ASIN from embedded variation data is compared as 'Item title (cart)'`, () => {
    const f = st(shoe("Zentra Men's Running Shoes, Black", 'US 10', { child: null, extra: childJson("Zentra Men's Running Shoes, Black, US 11") }));
    assert.equal(f.tier, 'inconsistent');
    assert.match(JSON.stringify(messageOf(f)), /'US 11' \(Item title \(cart\)\)/);
    assert.equal(st(shoe("Zentra Men's Running Shoes, Black", 'US 10', { child: null, extra: childJson("Zentra Men's Running Shoes, Black, US 10") })).tier, 'consistent');
  });
  test(`size title (${host}): letter sizes match by spelling only (X-Large = XL); a letter word inside the style is not a size`, () => {
    const tee = (title, selected) => ({ breadcrumb: TEES[host], title, child: title, variants: { size_name: { selected, options: ['M', 'L', 'XL'] } } });
    assert.equal(st(tee("Zentra Men's Cotton T-Shirt, Navy, X-Large", 'XL')).tier, 'consistent');
    assert.equal(st(tee("Zentra Men's Cotton T-Shirt, Navy, Medium", 'XL')).tier, 'inconsistent');
    assert.equal(st(tee("Zentra Men's Large Logo Cotton T-Shirt, Navy", 'M')).tier, 'unchecked');
  });
}
test('range: the page summary stays clean for a jeans page with a fit guide and a line name colour', () => {
  const findings = findingsOf({ breadcrumb: JEANS['www.amazon.com'], byline: 'Visit the Aldoro Store', title: "Aldoro Gold Label Men's Straight Jeans, Indigo Moonrise, 32W x 30L", rows: [['Fit type', 'Straight']], aplus: GUIDE_ALL, variants: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: [] } } }, null, 'www.amazon.com');
  const s = summarize(findings);
  assert.deepEqual(s.shown.map((f) => f.attr), []);
});
