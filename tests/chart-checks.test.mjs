// The size-chart checks (i)-(iv) and the customer fit feedback check (0.3.0), on both hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dom, factsOf, pick } from './helpers.mjs';
import { tableHtml, blockHtml, chartOf } from './helpers/chart.mjs';
import { readFitFeedback } from '../src/fit-feedback.mjs';
import { evaluate, summarize } from '../src/engine.mjs';

const APP = { in: ['Clothing & Accessories', 'Shirts'], com: ['Clothing, Shoes & Jewelry', 'Clothing', 'Shirts'] };
const SHOE = { in: ['Shoes & Handbags', 'Shoes'], com: ['Clothing, Shoes & Jewelry', 'Shoes'] };
const HOST = { in: 'www.amazon.in', com: 'www.amazon.com' };
const sel = (selected, options) => ({ size_name: { selected, options } });
function run(h, o, { chart, fit } = {}) {
  const f = factsOf({ breadcrumb: APP[h], ...o }, HOST[h]);
  f.chartRead = chart === undefined ? { status: 'none' } : chart;
  f.fitFeedback = fit === undefined ? null : fit;
  return evaluate(f).findings;
}
const ALPHA = chartOf(blockHtml('US MEN SHIRT', tableHtml(['Brand Size', 'Chest (in)'], [['Small', '36'], ['Medium', '40'], ['Large', '44'], ['X-Large', '48']])));
for (const h of ['in', 'com']) {
  const O = (selected, options, extra = {}) => ({ title: "Zentra Men's Cotton Shirt", variants: sel(selected, options), ...extra });
  test(`(i) coverage on ${h}: an offered size missing from the chart is a Medium note`, () => {
    const f = pick(run(h, O('M', ['S', 'M', 'L', 'XL', 'XXL']), { chart: ALPHA }), 'chart-coverage');
    assert.equal(f.tier, 'note');
    assert.equal(f.risk, 'medium');
    assert.match(f.headline, /Size options offer 2XL, which the size chart does not list/);
  });
  test(`(i) coverage on ${h}: chart sizes not offered give no finding (forward matching, 0.3.2); XXL equals 2XL; no second verdict from the 0.2.0 check`, () => {
    const wide = chartOf(tableHtml(['Size', 'Chest (in)'], [['XS', '34'], ['S', '36'], ['M', '40'], ['L', '44'], ['XL', '48'], ['XXL', '52'], ['3XL', '56']]));
    // Chart XS-3XL, dropdown S-XL: every offered size is in the chart, so no finding.
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L', 'XL']), { chart: wide }), 'chart-coverage').tier, 'consistent');
    assert.equal(pick(run(h, O('M', ['XS', 'S', 'M', 'L', 'XL']), { chart: wide }), 'chart-coverage').tier, 'consistent', 'one extra offered size is fine');
    // Dropdown includes 4XL, which the chart does not list: a Medium note.
    const miss = pick(run(h, O('M', ['S', 'M', 'L', 'XL', '4XL']), { chart: wide }), 'chart-coverage');
    assert.equal(miss.tier, 'note');
    assert.equal(miss.risk, 'medium');
    assert.match(miss.headline, /Size options offer 4XL, which the size chart does not list/);
    const all = run(h, O('M', ['S', 'M', 'L', 'XL', 'XXL'], { sizeChart: ['S', 'M', 'L'] }), { chart: wide });
    assert.equal(pick(all, 'chart-coverage').tier, 'consistent');
    assert.equal(pick(all, 'size-chart'), undefined, 'the 0.2.0 size chart check stands down when the chart was read');
  });
  test(`(i) coverage on ${h}: not checkable cases and the image note`, () => {
    const num = chartOf(tableHtml(['Size', 'Waist (cm)'], [['28', '71'], ['30', '76'], ['32', '81']]));
    // Letter sizes are not converted to numbers (0.3.2): a numbers-only chart does not cover M, so this is a Medium note.
    const alphaVsNum = pick(run(h, O('M', ['S', 'M', 'L']), { chart: num }), 'chart-coverage');
    assert.equal(alphaVsNum.tier, 'note');
    assert.equal(alphaVsNum.risk, 'medium');
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L']), { chart: { status: 'image' } }), 'chart-coverage').reason, 'chart-image');
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L']), { chart: { status: 'off' } }), 'chart-coverage').reason, 'chart-off');
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L']), { chart: { status: 'none' } }), 'chart-coverage').reason, 'no-chart');
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L']), { chart: { status: 'unread' } }), 'chart-coverage').reason, 'chart-unread');
    assert.equal(pick(run(h, O('M', ['S', 'M', 'L']), { chart: null }), 'chart-coverage'), undefined, 'nothing is shown while the chart is still being read');
    assert.equal(pick(run(h, O('M', ['S']), { chart: ALPHA }), 'chart-coverage').reason, 'no-data');
  });
}
test('(i) coverage: a UK size found in the chart\'s UK column is covered; sizes are not converted between systems (0.3.2)', () => {
  const chart = chartOf(blockHtml('EU Shoe', tableHtml(['Brand Size', 'UK Size', 'EU Size'], [['41', '8', '41'], ['42', '9', '42'], ['44', '10', '44'], ['45', '11', '45']])));
  const o = { title: "Zentra Men's Running Shoes", variants: sel('UK 8', ['UK 8', 'UK 9', 'UK 10', 'UK 11']) };
  assert.equal(pick(run('in', { ...o, breadcrumb: SHOE.in }, { chart }), 'chart-coverage').tier, 'consistent');
  const missing = pick(run('in', { ...o, breadcrumb: SHOE.in, variants: sel('UK 8', ['UK 8', 'UK 9', 'UK 10', 'UK 12']) }, { chart }), 'chart-coverage');
  assert.equal(missing.tier, 'note');
  assert.match(missing.headline, /offer 12/);
  // Dropdown UK 6-12 and a chart with UK and EU columns: every offered size is in the UK column, so no finding.
  const wide = chartOf(blockHtml('Shoe size chart', tableHtml(['Brand Size', 'UK Size', 'EU Size'], ['6', '7', '8', '9', '10', '11', '12'].map((n) => [n, n, String(Number(n) + 33)]))));
  const ukAll = { ...o, breadcrumb: SHOE.in, title: "Zentra Men's Running Shoes UK 8", variants: sel('UK 8', ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11', 'UK 12']) };
  const all = run('in', ukAll, { chart: wide });
  assert.equal(pick(all, 'chart-coverage').tier, 'consistent');
  assert.equal(pick(all, 'chart-system').tier, 'consistent');
  // Dropdown UK 8 and an EU-only chart: no conversion, a High finding from the size chart system check; coverage does not report it twice.
  const euOnly = chartOf(blockHtml('EU Shoe', tableHtml(['Brand Size', 'Foot Length (cm)'], [['41', '26'], ['42', '27'], ['43', '28']])));
  const eu = run('in', { ...ukAll, variants: sel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }, { chart: euOnly });
  const sys = pick(eu, 'chart-system');
  assert.equal(sys.tier, 'inconsistent');
  assert.equal(sys.risk, 'high');
  assert.match(sys.headline, /says 'UK 8', but the size chart lists only EU sizes/);
  assert.equal(pick(eu, 'chart-coverage').tier, 'unchecked');
});
test('(ii) system: a US chart against an EU size system is a High apparent inconsistency', () => {
  const us = chartOf(blockHtml('US Shoe', tableHtml(['Brand Size', 'Foot Length (cm)'], [['8', '26'], ['9', '27'], ['10', '28']])));
  const o = { title: "Zentra Men's Running Shoes EU 42", breadcrumb: SHOE.in, variants: sel('EU 42', ['EU 41', 'EU 42', 'EU 43']) };
  const f = pick(run('in', o, { chart: us }), 'chart-system');
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'high');
  assert.match(f.headline, /says 'EU 42', but the size chart lists only US sizes/);
  const s = summarize(run('in', o, { chart: us }));
  assert.equal(s.case, 'A');
  assert.match(s.badge, /high-risk/);
});
test('(ii) system: the same system, a chart with both systems, a stated conversion and Amazon.com bare numbers', () => {
  const eu = chartOf(blockHtml('EU Shoe', tableHtml(['Brand Size', 'Foot Length (cm)'], [['41', '26'], ['42', '27'], ['43', '28']])));
  const both = chartOf(blockHtml('US Shoe', tableHtml(['Brand Size', 'US Size', 'EU Size'], [['8', '8', '41'], ['9', '9', '42'], ['10', '10', '43']])));
  const uk = { title: "Zentra Men's Running Shoes UK 8", breadcrumb: SHOE.in, variants: sel('UK 8', ['UK 7', 'UK 8', 'UK 9']) };
  assert.equal(pick(run('in', uk, { chart: both }), 'chart-system').tier, 'inconsistent', 'a US and EU chart does not name UK');
  const ukChart = chartOf(blockHtml('UK Shoe', tableHtml(['Brand Size', 'Foot Length (cm)'], [['7', '25'], ['8', '26'], ['9', '27']])));
  assert.equal(pick(run('in', uk, { chart: ukChart }), 'chart-system').tier, 'consistent');
  const conv = { ...uk, title: "Zentra Men's Running Shoes UK 8 / EU 42" };
  assert.equal(pick(run('in', conv, { chart: eu }), 'chart-system').tier, 'consistent', 'the listing names EU too');
  const com = { title: "Zentra Men's Running Shoes", breadcrumb: SHOE.com, variants: sel('10', ['9', '10', '11']) };
  const f = pick(run('com', com, { chart: eu }), 'chart-system');
  assert.equal(f.tier, 'inconsistent', 'a bare number on Amazon.com is a US size');
  assert.equal(pick(run('com', com, { chart: both }), 'chart-system').tier, 'consistent');
  const india = chartOf(blockHtml('IN Regular', tableHtml(['Brand Size', 'Chest (in)'], [['M', '40'], ['L', '42'], ['XL', '44']])));
  assert.equal(pick(run('in', uk, { chart: india }), 'chart-system').tier, 'consistent', 'India sizes follow the UK scale');
});
test('(ii) system: not checkable when the chart or the listing names no system', () => {
  assert.equal(pick(run('in', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L']) }, { chart: chartOf(tableHtml(['Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44']])) }), 'chart-system').reason, 'chart-no-system');
  assert.equal(pick(run('in', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L']) }, { chart: ALPHA }), 'chart-system').reason, 'one-source');
  assert.equal(pick(run('in', { title: "Zentra Men's Cotton Shirt" }, { chart: { status: 'none' } }), 'chart-system'), undefined);
});
test('(iii) special size type against the chart labels', () => {
  const o = { title: "Zentra Women's Petite Cotton Dress", breadcrumb: ['Clothing & Accessories', 'Dresses'], variants: sel('M', ['S', 'M', 'L']) };
  const regular = chartOf(blockHtml('US Regular', tableHtml(['Size', 'Chest (in)'], [['S', '34'], ['M', '36'], ['L', '38']])));
  const note = pick(run('in', o, { chart: regular }), 'chart-special');
  assert.equal(note.tier, 'note');
  assert.equal(note.risk, 'medium');
  assert.match(note.headline, /says 'Petite', but the size chart is labelled Regular/);
  const petite = chartOf(blockHtml('US Petite', tableHtml(['Size', 'Chest (in)'], [['S', '33'], ['M', '35'], ['L', '37']])));
  assert.equal(pick(run('in', o, { chart: petite }), 'chart-special').tier, 'consistent');
  const unlabelled = chartOf(blockHtml('Size guide', tableHtml(['Size', 'Chest (in)'], [['S', '34'], ['M', '36'], ['L', '38']])));
  assert.equal(pick(run('in', o, { chart: unlabelled }), 'chart-special').reason, 'chart-unlabelled');
  const plusChart = chartOf(blockHtml('Plus Size', tableHtml(['Size', 'Chest (in)'], [['XL', '42'], ['2XL', '44'], ['3XL', '46']])));
  assert.equal(pick(run('com', { ...o, breadcrumb: ['Clothing, Shoes & Jewelry', 'Clothing', 'Dresses'] }, { chart: plusChart }), 'chart-special').tier, 'note');
  assert.equal(pick(run('in', { title: "Zentra Women's Cotton Dress", breadcrumb: ['Clothing & Accessories', 'Dresses'], variants: sel('M', ['S', 'M', 'L']) }, { chart: regular }), 'chart-special').reason, 'one-source');
  const bt = chartOf(blockHtml('US Regular', tableHtml(['Size', 'Chest (in)'], [['L', '44'], ['Large Big Tall', '46'], ['XL', '48']])));
  assert.equal(pick(run('in', { ...o, title: "Zentra Men's Tall Fit Cotton Shirt", breadcrumb: APP.in }, { chart: bt }), 'chart-special').tier, 'consistent', 'a Big Tall label covers Tall');
});
test('(iv) units: the chart in inches only against a listing that states centimetres', () => {
  const inches = chartOf(blockHtml('US MEN SHIRT', tableHtml(['Size', 'Chest (in)', 'Waist (in)'], [['S', '36', '30'], ['M', '40', '34'], ['L', '44', '38']])));
  const o = { title: "Zentra Men's Cotton Shirt", bullets: ['Chest 100 cm and waist 90 cm in size M', 'Soft cotton'], variants: sel('M', ['S', 'M', 'L']) };
  const f = pick(run('in', o, { chart: inches }), 'chart-units');
  assert.equal(f.tier, 'note');
  assert.equal(f.risk, 'low');
  assert.match(f.headline, /chart is in inches, but Bullets states measurements in centimetres/);
  const cm = chartOf(blockHtml('US MEN SHIRT', tableHtml(['Size', 'Chest (cm)'], [['S', '91'], ['M', '101'], ['L', '112']])));
  assert.equal(pick(run('in', o, { chart: cm }), 'chart-units').tier, 'consistent');
  const both = chartOf(blockHtml('US MEN SHIRT', tableHtml(['Size', 'Chest (in)', 'Chest (cm)'], [['S', '36', '91'], ['M', '40', '101'], ['L', '44', '112']])));
  assert.equal(pick(run('in', o, { chart: both }), 'chart-units').tier, 'consistent');
  assert.equal(pick(run('in', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L']), rows: [['Package Dimensions', 'Length 30 cm x 20 cm']] }, { chart: inches }), 'chart-units').reason, 'one-source', 'package dimensions are not body measurements');
  const noUnit = chartOf(tableHtml(['Size', 'Chest'], [['S', '36'], ['M', '40'], ['L', '44']]));
  assert.equal(pick(run('in', o, { chart: noUnit }), 'chart-units').reason, 'chart-no-units');
});
test('chart findings feed the ranking: High and Medium expanded, Low folded under them, clean page counts consistent', () => {
  const chart = chartOf(blockHtml('US Shoe', tableHtml(['Brand Size', 'Foot Length (cm)'], [['8', '26'], ['9', '27'], ['10', '28']])));
  const o = { title: "Zentra Men's Running Shoes EU 42", breadcrumb: SHOE.in, variants: sel('EU 42', ['EU 41', 'EU 42', 'EU 43']), bullets: ['Foot length 26 inches'] };
  const s = summarize(run('in', o, { chart }));
  assert.equal(s.case, 'A');
  // The offered EU sizes are in a system the chart does not show: reported once, by chart-system (0.3.2).
  assert.deepEqual(s.hm.map((f) => f.attr).filter((a) => a.startsWith('chart')), ['chart-system']);
  assert.ok(s.low.some((f) => f.attr === 'chart-units'), 'Low note kept in the folded group');
  const clean = summarize(run('in', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L', 'XL']), bullets: ['Chest 40 in'] }, { chart: ALPHA }));
  assert.equal(clean.case, 'C');
  assert.match(clean.badge, /^\u2713 \d+ attributes? consistent$/);
});

// ---- customer fit feedback ----
const feed = (html) => readFitFeedback(dom('<!doctype html><body>' + html + '</body>').window.document);
test('fit feedback parsing: histogram, percentage phrases, the sentiment row and the "Customers say" fit sentence', () => {
  const h = feed('<div id="fit"><span>Fit:</span><div><span>Runs small 62%</span></div><div><span>True to size 30%</span></div><div><span>Runs large 8%</span></div></div>');
  assert.deepEqual({ d: h.direction, p: h.percent, s: h.source }, { d: 'small', p: 62, s: 'histogram' });
  assert.deepEqual(h.shares, { small: 62, true: 30, large: 8 });
  const one = feed('<p>62% of customers say it runs small</p>');
  assert.deepEqual({ d: one.direction, p: one.percent }, { d: 'small', p: 62 });
  const inline = feed('<div>Fit: Runs large (71%)</div>');
  assert.deepEqual({ d: inline.direction, p: inline.percent }, { d: 'large', p: 71 });
  const tied = feed('<div><span>Runs small 35%</span><span>True to size 33%</span><span>Runs large 32%</span></div>');
  assert.equal(tied.direction, 'mixed');
  const row = feed('<table><tr><th>Fit to Size Sentiment</th><td>Runs Slightly Large</td></tr></table>');
  assert.deepEqual({ d: row.direction, s: row.source }, { d: 'large', s: 'row' });
  assert.equal(feed('<table><tr><th>Fit to Size Sentiment</th><td>fits true to size</td></tr></table>').direction, 'true');
  assert.equal(feed('<table><tr><th>Fit to Size Sentiment</th><td>Runs Small</td></tr></table>').direction, 'small');
  const panel = (sentence) => `<div id="rh_controls_aspect_6" role="tabpanel"><div><span>5667 customers mention fit, 3564 positive, 2103 negative</span><span>5,667 customers mention "Fit"</span></div><span>${sentence}</span><div><span>"Great flannel but the sleeves run small. Read more"</span></div></div>`;
  const small = feed(panel('Customers say the shirt runs small and recommend ordering a size up.'));
  assert.deepEqual({ d: small.direction, s: small.source }, { d: 'small', s: 'summary' });
  assert.equal(feed(panel("Customers have mixed opinions about the shirt's fit, with some finding it good while others report it runs large.")).direction, 'mixed');
  assert.equal(feed(panel('Customers are satisfied with how these running shoes fit, particularly noting the comfortable cushioning.')).direction, 'unclear');
  assert.equal(feed(panel('Customers say the boots are not true to size.')).direction, 'unclear', 'a negated "true to size" gives no direction');
  assert.equal(feed(panel('Customers say they run large and true to size.')).direction, 'unclear');
});
test('fit feedback parsing: reviews and unrelated text are never read; nothing found is null', () => {
  assert.equal(feed('<div data-hook="review"><span>This runs small 80%</span></div><div class="review">Runs large 90%</div>'), null);
  assert.equal(feed('<div id="rh_controls_aspect_1"><span>1966 customers mention comfort, 1913 positive</span><span>Customers love how comfortable they are, they run small</span></div>'), null, 'not a fit panel');
  assert.equal(feed('<p>Discount 50% off, runs until Friday</p><p>Great shirt</p>'), null);
  assert.equal(feed(''), null);
});
const RUNS_SMALL = { direction: 'small', percent: 62, shares: { small: 62, true: 30, large: 8 }, source: 'histogram', text: 'Runs small 62%' };
for (const h of ['in', 'com']) {
  const O = (extra = {}) => ({ title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L']), ...extra });
  test(`fit feedback outcomes on ${h}: runs small against no advice, other advice and matching advice`, () => {
    const none = pick(run(h, O(), { fit: RUNS_SMALL }), 'fit-feedback');
    assert.equal(none.tier, 'note');
    assert.equal(none.risk, 'high');
    assert.match(none.headline, /customers say it runs small \(62%\); the listing gives no sizing advice/);
    assert.match(none.headline, /customer feedback, not a listing statement/);
    const stated = pick(run(h, O({ bullets: ['Regular fit, true to size'] }), { fit: RUNS_SMALL }), 'fit-feedback');
    assert.equal(stated.tier, 'note');
    assert.match(stated.headline, /but Bullets say 'true to size'/);
    const up = pick(run(h, O({ bullets: ['Runs small, so size up'] }), { fit: RUNS_SMALL }), 'fit-feedback');
    assert.equal(up.tier, 'consistent');
    assert.match(up.headline, /the listing advises sizing up .* matching customer feedback that it runs small \(62%\)/);
    const wrong = pick(run(h, O({ bullets: ['Runs large, size down for a closer fit'] }), { fit: RUNS_SMALL }), 'fit-feedback');
    assert.equal(wrong.tier, 'note');
    assert.match(wrong.headline, /Bullets say 'Runs large'/);
  });
  test(`fit feedback outcomes on ${h}: runs large, true to size, mixed, nothing found`, () => {
    const large = { direction: 'large', percent: null, shares: null, source: 'row', text: 'Runs Slightly Large' };
    const f = pick(run(h, O(), { fit: large }), 'fit-feedback');
    assert.equal(f.tier, 'note');
    assert.match(f.headline, /customers say it runs large; the listing gives no sizing advice/);
    assert.equal(pick(run(h, O({ bullets: ['Runs large, order a size down'] }), { fit: large }), 'fit-feedback').tier, 'consistent');
    const tts = { direction: 'true', percent: 71, shares: null, source: 'histogram', text: 'True to size 71%' };
    const ok = pick(run(h, O(), { fit: tts }), 'fit-feedback');
    assert.equal(ok.tier, 'consistent');
    assert.equal(ok.risk, 'high');
    assert.equal(pick(run(h, O({ bullets: ['True to size'] }), { fit: tts }), 'fit-feedback').tier, 'consistent');
    const clash = pick(run(h, O({ bullets: ['Runs small, size up'] }), { fit: tts }), 'fit-feedback');
    assert.equal(clash.tier, 'note');
    assert.equal(clash.risk, 'medium', 'true to size against sizing-up advice is Medium, not High');
    assert.match(clash.headline, /Listing advises sizing up \(Bullets\), but customers say it fits true to size \(71%\)/);
    assert.match(clash.headline, /customer feedback, not a listing statement/);
    assert.equal(pick(run(h, O({ bullets: ['Runs large, order a size down'] }), { fit: tts }), 'fit-feedback').risk, 'medium');
    assert.equal(pick(run(h, O(), { fit: { direction: 'mixed', source: 'summary', text: 'mixed' } }), 'fit-feedback').reason, 'mixed-feedback');
    assert.equal(pick(run(h, O(), { fit: { direction: 'unclear', source: 'summary', text: 'x' } }), 'fit-feedback').reason, 'unclear-feedback');
    assert.equal(pick(run(h, O(), { fit: null }), 'fit-feedback').reason, 'no-feedback');
  });
}
test('fit feedback only applies to apparel and footwear, and a clean page with only "true to size" reads as consistent', () => {
  const f = factsOf({ breadcrumb: ['Home & Kitchen', 'Furniture', 'Chairs'], title: 'Zentra Dining Chair' });
  f.fitFeedback = RUNS_SMALL;
  assert.equal(pick(evaluate(f).findings, 'fit-feedback'), undefined);
  const s = summarize(run('com', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L']) }, { fit: { direction: 'true', percent: null, shares: null, source: 'row', text: 'fits true to size' } }));
  assert.equal(s.case, 'C');
  assert.ok(s.ok.some((x) => x.attr === 'fit-feedback'));
});

test('(i) coverage: a stray numeric label in the chart does not block a letter-size comparison; 3X-Large options on amazon.com', () => {
  const mixed = chartOf(tableHtml(['Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44'], ['XL', '48'], ['38', '38']]));
  assert.equal(pick(run('in', { title: "Zentra Men's Cotton Shirt", variants: sel('M', ['S', 'M', 'L', 'XL']) }, { chart: mixed }), 'chart-coverage').tier, 'consistent');
  const us = chartOf(blockHtml('US Regular', tableHtml(['Brand Size', 'Chest (in)'], [['S', '36'], ['M', '40'], ['L', '44'], ['XL', '48'], ['2XL', '52'], ['3XL', '56']])));
  const f = pick(run('com', { title: "Zentra Men's Cotton Shirt", twister: { size_name: { selected: 'Medium', options: ['Small', 'Medium', 'Large', 'X-Large', 'XX-Large', '3X-Large'] } } }, { chart: us }), 'chart-coverage');
  assert.equal(f.tier, 'consistent', f.headline || f.reason);
});