import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf } from './helpers.mjs';
import { classify, titleClasses, classRelation } from '../src/lexicon-class.mjs';
import { categoryOf } from '../src/category.mjs';

const cls = (crumb, title, rows = []) => checkOf('product-class', { breadcrumb: ['Home & Kitchen', 'Furniture', crumb], title, rows });

// ---------- product class ----------
test('class: accessory head nouns are not the item', () => {
  assert.deepEqual(classify('Chair Cover').accessory, { head: 'cover', modifier: 'chair' });
  assert.deepEqual(classify('Chair Cover').classes, []);
  assert.deepEqual(classify('Table Lamp').classes, ['lamp']);
  assert.deepEqual(classify('Shoe Rack').classes, ['shelf']);
  assert.deepEqual(classify('Table Legs').accessory, { head: 'leg', modifier: 'table' });
  assert.deepEqual(titleClasses('Dining Table Set with 4 Chairs').classes, ['table']);
  assert.deepEqual(classify('Sofa Cum Bed').classes.sort(), ['bed', 'sofa']);
  assert.deepEqual(classify('Coffee Table').classes, ['table']);
  assert.deepEqual(classify('Storage Bench').classes, ['bench']);
  assert.deepEqual(titleClasses('Zentra Running Shoes for Men').classes, ['shoes']);
});
test('class: breadcrumb Chairs against title Dining Table is an apparent inconsistency', () => {
  const f = cls('Chairs', 'Zentra Dining Table');
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'high');
  assert.match(f.headline, /Breadcrumb says 'Chairs', Title says 'Zentra Dining Table'/);
});
test('class: sofa against bed conflicts; shoes against sandals is a sibling note', () => {
  assert.equal(cls('Sofas', 'Zentra Wooden Bed').tier, 'inconsistent');
  assert.equal(checkOf('product-class', { breadcrumb: ['Shoes & Handbags', 'Shoes'], title: 'Zentra Men Sandals' }).tier, 'note');
});
test('class: accessory traps read as their own class in matching breadcrumbs', () => {
  assert.equal(cls('Chair Covers', 'Zentra Chair Cover').tier, 'consistent');
  assert.equal(cls('Table Lamps', 'Zentra Table Lamp').tier, 'consistent');
  assert.equal(cls('Shoe Racks', 'Zentra Shoe Rack for 20 Pairs').tier, 'consistent');
  assert.equal(cls('Dining Tables', 'Zentra Dining Table Set with 4 Chairs').tier, 'consistent');
  assert.equal(cls('Sofa Beds', 'Zentra Sofa Cum Bed').tier, 'consistent');
});
test('class: an accessory under the main class is a note, an unrelated one is a conflict', () => {
  assert.equal(cls('Chairs', 'Zentra Chair Cover').tier, 'note');
  assert.equal(cls('Tables', 'Zentra Table Lamp').tier, 'inconsistent');
});
test('class: rows join the comparison and unknown nouns are skipped', () => {
  assert.equal(cls('Chairs', 'Zentra Comfort Seat', [['Generic Name', 'Table']]).tier, 'inconsistent');
  assert.equal(cls('Chairs', 'Zentra Comfort Seat').tier, 'unchecked');
  assert.equal(classRelation(null, classify('table')), null);
});
test('category scoping reads the breadcrumb, with the furniture path winning for shoe racks', () => {
  assert.equal(categoryOf(['Home & Kitchen', 'Furniture', 'Shoe Racks'], ''), 'furniture');
  assert.equal(categoryOf(['Shoes & Handbags', 'Shoes'], ''), 'footwear');
  assert.equal(categoryOf(['Clothing & Accessories', 'Men', 'T-Shirts'], ''), 'apparel');
  assert.equal(categoryOf(['Electronics', 'Mobile Accessories', 'Chargers'], ''), 'electronics');
  assert.equal(categoryOf(['Home & Kitchen', 'Kitchen & Dining', 'Cookware'], ''), 'kitchen');
  assert.equal(categoryOf(['Home & Kitchen', 'Bedding', 'Bedsheets'], ''), 'home');
  assert.equal(categoryOf([], 'Zentra Dining Chair'), 'furniture');
  assert.equal(categoryOf([], 'Zentra Widget'), 'other');
});

// ---------- dimensions ----------
const FURN = ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Sofas'];
const d = (o) => checkOf('dimensions', { breadcrumb: FURN, ...o });
test('dimensions: 6 seater against a seating capacity of 4', () => {
  const f = d({ title: 'Zentra 6 Seater Sofa Set', rows: [['Seating Capacity', '4']] });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'high');
});
test('dimensions: seater sums and other items do not count', () => {
  assert.equal(d({ title: 'Zentra 3+1+1 Seater Sofa', rows: [['Seating Capacity', '5']] }).tier, 'consistent');
  assert.equal(d({ title: 'Zentra Dining Table with 4 chairs', rows: [['Seating Capacity', '6']], bullets: ['6 Seater table'] }).tier, 'consistent');
});
test('dimensions: triples compare in centimetres within 5%', () => {
  assert.equal(d({ title: 'Zentra Sofa', bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '130 x 60 x 75 cm']] }).tier, 'inconsistent');
  assert.equal(d({ title: 'Zentra Sofa', bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '122 x 61 x 76 Centimeters']] }).tier, 'consistent');
  assert.equal(d({ title: 'Zentra Sofa', bullets: ['Size: 1.2 x 0.6 x 0.75 m'], rows: [['Item Dimensions LxWxH', '120 x 60 x 75 Centimeters']] }).tier, 'consistent');
});
test('dimensions: the same numbers in cm and inches are an apparent inconsistency', () => {
  const f = d({ title: 'Zentra Sofa', bullets: ['Dimensions: 47 x 24 x 30 cm'], rows: [['Product Dimensions', '47 x 24 x 30 inches']] });
  assert.equal(f.tier, 'inconsistent');
  assert.match(f.headline, /different units/);
});
test('dimensions: mattress and seat height numbers are skipped, unitless readings are not compared', () => {
  assert.equal(d({ title: 'Zentra Bed', bullets: ['Mattress size 190 x 90 x 20 cm'], rows: [['Product Dimensions', '200 x 100 x 80 cm']] }).tier, 'unchecked');
  assert.equal(d({ title: 'Zentra Sofa', bullets: ['Size 120 x 60 x 75'], rows: [['Product Dimensions', '300 x 60 x 75 cm']] }).tier, 'unchecked');
});
test('dimensions: not run for apparel', () => {
  assert.equal(checkOf('dimensions', { breadcrumb: ['Clothing', 'Shirts'], title: 'Zentra Shirt' }), undefined);
});
