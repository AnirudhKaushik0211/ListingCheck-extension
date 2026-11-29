import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf, findingsOf, pick } from './helpers.mjs';
import { colourMentions } from '../src/colour-families.mjs';

const APP = ['Clothing & Accessories', 'Men', 'Shirts'];
const g = (o) => checkOf('gender-age', { breadcrumb: ['Clothing & Accessories', 'Shirts'], ...o });

// ---------- gender / age ----------
test('gender: Department Men against title Women is an apparent inconsistency', () => {
  const f = g({ title: "Zentra Women's Cotton Shirt", rows: [['Department', 'Men']] });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'high');
});
test('gender: women does not read as men; same group is consistent', () => {
  assert.equal(g({ title: "Zentra Women's Cotton Shirt", rows: [['Department', 'Women']] }).tier, 'consistent');
});
test('gender: unisex against a single group is a note', () => {
  assert.equal(g({ title: "Zentra Men's Shirt", rows: [['Target gender', 'Unisex']] }).tier, 'note');
});
test('gender: a gift-for-her line on a mens title does not count', () => {
  const f = g({ title: "Zentra Men's Shirt", rows: [['Department', 'Men']], bullets: ['A perfect gift for her', 'Gifts for women who love comfort'] });
  assert.equal(f.tier, 'consistent');
});
test('gender: breadcrumb segment and boys against kids', () => {
  assert.equal(checkOf('gender-age', { breadcrumb: ['Clothing', 'Women', 'Tops'], title: "Zentra Men's Shirt" }).tier, 'inconsistent');
  assert.equal(g({ title: 'Zentra Boys Shirt', rows: [['Department', 'Unisex Child']] }).tier, 'consistent');
});
test('gender: men and women together read as unisex; adult against child group conflicts', () => {
  assert.equal(g({ title: "Zentra Men's Shirt", rows: [['Department', 'Men and Women']] }).tier, 'note');
  assert.equal(g({ title: 'Zentra Kids Shirt', rows: [['Department', 'Men']] }).tier, 'inconsistent');
});
test('gender: bullets count only in the for-group or possessive form', () => {
  assert.equal(g({ title: "Zentra Men's Shirt", rows: [['Department', 'Men']], bullets: ['The women in the picture are models'] }).tier, 'consistent');
  assert.equal(g({ title: "Zentra Men's Shirt", rows: [['Department', 'Men']], bullets: ['Designed for women'] }).tier, 'inconsistent');
});

// ---------- colour ----------
const c = (o, photo) => checkOf('colour', { breadcrumb: APP, ...o }, photo);
test('colour: navy and cobalt are the same family; navy and maroon conflict', () => {
  assert.equal(c({ title: 'Zentra Cobalt Blue Shirt', rows: [['Colour', 'Navy Blue']] }).tier, 'consistent');
  const f = c({ title: 'Zentra Shirt', rows: [['Colour', 'Maroon']], variants: { color_name: { selected: 'Navy', options: ['Navy', 'Maroon'] } } });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'medium');
});
test('colour: multicolour against a single colour is a note', () => {
  const f = c({ title: "Zentra Men's Striped Shirt, Blue", child: "Zentra Men's Striped Shirt, Blue", variants: { color_name: { selected: 'Multicolor', options: ['Multicolor'] } } });
  assert.equal(f.tier, 'note');
});
test('colour: neighbouring families are a note', () => {
  assert.equal(c({ title: 'Zentra Pink Shirt', rows: [['Colour', 'Red']] }).tier, 'note');
});
test('colour: coffee table, wine glass, rose gold and natural cotton are not colours', () => {
  assert.deepEqual(colourMentions('Coffee Table', false), []);
  assert.deepEqual(colourMentions('Wine Glass', false), []);
  assert.deepEqual(colourMentions('natural cotton', false).map((m) => m.family), []);
  assert.deepEqual(colourMentions('Rose Gold', false).map((m) => m.family), ['pink']);
  assert.deepEqual(colourMentions('Natural', true).map((m) => m.family), ['beige']);
  const f = checkOf('colour', { breadcrumb: ['Home & Kitchen', 'Furniture', 'Tables'], title: 'Zentra Coffee Table', rows: [['Colour', 'Brown']] });
  assert.equal(f.tier, 'unchecked');
});
test('colour: also-available-in clauses and weak bullets', () => {
  assert.equal(c({ title: 'Zentra Navy Shirt', rows: [['Colour', 'Navy']], bullets: ['Also available in red and green'] }).tier, 'consistent');
  assert.equal(c({ title: 'Zentra Navy Shirt', rows: [['Colour', 'Navy']], bullets: ['Colour: Red'] }).tier, 'inconsistent');
  assert.equal(c({ title: 'Zentra Navy Shirt', rows: [['Colour', 'Navy']], bullets: ['A fresh green colour tone on the collar'] }).tier, 'note');
  assert.equal(c({ title: 'Zentra Navy Shirt', rows: [['Colour', 'Navy']], bullets: ['Pairs well with white sneakers'] }).tier, 'consistent');
});
test('colour: twister script fallback reads the swatch', () => {
  const f = c({ title: 'Zentra Red Shirt', child: 'Zentra Red Shirt', extra: '<script>var data = {"twister": 1, "color_name":"Navy Blue"};</script>' });
  assert.equal(f.tier, 'inconsistent');
});
test('colour: photo note over a consistent name check; never an inconsistency', () => {
  const photo = { status: 'ok', skinShare: 0, families: [{ family: 'blue', share: 0.9 }] };
  const f = c({ title: 'Zentra Red Shirt', rows: [['Colour', 'Red']] }, photo);
  assert.equal(f.tier, 'note');
  assert.match(f.headline, /Main photo looks blue/);
  assert.ok(f.cautions.includes('photo-variant'));
  assert.equal(f.risk, 'medium');
  const ok = c({ title: 'Zentra Blue Shirt', rows: [['Colour', 'Blue']] }, photo);
  assert.equal(ok.tier, 'consistent');
  assert.ok(!/Main photo looks/.test(ok.headline));
});
test('colour: one stated colour plus an agreeing photo counts as two sources', () => {
  const photo = { status: 'ok', skinShare: 0, families: [{ family: 'blue', share: 0.9 }] };
  const f = c({ title: 'Zentra Shirt', rows: [['Colour', 'Navy']] }, photo);
  assert.equal(f.tier, 'consistent');
});
test('colour: photo note does not hide an inconsistency, and not-comparable reasons are listed', () => {
  const photo = { status: 'ok', skinShare: 0, families: [{ family: 'green', share: 0.9 }] };
  const f = c({ title: 'Zentra Red Shirt', rows: [['Colour', 'Navy']], variants: { color_name: { selected: 'Maroon', options: ['Maroon'] } } }, photo);
  assert.equal(f.tier, 'inconsistent');
  assert.ok(f.details.some((d) => /Main photo looks/.test(d)));
  const busy = c({ title: 'Zentra Navy Shirt', rows: [['Colour', 'Navy']] }, { status: 'busy-background' });
  assert.equal(busy.tier, 'consistent');
  assert.ok(busy.details.some((d) => /busy background/.test(d)));
});
test('colour: all findings come out of one attribute', () => {
  const all = findingsOf({ breadcrumb: APP, title: 'Zentra Red Shirt', rows: [['Colour', 'Red']] });
  assert.equal(all.filter((f) => f.attr === 'colour').length, 1);
  assert.ok(pick(all, 'colour'));
});
