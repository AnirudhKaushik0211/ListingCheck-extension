import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf } from './helpers.mjs';

const SHOE = ['Shoes & Handbags', 'Shoes', "Men's Shoes"];
const FURN = ['Home & Kitchen', 'Furniture', 'Dining Room Furniture', 'Tables'];
const KITCH = ['Home & Kitchen', 'Kitchen & Dining', 'Water Bottles'];
const APP = ['Clothing & Accessories', 'Men', 'Shirts'];
const m = (o) => checkOf('material', o);

// ---------- material ----------
test('material: parts are not compared (leather upper, rubber sole)', () => {
  const f = m({ breadcrumb: SHOE, title: 'Zentra Casual Shoes', bullets: ['Leather upper with rubber sole'], rows: [['Sole material', 'Rubber']] });
  assert.equal(f.tier, 'consistent');
});
test('material: genuine leather against PU is an apparent inconsistency (rows and title)', () => {
  assert.equal(m({ breadcrumb: SHOE, title: 'Zentra Genuine Leather Shoes', rows: [['Outer material', 'PU']] }).tier, 'inconsistent');
  assert.equal(m({ breadcrumb: SHOE, title: 'Zentra Shoes', rows: [['Material', 'Genuine Leather'], ['Upper material', 'Synthetic']] }).tier, 'unchecked');
  const f = m({ breadcrumb: SHOE, title: 'Zentra Faux Leather Shoes', rows: [['Material', 'Genuine Leather']] });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'medium');
});
test('material: bare leather against PU is only a note', () => {
  assert.equal(m({ breadcrumb: SHOE, title: 'Zentra Leather Shoes', rows: [['Outer material', 'PU Leather']] }).tier, 'note');
});
test('material: solid wood against engineered wood or MDF', () => {
  assert.equal(m({ breadcrumb: FURN, title: 'Zentra Solid Wood Dining Table', rows: [['Material', 'Engineered Wood']] }).tier, 'inconsistent');
  assert.equal(m({ breadcrumb: FURN, title: 'Zentra Solid Sheesham Table', rows: [['Material', 'MDF']] }).tier, 'inconsistent');
});
test('material: wooden table with metal legs does not conflict with an engineered wood row', () => {
  const f = m({ breadcrumb: FURN, title: 'Zentra Wooden Table with Metal Legs', rows: [['Material', 'Engineered Wood']] });
  assert.equal(f.tier, 'consistent');
});
test('material: stainless steel against aluminium; steel bottle with a plastic lid is fine', () => {
  assert.equal(m({ breadcrumb: KITCH, title: 'Zentra Stainless Steel Bottle', rows: [['Material', 'Aluminium']] }).tier, 'inconsistent');
  assert.equal(m({ breadcrumb: KITCH, title: 'Zentra Steel Bottle with Plastic Lid', rows: [['Material', 'Stainless Steel']] }).tier, 'consistent');
});
test('material: non-leather, feels-like and finish words are not materials', () => {
  assert.notEqual(m({ breadcrumb: SHOE, title: 'Zentra Non-leather Shoes', rows: [['Material', 'PU']] }).tier, 'inconsistent');
  assert.notEqual(m({ breadcrumb: SHOE, title: 'Zentra Shoes', bullets: ['Feels like leather'], rows: [['Material', 'Genuine Leather']] }).tier, 'inconsistent');
  assert.notEqual(m({ breadcrumb: FURN, title: 'Zentra Table', bullets: ['Wood finish top'], rows: [['Material', 'Metal']] }).tier, 'inconsistent');
});
test('material: cotton against a blend, and shares', () => {
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Shirt', bullets: ['100% Cotton'], rows: [['Material composition', '60% Cotton, 40% Polyester']] }).tier, 'inconsistent');
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Shirt', bullets: ['95% Cotton, 5% Elastane'], rows: [['Material composition', '95% Cotton, 5% Elastane']] }).tier, 'consistent');
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Cotton Shirt', rows: [['Fabric type', '100% Polyester']] }).tier, 'inconsistent');
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Poly Cotton Shirt', rows: [['Fabric type', '100% Cotton']] }).tier, 'inconsistent');
});
test('material: shares that do not add up are a note; a repeated fibre with different shares conflicts', () => {
  const sum = m({ breadcrumb: APP, title: 'Zentra Shirt', rows: [['Material composition', '60% Cotton, 30% Polyester']] });
  assert.equal(sum.tier, 'note');
  assert.match(sum.headline, /90%/);
  const dup = m({ breadcrumb: APP, title: 'Zentra Shirt', rows: [['Material composition', '60% Cotton, 20% Cotton, 20% Polyester']] });
  assert.equal(dup.tier, 'inconsistent');
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Shirt', rows: [['Material composition', '70% Cotton, 30% Polyester']] }).tier, 'unchecked');
});
test('material: outer and lining shares are separate parts', () => {
  const f = m({ breadcrumb: APP, title: 'Zentra Jacket', rows: [['Material composition', 'Outer: 100% Polyester; Lining: 100% Cotton']] });
  assert.notEqual(f.tier, 'note');
});

