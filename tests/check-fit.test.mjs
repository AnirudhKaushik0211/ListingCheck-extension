import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf } from './helpers.mjs';

const APP = ['Clothing & Accessories', 'Men', 'Shirts'];
const SHOE = ['Shoes & Handbags', 'Shoes', "Men's Shoes", 'Sports Shoes'];
const base = (o) => ({ breadcrumb: APP, ...o });
const styles = (selected, options = ['Regular', 'Slim', 'Relaxed']) => ({ style_name: { selected, options } });

// ---------- fit class ----------
test('fit: selected Slim against title Relaxed Fit is an apparent inconsistency naming both sources', () => {
  const f = checkOf('fit-class', base({ title: "Zentra Men's Relaxed Fit Cotton Shirt", child: "Zentra Men's Relaxed Fit Cotton Shirt", variants: styles('Slim') }));
  assert.equal(f.tier, 'inconsistent');
  assert.match(f.headline, /Selected style says 'Slim'/);
  assert.match(f.headline, /Item title \(cart\) says 'Relaxed Fit'/);
  // Without the item title, the parent page title gives no fit finding when fit is a variation dimension.
  assert.equal(checkOf('fit-class', base({ title: "Zentra Men's Relaxed Fit Cotton Shirt", variants: styles('Slim') })).tier, 'unchecked');
  assert.equal(f.risk, 'high');
});
test('fit: row and title agree', () => {
  const f = checkOf('fit-class', base({ title: "Zentra Men's Regular Fit Shirt", rows: [['Fit type', 'Regular']] }));
  assert.equal(f.tier, 'consistent');
});
test('fit: slim against skinny is a note, slim against regular is a conflict', () => {
  assert.equal(checkOf('fit-class', base({ title: 'Zentra Skinny Fit Jeans', rows: [['Fit type', 'Slim']], breadcrumb: ['Clothing', 'Jeans'] })).tier, 'note');
  assert.equal(checkOf('fit-class', base({ title: 'Zentra Slim Fit Shirt', rows: [['Fit type', 'Regular']] })).tier, 'inconsistent');
});
test('fit: regular wash, slim wallet, negation, comparison and disclaimer give no reading', () => {
  for (const bullet of ['Gentle regular wash only', 'Comes with a slim wallet', 'This is not a slim fit', 'Unlike slim fit jeans this stretches', 'Also available in slim and regular fit']) {
    const f = checkOf('fit-class', base({ title: 'Zentra Relaxed Fit Shirt', bullets: [bullet] }));
    assert.equal(f.tier, 'unchecked', bullet);
  }
  const f = checkOf('fit-class', base({ title: 'Zentra Relaxed Fit Shirt', rows: [['Fit type', 'Relaxed']], bullets: ['Not a slim fit'] }));
  assert.equal(f.tier, 'consistent');
});
test('fit: Regular, Plus, Petite selector is a size-type dimension and gives no fit reading', () => {
  const f = checkOf('fit-class', base({ title: 'Zentra Slim Fit Shirt', variants: styles('Regular', ['Regular', 'Plus', 'Petite']) }));
  assert.equal(f.tier, 'unchecked');
});
test('fit: a description value not phrased about this product is a Low note with the variant caution; one about this product conflicts (0.3.2)', () => {
  const f = checkOf('fit-class', base({ title: 'Zentra Slim Fit Shirt', description: 'A comfortable relaxed fit design.' }));
  assert.equal(f.tier, 'note');
  assert.equal(f.risk, 'low');
  assert.ok(f.cautions.includes('variant-description'));
  const g = checkOf('fit-class', base({ title: 'Zentra Slim Fit Shirt', description: 'This shirt has a relaxed fit.' }));
  assert.equal(g.tier, 'inconsistent');
  assert.ok(g.cautions.includes('variant-description'));
});
test('fit: description against A+ only is demoted to a note', () => {
  const f = checkOf('fit-class', base({ title: 'Zentra Shirt', description: 'A slim fit design.', aplus: 'Enjoy the relaxed fit.' }));
  assert.equal(f.tier, 'note');
});
test('fit: not run for furniture', () => {
  const f = checkOf('fit-class', { breadcrumb: ['Home & Kitchen', 'Furniture', 'Chairs'], title: 'Zentra Dining Chair', bullets: ['Regular fit seat'] });
  assert.equal(f, undefined);
});

