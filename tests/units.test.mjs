// 0.3.2: whole-unit parsing, the parent/child title rule, brand-level A+ modules and waist x inseam sizes. Synthetic pages only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf, factsOf, pick, dom } from './helpers.mjs';
import { readChildTitle } from '../src/reader.mjs';
import { unitsIn, fragmentOf } from '../src/units.mjs';
import { hits } from '../src/clauses.mjs';
import { colourMentions } from '../src/colour-families.mjs';
import { spreadHead } from '../src/finding.mjs';
import { compositeOf } from '../src/size-common.mjs';
import { messageOf } from '../src/message.mjs';
import { chartOf, tableHtml, blockHtml } from './helpers/chart.mjs';
import { evaluate } from '../src/engine.mjs';

const kinds = (t) => unitsIn(t).map((u) => u.kind + ':' + u.text);
test('units: compound units are atomic', () => {
  assert.ok(kinds("Aldoro Jeans 29W x 30L").includes('wxl:29W x 30L'));
  assert.ok(kinds('size 29Wx30L').includes('wxl:29Wx30L'));
  assert.ok(kinds('Running Shoes US 10').includes('size-system:US 10'));
  assert.ok(kinds('Sizes 6-12').includes('range:6-12'));
  assert.ok(kinds('Shirt S-XXL').includes('range:S-XXL'));
  assert.ok(kinds('100% cotton, 25g, 32 inch, 10.00 Count').includes('number-unit:100%'));
  assert.ok(kinds('Non-stretch denim, sugar-free').includes('compound:Non-stretch'));
  assert.ok(kinds("women's workwear").includes("possessive:women's"));
  assert.ok(kinds('Model AB-29X').includes('sku:AB-29X'));
  assert.ok(kinds('Aldoro Gold Label Jeans').includes('brand:Gold Label'));
});
test('units: a bare number or word inside a unit is a fragment', () => {
  const t = 'Jeans 29W x 30L';
  assert.ok(fragmentOf(t, t.indexOf('29'), t.indexOf('29') + 2));
  const g = 'Aldoro Gold Label';
  assert.equal(fragmentOf(g, g.indexOf('Gold'), g.indexOf('Gold') + 4).kind, 'brand');
  assert.equal(fragmentOf(g, g.indexOf('Gold Label'), g.length), null, 'the whole unit is not a fragment of itself');
  assert.deepEqual(hits('Non-stretch denim', /stretch/i), [], "'stretch' in 'non-stretch' is not a claim");
  assert.deepEqual(hits('Fits 29W x 30L', /(?<![\d])29(?![\d])/), []);
});
test('units: word boundaries (Navy Blue against Navyblue, men against women, tan against Tank)', () => {
  assert.deepEqual(colourMentions('Navy Blue', true).map((m) => m.family), ['blue']);
  assert.deepEqual(colourMentions('Navyblue Tank', false), []);
  assert.deepEqual(colourMentions('Aldoro Gold Label', false), [], 'Gold in a line name is not a colour');
  assert.equal(hits("Women's jeans", /(?<![a-z'])men(?:'s)?(?![a-z])/i).length, 0);
  assert.equal(spreadHead('Short or Long Sleeve'), 'Short Sleeve or Long Sleeve');
  assert.deepEqual(compositeOf('29W x 30L'), { waist: 29, inseam: 30, key: '29x30' });
});
test('units: the displayed phrase is the whole unit', () => {
  const h = hits("Shop Women's Workwear now", /(?<![a-z'])women's\s+[a-z]/i);
  assert.equal(h[0].raw, "Women's Workwear");
});

// ---------- parent title against child title (owner rule) ----------
const JEANS = ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Jeans'];
const SHOES = ['Clothing, Shoes & Jewelry', 'Men', 'Shoes', 'Athletic'];
for (const host of ['www.amazon.in', 'www.amazon.com']) {
  const col = (o) => checkOf('colour', { breadcrumb: JEANS, ...o }, null, host);
  const blue = { variants: { color_name: { selected: 'Blue', options: ['Blue', 'Black'] } } };
  test(`parent/child (${host}): child title Blue, selected Blue, parent title Black is consistent`, () => {
    assert.equal(col({ title: "Zentra Men's Slim Jeans, Black, 32W", child: "Zentra Men's Slim Jeans, Blue, 32W", ...blue }).tier, 'consistent');
  });
  test(`parent/child (${host}): child title Black against selected Blue is a Medium inconsistency from the item title (cart)`, () => {
    const f = col({ title: "Zentra Men's Slim Jeans, 32W", child: "Zentra Men's Slim Jeans, Black, 32W", ...blue });
    assert.equal(f.tier, 'inconsistent');
    assert.equal(f.risk, 'medium');
    assert.match(JSON.stringify(messageOf(f)), /\(Item title \(cart\)\)/);
  });
  test(`parent/child (${host}): no child title, parent Black against selected Blue gives no finding; a Colour row still counts`, () => {
    assert.equal(col({ title: "Zentra Men's Slim Jeans, Black, 32W", ...blue }).tier, 'unchecked');
    assert.equal(col({ title: "Zentra Men's Slim Jeans, Black, 32W", rows: [['Colour', 'Black']], ...blue }).tier, 'inconsistent');
    assert.equal(col({ title: "Zentra Men's Slim Jeans, 32W", bullets: ['Colour: Black'], ...blue }).tier, 'inconsistent');
  });
  const sz = (o) => checkOf('size-title', { breadcrumb: SHOES, variants: { size_name: { selected: 'US 10', options: ['US 9', 'US 10'] } }, ...o }, null, host);
  test(`parent/child (${host}): sizes follow the same rule`, () => {
    assert.equal(sz({ title: "Zentra Men's Running Shoes, US 9", child: "Zentra Men's Running Shoes, US 10" }).tier, 'consistent');
    assert.equal(sz({ title: "Zentra Men's Running Shoes", child: "Zentra Men's Running Shoes, US 9" }).tier, 'inconsistent');
    assert.equal(sz({ title: "Zentra Men's Running Shoes, US 9" }).tier, 'unchecked');
    assert.equal(sz({ title: "Zentra Men's Running Shoes", rows: [['Size', 'US 9']] }).tier, 'inconsistent');
  });
  test(`parent/child (${host}): material in the parent title is still compared`, () => {
    const f = checkOf('material', { breadcrumb: JEANS, title: "Zentra Men's 100% Polyester Slim Jeans", rows: [['Material', '100% Cotton']], ...blue }, null, host);
    assert.equal(f.tier, 'inconsistent');
  });
  // ---------- brand-level A+ modules ----------
  test(`brand story (${host}): a brand module naming Women's Workwear on a men's product gives no gender finding`, () => {
    const aplus = '<div id="aplus"><div class="aplus-module"><h3>From the Brand</h3><p>Shop Women\'s Workwear and more.</p></div><div class="aplus-module"><p>Sanded duck fabric built for work.</p></div></div>';
    const f = checkOf('gender-age', { breadcrumb: JEANS, title: "Zentra Men's Relaxed Fit Carpenter Jean", rows: [['Department', 'mens']], extra: aplus }, null, host);
    assert.notEqual(f.tier, 'inconsistent');
    assert.notEqual(f.tier, 'note');
    const story = '<div id="aplus"><div id="aplusBrandStory_feature_div"><p>Women\'s Workwear collection</p></div></div>';
    assert.ok(!['inconsistent', 'note'].includes(checkOf('gender-age', { breadcrumb: JEANS, title: "Zentra Men's Carpenter Jean", rows: [['Department', 'mens']], extra: story }, null, host).tier));
  });
  test(`brand story (${host}): A+ gender counts only as a single statement about this product`, () => {
    const f = checkOf('gender-age', { breadcrumb: JEANS, title: "Zentra Men's Carpenter Jean", rows: [['Department', 'mens']], aplus: "Designed as women's workwear for long shifts." }, null, host);
    assert.ok(!['inconsistent', 'note'].includes(f.tier));
    const g = checkOf('gender-age', { breadcrumb: JEANS, title: "Zentra Men's Carpenter Jean", rows: [['Department', 'mens']], aplus: 'This jean is made for women.' }, null, host);
    assert.equal(g.tier, 'inconsistent');
  });
  // ---------- waist x inseam sizes against the chart ----------
  const wxl = ['29W x 30L', '30W x 30L', '32W x 32L'];
  const run = (chart, offered = wxl, extra = {}) => {
    const facts = factsOf({ breadcrumb: JEANS, title: "Zentra Men's Slim Jeans", variants: { size_name: { selected: offered[0], options: offered } }, ...extra }, host);
    facts.chartRead = chart;
    return pick(evaluate(facts).findings, 'chart-coverage');
  };
  test(`W x L (${host}): a W x L chart, a waist and inseam chart and a waist-only chart cover the offered sizes`, () => {
    assert.equal(run(chartOf(tableHtml(['Size', 'Waist (in)'], [['29W x 30L', '29'], ['30W x 30L', '30'], ['32W x 32L', '32']]))).tier, 'consistent');
    assert.equal(run(chartOf(blockHtml('Jeans', tableHtml(['Waist', 'Waist (in)', 'Inseam (in)'], [['29', '29', '30'], ['30', '30', '32'], ['32', '32', '34']])))).tier, 'consistent');
    assert.equal(run(chartOf(tableHtml(['Size', 'Waist (in)'], [['29', '29'], ['30', '30'], ['32', '32']]))).tier, 'consistent');
  });
  test(`W x L (${host}): a hidden '29' in the variation data is not an offered size; a real missing waist quotes the whole label`, () => {
    const hidden = '<script>var twisterData = {"dimensionValuesDisplayData":{"B0SYNTH009":["29"]}};</script>';
    assert.equal(run(chartOf(tableHtml(['Size', 'Waist (in)'], [['29', '29'], ['30', '30'], ['32', '32']])), wxl, { extra: hidden }).tier, 'consistent');
    const f = run(chartOf(tableHtml(['Size', 'Waist (in)'], [['30', '30'], ['32', '32'], ['34', '34']])));
    assert.equal(f.tier, 'note');
    assert.equal(f.risk, 'medium');
    assert.match(JSON.stringify(messageOf(f)), /Size options offer '29W x 30L' \u2014 but the size chart has no waist 29\./);
  });
  test(`W x L (${host}): a two-axis grid (waist rows, inseam columns) and 'W38 L34' labels are matched by axis or spelling`, () => {
    const offered = ['38W x 34L', '38W x 36L', '40W x 34L'];
    const grid = chartOf(tableHtml(['Waist \\ Inseam', '30', '32', '34', '36'], [['36', '', '', 'x', 'x'], ['38', '', '', 'x', 'x'], ['40', '', '', 'x', 'x']]));
    assert.equal(run(grid, offered).tier, 'consistent');
    const wl = chartOf(tableHtml(['Size', 'Waist (in)'], [['W38 L34', '38'], ['W38 L36', '38'], ['W40 L34', '40']]));
    assert.equal(run(wl, offered).tier, 'consistent');
    const slash = chartOf(tableHtml(['Size', 'Waist (in)'], [['38/34', '38'], ['38/36', '38'], ['40/34', '40']]));
    assert.equal(run(slash, offered).tier, 'consistent');
  });
  test(`W x L (${host}): W x L chart labels that all carry one inseam are waist rows; the length is not flagged`, () => {
    const oneInseam = chartOf(tableHtml(['Brand Size', 'Hip (in)', 'Inseam (in)'], [['34W X 30L', '40', '30'], ['36W X 30L', '42', '30'], ['38W X 30L', '44', '30']]));
    assert.equal(run(oneInseam, ['34W x 36L', '36W x 36L', '38W x 34L']).tier, 'consistent');
    assert.equal(run(oneInseam, ['34W x 36L', '40W x 34L']).tier, 'note', 'a waist the chart does not list is still a note');
  });
  test(`W x L (${host}): with W x L chart labels, a listed waist under another length is not flagged; a missing waist is`, () => {
    const labels = chartOf(tableHtml(['Brand Size', 'Hip (in)'], [['34W x 30L', '40'], ['34W x 32L', '40'], ['36W x 30L', '42'], ['36W x 32L', '42'], ['38W x 30L', '44']]));
    assert.equal(run(labels, ['34W x 36L', '36W x 36L', '38W x 34L']).tier, 'consistent');
    const f = run(labels, ['34W x 30L', '40W x 34L', '42W x 34L', '44W x 30L', '46W x 30L']);
    assert.equal(f.tier, 'note');
    assert.match(JSON.stringify(messageOf(f)), /Size options offer '40W x 34L', '42W x 34L', '44W x 30L' \(\+1 more\) \u2014 but the size chart has no waist 40, 42, 44, 46\./);
  });
  test(`fit guide (${host}): bare fit names in the A+ content (Straight, Slim, Loose Fit) are a range mention`, () => {
    const f = checkOf('fit-class', { breadcrumb: JEANS, title: "Zentra Men's Jeans", rows: [['Fit type', 'Straight']], aplus: 'Straight. Slim. Athletic. Bootcut. Loose Fit. Every fit, one standard of quality.' }, null, host);
    assert.equal(f.tier, 'unchecked');
  });
  test(`item title (${host}): the per-variant document title is read as the item title (cart)`, () => {
    assert.equal(factsOf({ title: "Zentra Men's Straight Fit Jeans" }, host).childTitle, null, 'the synthetic document title names another product');
    const d = dom("<!doctype html><html><head><title>Zentra Men's Straight Fit Jeans, Blue, 32W x 30L at Amazon Men\u2019s Clothing store</title></head><body><span id=\"productTitle\">Zentra Men's Straight Fit Jeans</span></body></html>");
    assert.equal(readChildTitle(d.window.document, 'B0SYNTH001', [], "Zentra Men's Straight Fit Jeans"), "Zentra Men's Straight Fit Jeans, Blue, 32W x 30L");
    const e = dom("<!doctype html><html><head><title>Amazon.com: Zentra Men's Straight Fit Jeans, Black, 34W x 32L: Clothing, Shoes &amp; Jewelry</title></head><body></body></html>");
    assert.equal(readChildTitle(e.window.document, 'B0SYNTH001', [], "Zentra Men's Straight Fit Jeans"), "Zentra Men's Straight Fit Jeans, Black, 34W x 32L");
  });
  test(`W x L (${host}): an unknown chart layout gives no finding; several missing sizes show three and "+N more"`, () => {
    const odd = chartOf(tableHtml(['Size', 'Waist (in)'], [['Small', '30'], ['38W x 34L', '38'], ['Large', '40']]));
    const f = run(odd, ['38W x 34L', '38W x 36L', '40W x 34L']);
    assert.equal(f.tier, 'unchecked');
    assert.equal(f.reason, 'chart-layout');
    const many = run(chartOf(tableHtml(['Size', 'Waist (in)'], [['28', '28'], ['30', '30'], ['32', '32']])), ['34W x 30L', '36W x 30L', '38W x 30L', '40W x 30L', '30W x 30L']);
    assert.equal(many.tier, 'note');
    assert.match(JSON.stringify(messageOf(many)), /Size options offer '34W x 30L', '36W x 30L', '38W x 30L' \(\+1 more\) \u2014 but the size chart has no waist 34, 36, 38, 40\./);
    assert.match(many.details.join(' '), /40W x 30L/);
  });
}
