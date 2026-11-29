// Cases of the 0.3.0 layer matrix (size chart read automatically, customer fit feedback). Used by tests/layer-matrix-v3.test.mjs and tests/messages.test.mjs.
import { factsOf } from '../helpers.mjs';
import { tableHtml, blockHtml, chartOf } from './chart.mjs';
import { evaluate } from '../../src/engine.mjs';
const CRUMB = {
  shirt: { in: ['Clothing & Accessories', 'Shirts'], com: ['Clothing, Shoes & Jewelry', 'Clothing', 'Shirts'] },
  dress: { in: ['Clothing & Accessories', 'Dresses'], com: ['Clothing, Shoes & Jewelry', 'Clothing', 'Dresses'] },
  shoe: { in: ['Shoes & Handbags', 'Shoes'], com: ['Clothing, Shoes & Jewelry', 'Shoes'] },
  jeans: { in: ['Clothing & Accessories', 'Men', 'Jeans'], com: ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Jeans'] }
};
const sel = (selected, options) => ({ size_name: { selected, options } });
const SHIRT = "Zentra Men's Cotton Shirt";
const alpha = (caption, head, sizes = ['S', 'M', 'L', 'XL'], rows) => chartOf(blockHtml(caption, tableHtml(head, rows || sizes.map((s) => [s, '40', '34']))));
const page = (h, crumb, title, extra = {}) => ({ breadcrumb: CRUMB[crumb][h], title, ...extra });
const FIT = {
  small: { direction: 'small', percent: 62, shares: { small: 62, true: 30, large: 8 }, source: 'histogram', text: 'Runs small 62%' },
  true: { direction: 'true', percent: null, shares: null, source: 'row', text: 'fits true to size' },
  mixed: { direction: 'mixed', percent: null, shares: null, source: 'summary', text: 'Customers have mixed opinions about the fit' }
};
export const LAYERS_V3 = [
  { layer: 'Size chart: sizes', attr: 'chart-coverage', build: (h) => ({
    a: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)']), tier: 'consistent', why: 'options and chart list the same sizes' },
    b: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL', 'XXL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)']), tier: 'note', why: 'XXL is offered but the chart stops at XL' },
    c: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: { status: 'image' }, tier: 'unchecked', why: 'the chart is an image: "Size chart is an image; not read"' },
    d: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL', 'XXL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)'], ['XS', 'S', 'M', 'L', 'XL', '2XL']), tier: 'consistent', why: 'XXL equals 2XL and a single extra chart size (XS) is not flagged' },
    // 0.3.2 forward matching: the chart is the full range; chart sizes that are not offered give no finding.
    f: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)'], ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']), tier: 'consistent', why: 'chart XS-3XL, offered S-XL: no finding' },
    g: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL', '4XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)'], ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']), tier: 'note', why: '4XL is offered and not in the chart: a Medium note' },
    h: { o: page(h, 'jeans', "Zentra Men's Slim Jeans", { variants: sel('29W x 30L', ['29W x 30L', '30W x 30L', '32W x 32L']) }), chart: chartOf(tableHtml(['Size', 'Waist (in)'], [['29', '29'], ['30', '30'], ['32', '32']])), tier: 'consistent', why: 'W x L sizes against a waist-only chart: the waist is covered' },
    i: { o: page(h, 'jeans', "Zentra Men's Slim Jeans", { variants: sel('29W x 30L', ['29W x 30L', '30W x 30L', '32W x 32L']) }), chart: chartOf(tableHtml(['Size', 'Waist (in)'], [['30', '30'], ['32', '32'], ['34', '34']])), tier: 'note', why: "'29W x 30L' is offered and the chart has no waist 29" }
  }) },
  { layer: 'Size chart: system', attr: 'chart-system', build: (h) => ({
    a: { o: page(h, 'shoe', "Zentra Men's Running Shoes UK 8", { variants: sel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), chart: alpha('UK Shoe', ['Brand Size', 'Foot Length (cm)'], ['7', '8', '9']), tier: 'consistent', why: 'UK listing, UK chart' },
    b: { o: page(h, 'shoe', "Zentra Men's Running Shoes EU 42", { variants: sel('EU 42', ['EU 41', 'EU 42', 'EU 43']) }), chart: alpha('US Shoe', ['Brand Size', 'US Size', 'Foot Length (cm)'], ['41', '42', '43'], [['41', '8', '26'], ['42', '9', '27'], ['43', '10', '28']]), tier: 'inconsistent', why: 'EU listing against a US-only chart, no conversion' },
    c: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)']), tier: 'unchecked', why: 'the listing names no size system (alpha sizes)' },
    d: { o: page(h, 'shoe', "Zentra Men's Running Shoes UK 8", { variants: sel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), chart: alpha('IN Regular', ['Brand Size', 'Foot Length (cm)'], ['7', '8', '9']), tier: 'consistent', why: 'India sizes follow the UK scale' }
  }) },
  { layer: 'Size chart: size type', attr: 'chart-special', build: (h) => ({
    a: { o: page(h, 'dress', "Zentra Women's Petite Cotton Dress", { variants: sel('M', ['S', 'M', 'L']) }), chart: alpha('US Petite', ['Size', 'Bust (in)'], ['S', 'M', 'L']), tier: 'consistent', why: 'Petite listing, Petite chart' },
    b: { o: page(h, 'dress', "Zentra Women's Petite Cotton Dress", { variants: sel('M', ['S', 'M', 'L']) }), chart: alpha('US Regular', ['Size', 'Bust (in)'], ['S', 'M', 'L']), tier: 'note', why: 'Petite listing, Regular chart' },
    c: { o: page(h, 'dress', "Zentra Women's Cotton Dress", { variants: sel('M', ['S', 'M', 'L']) }), chart: alpha('US Regular', ['Size', 'Bust (in)'], ['S', 'M', 'L']), tier: 'unchecked', why: 'the listing states no special size type' },
    d: { o: page(h, 'shirt', "Zentra Men's Tall Fit Cotton Shirt", { variants: sel('L', ['M', 'L', 'XL']) }), chart: alpha('US Regular', ['Size', 'Chest (in)'], ['M', 'L', 'XL'], [['M', '40'], ['Large Big Tall', '44'], ['XL', '46']]), tier: 'consistent', why: 'a Big Tall label covers Tall' }
  }) },
  { layer: 'Size chart: units', attr: 'chart-units', build: (h) => ({
    a: { o: page(h, 'shirt', SHIRT, { bullets: ['Chest 100 cm for size M'], variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (cm)']), tier: 'consistent', why: 'listing and chart both in cm' },
    b: { o: page(h, 'shirt', SHIRT, { bullets: ['Chest 100 cm for size M'], variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)']), tier: 'note', why: 'listing in cm, chart in inches only' },
    c: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)']), tier: 'unchecked', why: 'the listing states no body measurements' },
    d: { o: page(h, 'shirt', SHIRT, { bullets: ['Chest 100 cm for size M'], variants: sel('M', ['S', 'M', 'L', 'XL']) }), chart: alpha('US MEN SHIRT', ['Brand Size', 'Chest (in)', 'Chest (cm)'], ['S', 'M', 'L', 'XL'], ['S', 'M', 'L', 'XL'].map((s) => [s, '40', '101'])), tier: 'consistent', why: 'the chart gives both units' }
  }) },
  { layer: 'Customer fit feedback', attr: 'fit-feedback', build: (h) => ({
    a: { o: page(h, 'shirt', SHIRT, { bullets: ['Runs small, so size up'], variants: sel('M', ['S', 'M', 'L']) }), fit: FIT.small, tier: 'consistent', allow: ['size-advice'], why: 'customers say runs small and the listing advises sizing up (the size advice check keeps its own note about the listing wording)' },
    b: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L']) }), fit: FIT.small, tier: 'note', why: 'customers say runs small (62%), the listing gives no sizing advice' },
    c: { o: page(h, 'shirt', SHIRT, { variants: sel('M', ['S', 'M', 'L']) }), fit: FIT.mixed, tier: 'unchecked', why: 'mixed customer opinions are not compared' },
    d: { o: page(h, 'shirt', SHIRT, { bullets: ['True to size'], variants: sel('M', ['S', 'M', 'L']) }), fit: FIT.true, tier: 'consistent', why: 'true to size supports the listing' },
    e: { o: page(h, 'shirt', SHIRT, { bullets: ['Runs small, so size up'], variants: sel('M', ['S', 'M', 'L']) }), fit: FIT.true, tier: 'note', risk: 'medium', allow: ['size-advice'], why: 'customers say true to size but the listing advises sizing up: a Medium-risk note, not High' }
  }) }
];
/** All findings of a cell page, with the chart and fit feedback the cell supplies. */
export function findingsFor(cell, host) {
  const f = factsOf(cell.o, host);
  f.chartRead = cell.chart || { status: 'none' };
  f.fitFeedback = cell.fit || null;
  return evaluate(f).findings;
}