// ---------- size type ----------
test('size type: Plus selector against Petite in the title', () => {
  const f = checkOf('size-type', base({ title: 'Zentra Petite Fit Shirt', child: 'Zentra Petite Fit Shirt', variants: styles('Plus', ['Regular', 'Plus', 'Tall']) }));
  assert.equal(f.tier, 'inconsistent');
});
test('size type: Plus selector with a Regular row conflicts; plus with big and tall is a note', () => {
  assert.equal(checkOf('size-type', base({ title: 'Zentra Shirt', rows: [['Special size type', 'Regular']], variants: styles('Plus', ['Regular', 'Plus']) })).tier, 'inconsistent');
  assert.equal(checkOf('size-type', base({ title: 'Zentra Big & Tall Shirt', child: 'Zentra Big & Tall Shirt', variants: styles('Extended sizes', ['Regular', 'Extended sizes']) })).tier, 'note');
});
test('size type: extended sizes with a list stopping at XXL is a note; with 3XL it is not', () => {
  const sizes = (list) => ({ size_name: { selected: 'M', options: list }, ...styles('Extended sizes', ['Regular', 'Extended sizes']) });
  const stops = checkOf('size-type', base({ title: 'Zentra Shirt', variants: sizes(['S', 'M', 'L', 'XL', 'XXL']) }));
  assert.equal(stops.tier, 'note');
  assert.match(stops.headline, /stop at/);
  const large = checkOf('size-type', base({ title: 'Zentra Shirt', variants: sizes(['M', 'XL', 'XXL', '3XL', '4XL']) }));
  assert.notEqual(large.tier, 'note');
  const few = checkOf('size-type', base({ title: 'Zentra Shirt', variants: sizes(['S', 'M']) }));
  assert.notEqual(few.tier, 'note');
});
test('size type: regular wash and tall glass are not size types', () => {
  assert.equal(checkOf('size-type', base({ title: 'Zentra Shirt', bullets: ['Regular wash', 'Comes with a tall glass'] })).tier, 'unchecked');
});

// ---------- size system ----------
test('size system: UK 8 against US 8 without a conversion is an apparent inconsistency', () => {
  const f = checkOf('size-system', { breadcrumb: SHOE, title: "Zentra Men's Running Shoes US 8", child: "Zentra Men's Running Shoes US 8", variants: { size_name: { selected: 'UK 8', options: ['UK 7', 'UK 8', 'UK 9'] } } });
  assert.equal(f.tier, 'inconsistent');
});
test('size system: a stated conversion makes both systems compatible', () => {
  const f = checkOf('size-system', { breadcrumb: SHOE, title: "Zentra Men's Running Shoes US 8", child: "Zentra Men's Running Shoes US 8", bullets: ['Size guide: UK 8 / US 9'], variants: { size_name: { selected: 'UK 8', options: ['UK 7', 'UK 8', 'UK 9'] } } });
  assert.equal(f.tier, 'consistent');
});
test('size system: usual offsets are compatible, odd ones are a note', () => {
  assert.equal(checkOf('size-system', { breadcrumb: SHOE, title: 'Zentra Shoes US 9', child: 'Zentra Shoes US 9', variants: { size_name: { selected: 'UK 8', options: ['UK 8'] } } }).tier, 'consistent');
  assert.equal(checkOf('size-system', { breadcrumb: SHOE, title: 'Zentra Shoes US 14', child: 'Zentra Shoes US 14', variants: { size_name: { selected: 'UK 8', options: ['UK 8'] } } }).tier, 'note');
});

// ---------- size advice ----------
test('size advice: runs small is a High-risk note', () => {
  const f = checkOf('size-advice', base({ title: 'Zentra Shirt', bullets: ['This shirt runs small, so order a size up.'] }));
  assert.equal(f.tier, 'note');
  assert.equal(f.risk, 'high');
});
test('size advice: negated, conditional and comparison wording is not a finding', () => {
  for (const b of ['Does not run small', 'If you are between sizes, size up', 'For a looser fit, size up', 'Runs smaller than ordinary brands']) {
    assert.equal(checkOf('size-advice', base({ title: 'Zentra Shirt', bullets: [b] })).tier, 'unchecked', b);
  }
});
test('size advice: true to size against runs small is an apparent inconsistency', () => {
  const f = checkOf('size-advice', base({ title: 'Zentra Shirt, True to size', bullets: ['Fabric runs small'] }));
  assert.equal(f.tier, 'inconsistent');
});

// ---------- size chart ----------
const withChart = (chart, offered) => base({ title: 'Zentra Shirt', sizeChart: chart, variants: { size_name: { selected: offered[0], options: offered } } });
test('size chart: an offered size missing from the chart is an apparent inconsistency', () => {
  const f = checkOf('size-chart', withChart(['S', 'M', 'L', 'XL'], ['S', 'M', 'L', 'XL', 'XXL']));
  assert.equal(f.tier, 'inconsistent');
  assert.match(f.headline, /2XL/);
});
test('size chart: matching charts (XXL = 2XL) are consistent; extra chart sizes give no finding (0.3.2); no chart is not checkable', () => {
  assert.equal(checkOf('size-chart', withChart(['S', 'M', 'L', '2XL'], ['S', 'M', 'L', 'XXL'])).tier, 'consistent');
  assert.equal(checkOf('size-chart', withChart(['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'], ['S', 'M', 'L', 'XL'])).tier, 'consistent');
  assert.equal(checkOf('size-chart', withChart(['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'], ['S', 'M', 'L', '4XL'])).tier, 'inconsistent');
  const none = checkOf('size-chart', base({ title: 'Zentra Shirt', variants: { size_name: { selected: 'S', options: ['S', 'M', 'L'] } } }));
  assert.equal(none.reason, 'no-chart');
  assert.equal(checkOf('size-chart', withChart(['28', '30', '32'], ['S', 'M', 'L'])).reason, 'system-differs');
});
