// Product class: synonyms are one class (no finding), siblings are a Low-risk note, only a clear cross-class conflict is High.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf } from './helpers.mjs';

const run = (host, crumb, title) => checkOf('product-class', { breadcrumb: crumb, title }, null, host);
const HOSTS = ['www.amazon.in', 'www.amazon.com'];
const SAME = [
  [['Clothing', 'Polos'], 'Zentra Men Polo Shirt'], [['Clothing', 'Polo Shirts'], 'Zentra Polo'],
  [['Clothing', 'T-Shirts'], 'Zentra Cotton Tee'], [['Clothing', 'T-Shirts'], 'Zentra Cotton Tshirt'], [['Clothing', 'T-Shirts'], 'Zentra Cotton T-Shirt'],
  [['Clothing', 'Henley Shirts'], 'Zentra Henley'], [['Shoes', 'Sneakers'], 'Zentra Running Trainers'], [['Shoes', 'Trainers'], 'Zentra Sneaker'],
  [['Clothing', 'Polos'], "Zentra Men's Long Sleeve Polo Shirts Casual Collared Shirt"], [['Clothing', 'T-Shirts'], "Zentra Men's Henley Shirts Long Sleeve Button T-Shirt Casual"],
  [['Furniture', 'Sofas'], 'Zentra 3 Seater Couch'], [['Furniture', 'Beds'], 'Zentra Wooden Bed Frame'], [['Furniture', 'Bed Frames'], 'Zentra Bed']
];
const SIBLING = [
  [['Clothing', 'T-Shirts'], 'Zentra Men Polo Shirt'], [['Clothing', 'Henley Shirts'], 'Zentra Cotton T-Shirt'], [['Clothing', 'Shirts'], 'Zentra Polo T-Shirt'],
  [['Shoes', 'Shoes'], 'Zentra Sandals'], [['Furniture', 'Chairs'], 'Zentra Bar Stool']
];
const CONFLICT = [
  [['Furniture', 'Chairs'], 'Zentra Dining Table'], [['Furniture', 'Sofas'], 'Zentra Wooden Bed'], [['Clothing', 'Shirts'], 'Zentra Cargo Trousers'], [['Shoes'], 'Zentra Wardrobe']
];
for (const host of HOSTS) {
  SAME.forEach(([crumb, title]) => test(`product class same: ${crumb.at(-1)} vs ${title} (${host})`, () => {
    const f = run(host, crumb, title);
    assert.ok(!f || f.tier === 'consistent', `${f && f.tier}`);
  }));
  SIBLING.forEach(([crumb, title]) => test(`product class sibling is a Low note: ${crumb.at(-1)} vs ${title} (${host})`, () => {
    const f = run(host, crumb, title);
    assert.equal(f.tier, 'note');
    assert.equal(f.risk, 'low');
  }));
  CONFLICT.forEach(([crumb, title]) => test(`product class conflict is High: ${crumb.at(-1)} vs ${title} (${host})`, () => {
    const f = run(host, crumb, title);
    assert.equal(f.tier, 'inconsistent');
    assert.equal(f.risk, 'high');
  }));
}