// ---------- pack ----------
const p = (o) => checkOf('pack', { breadcrumb: APP, ...o });
test('pack: words and rows normalise; agreeing counts are consistent', () => {
  assert.equal(p({ title: 'Zentra Socks Pack of Three', rows: [['Number of items', '3']] }).tier, 'consistent');
  assert.equal(p({ title: 'Zentra Shirt, Set of 2', rows: [['Item package quantity', '2']] }).tier, 'consistent');
  assert.equal(p({ title: 'Zentra Tea 3 x 100 g', rows: [['Number of items', '3']] }).tier, 'consistent');
  assert.equal(p({ title: 'Zentra Shirt Combo of 2', bullets: ['Pack of two shirts'] }).tier, 'consistent');
});
test('pack: differing counts are an apparent inconsistency, variant against title', () => {
  const f = p({ title: 'Zentra Shirt (Pack of 2)', variants: { style_name: { selected: 'Pack of 3', options: ['Pack of 2', 'Pack of 3'] } } });
  assert.equal(f.tier, 'inconsistent');
  assert.match(f.headline, /Pack of 3/);
  assert.equal(p({ title: 'Zentra Shirt Pack of 3', rows: [['Number of items', '2']] }).tier, 'inconsistent');
  assert.equal(p({ title: 'Zentra Shirt 3 pcs', rows: [['Number of items', '2']] }).tier, 'note');
});
test('pack: pair counts as 2 only for socks-type items', () => {
  assert.equal(p({ title: 'Zentra Socks 3 Pairs', rows: [['Number of items', '6']] }).tier, 'consistent');
  const shoes = p({ breadcrumb: SHOE, title: 'Zentra Shoes, a pair of shoes', rows: [['Number of items', '2']] });
  assert.equal(shoes.tier, 'note');
});
test('pack: a selected pack of 1 against a unit count of 10 is a note, not a conflict', () => {
  const f = p({ title: 'Zentra Cutlery Holder', variants: { item_package_quantity: { selected: '1', options: ['1'] } }, rows: [['Unit Count', '10.00 Count']] });
  assert.equal(f.tier, 'note');
});
test('material: the word modal in running text is not a fibre', () => {
  const f = m({ breadcrumb: KITCH, title: 'Zentra Stainless Steel Bottle', rows: [['Material', 'Stainless Steel']], description: 'A modal window of features' });
  assert.equal(f.tier, 'consistent');
  assert.equal(m({ breadcrumb: APP, title: 'Zentra Shirt', rows: [['Material composition', '50% Modal, 50% Cotton']], bullets: ['50% Modal, 50% Cotton'] }).tier, 'consistent');
});
test('pack: pieces against packs and "3 in 1" are not conflicts', () => {
  assert.equal(p({ title: 'Zentra Cutlery Set of 24', rows: [['Number of items', '1']] }).tier, 'note');
  assert.equal(p({ title: 'Zentra 3 in 1 Shirt', rows: [['Number of items', '1']] }).tier, 'unchecked');
  assert.equal(p({ title: 'Zentra Pack of 3', rows: [['Unit count', '500 Gram']] }).tier, 'unchecked');
});
