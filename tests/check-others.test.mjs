import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOf, findingsOf } from './helpers.mjs';

const APP = ['Clothing & Accessories', 'Men', 'Shirts'];
const SHOE = ['Shoes & Handbags', 'Shoes', "Men's Shoes"];
const FURN = ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Sofas'];
const ELEC = ['Electronics', 'Mobile Accessories', 'Chargers'];
const KITCH = ['Home & Kitchen', 'Kitchen & Dining', 'Mixer Grinders'];

// ---------- assembly ----------
const a = (o) => checkOf('assembly', { breadcrumb: FURN, ...o });
test('assembly: no assembly required against self assembly is an apparent inconsistency', () => {
  const f = a({ title: 'Zentra Sofa', bullets: ['No assembly required, comes ready to use'], description: 'This sofa is easy to assemble in minutes with the tools included.' });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'low');
  assert.equal(a({ title: 'Zentra Sofa', rows: [['Assembly required', 'Yes']], bullets: ['Self assembly with a simple guide'] }).tier, 'consistent');
  assert.equal(a({ title: 'Zentra Sofa', rows: [['Assembly required', 'No']], bullets: ['Easy to assemble'] }).tier, 'inconsistent');
});
test('assembly: not pre-assembled reads as required; installation service is compatible with required', () => {
  assert.equal(a({ title: 'Zentra Sofa', rows: [['Assembly required', 'Yes']], bullets: ['Not pre-assembled'] }).tier, 'consistent');
  assert.equal(a({ title: 'Zentra Sofa', rows: [['Assembly required', 'Yes']], bullets: ['Free installation by the company technician'] }).tier, 'consistent');
  assert.equal(a({ title: 'Zentra Sofa', rows: [['Assembly required', 'No']], bullets: ['Free installation by the seller'] }).tier, 'note');
});

// ---------- care ----------
const c = (o) => checkOf('care', { breadcrumb: APP, ...o });
test('care: hand wash only against machine wash is an apparent inconsistency', () => {
  assert.equal(c({ title: 'Zentra Shirt', rows: [['Care instructions', 'Hand Wash Only']], bullets: ['Machine washable for easy care'] }).tier, 'inconsistent');
  assert.equal(c({ title: 'Zentra Shirt', rows: [['Care instructions', 'Machine Wash']], bullets: ['Do not machine wash'] }).tier, 'inconsistent');
});
test('care: different allowed methods without only are a note; same methods are consistent', () => {
  assert.equal(c({ title: 'Zentra Shirt', rows: [['Care instructions', 'Hand Wash']], bullets: ['Machine washable'] }).tier, 'note');
  assert.equal(c({ title: 'Zentra Shirt', rows: [['Care instructions', 'Machine Wash']], bullets: ['Machine washable'] }).tier, 'consistent');
  assert.equal(c({ title: 'Zentra Shirt', rows: [['Care instructions', 'Machine Wash or Hand Wash']], bullets: ['Hand wash recommended'] }).tier, 'consistent');
});

// ---------- compat ----------
const e = (o) => checkOf('compat', { breadcrumb: ELEC, ...o });
test('compat: a title model missing from the compatible devices row is an apparent inconsistency', () => {
  const f = e({ title: 'Zentra Case for iPhone 15 Pro', rows: [['Compatible devices', 'iPhone 13, iPhone 14']] });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'medium');
});
test('compat: covered, universal, unrelated brand and slash lists', () => {
  assert.equal(e({ title: 'Zentra Case for iPhone 14 Pro', rows: [['Compatible devices', 'iPhone 13, iPhone 14 Pro']] }).tier, 'consistent');
  assert.equal(e({ title: 'Zentra Case for iPhone 15', rows: [['Compatible devices', 'Universal']] }).tier, 'consistent');
  assert.equal(e({ title: 'Zentra Case for iPhone 15', rows: [['Compatible devices', 'Samsung Galaxy S23']] }).tier, 'note');
  assert.equal(e({ title: 'Zentra Case for iPhone 14', rows: [['Compatible devices', 'iPhone 13/14/15']] }).tier, 'consistent');
});
test('compat: connector types that differ conflict', () => {
  assert.equal(e({ title: 'Zentra Lightning Cable for iPhone 14', rows: [['Compatible devices', 'iPhone 14'], ['Compatible with', 'USB-C devices']] }).tier, 'inconsistent');
});

// ---------- electrical ----------
const el = (o) => checkOf('electrical', { breadcrumb: ELEC, ...o });
test('electrical: wattage and voltage differences, kinds are not mixed', () => {
  const f = el({ title: 'Zentra Mixer 1500W', rows: [['Wattage', '1200 Watts']] });
  assert.equal(f.tier, 'inconsistent');
  assert.equal(f.risk, 'high');
  assert.equal(el({ title: 'Zentra Charger 1500W', rows: [['Wattage', '1500 Watts']] }).tier, 'consistent');
  assert.equal(el({ title: 'Zentra Heater', rows: [['Voltage', '110 Volts']], bullets: ['Works on 220-240V mains'] }).tier, 'inconsistent');
  assert.equal(el({ title: 'Zentra Heater', rows: [['Voltage', '230 Volts']], bullets: ['Works on 100-240V mains'] }).tier, 'consistent');
});
test('electrical: a 20W fast charger against input power 100W is not compared', () => {
  const f = el({ title: 'Zentra 20W Fast Charger', rows: [['Power consumption', '100 Watts']] });
  assert.notEqual(f.tier, 'inconsistent');
});
test('electrical: plug classes conflict', () => {
  assert.equal(el({ title: 'Zentra 2 Pin Plug Toaster', rows: [['Plug type', '3 Pin']] }).tier, 'inconsistent');
});

// ---------- warranty ----------
const w = (o) => checkOf('warranty', { breadcrumb: ELEC, ...o });
test('warranty: 1 year against 2 years is an apparent inconsistency; extended and part warranties are ignored', () => {
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', '1 Year Manufacturer Warranty']], bullets: ['2 year warranty'] }).tier, 'inconsistent');
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', '1 Year']], bullets: ['1 year warranty'] }).tier, 'consistent');
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', '1 Year']], bullets: ['Extended warranty of 3 years available'] }).tier, 'unchecked');
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', '1 Year']], bullets: ['6 months warranty on the battery'] }).tier, 'unchecked');
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', '12 Months']], bullets: ['1 year warranty'] }).tier, 'consistent');
  assert.equal(w({ title: 'Zentra Charger', rows: [['Warranty', 'Lifetime']], bullets: ['no warranty'] }).tier, 'inconsistent');
});

// ---------- sleeve, closure, pattern ----------
const s = (o) => checkOf('sleeve', { breadcrumb: APP, ...o });
test('sleeve: full against half conflicts, three quarter is a note, vague row is a note', () => {
  assert.equal(s({ title: 'Zentra Full Sleeve Shirt', rows: [['Sleeve type', 'Short Sleeve']] }).tier, 'inconsistent');
  assert.equal(s({ title: 'Zentra 3/4 Sleeve Shirt', rows: [['Sleeve type', 'Long Sleeve']] }).tier, 'note');
  assert.equal(s({ title: 'Zentra Half Sleeve Shirt', rows: [['Sleeve type', 'Regular Sleeve']] }).tier, 'note');
  assert.equal(s({ title: 'Zentra Sleeveless Shirt', rows: [['Sleeve type', 'Sleeveless']] }).tier, 'consistent');
  assert.equal(s({ title: 'Zentra Short Sleeve Shirt', rows: [['Sleeve type', 'Short Sleeve']], bullets: ['Looks like a long sleeve shirt when rolled'] }).tier, 'consistent');
});
const cl = (o) => checkOf('closure', { breadcrumb: SHOE, ...o });
test('closure: lace-up against slip-on conflicts; zip with button is a note; a row against a closure phrase conflicts', () => {
  assert.equal(cl({ title: 'Zentra Lace-up Shoes', rows: [['Closure type', 'Slip On']] }).tier, 'inconsistent');
  assert.equal(cl({ title: 'Zentra Jacket, Zip Up', rows: [['Closure type', 'Button']] }).tier, 'note');
  assert.equal(cl({ title: 'Zentra Shoes', rows: [['Closure type', 'Lace Up']], bullets: ['Durable laces included, no laces needed for kids'] }).tier, 'unchecked');
  assert.equal(cl({ title: 'Zentra Lace-up Shoes', rows: [['Closure type', 'Lace Up']] }).tier, 'consistent');
  assert.equal(cl({ title: 'Zentra Shoes', rows: [['Closure type', 'Buckle']], bullets: ['Velcro closure for a snug fit'] }).tier, 'inconsistent');
});
const pa = (o) => checkOf('pattern', { breadcrumb: APP, ...o });
test('pattern: solid against striped conflicts; guards for solid wood, contrast stripes and check verbs', () => {
  assert.equal(pa({ title: 'Zentra Solid Shirt', rows: [['Pattern', 'Striped']] }).tier, 'inconsistent');
  assert.equal(pa({ title: 'Zentra Checked Shirt', rows: [['Pattern', 'Striped']] }).tier, 'note');
  assert.equal(pa({ title: 'Zentra Printed Shirt', rows: [['Pattern', 'Floral']] }).tier, 'consistent');
  assert.equal(pa({ title: 'Zentra Solid Polo T-shirt', rows: [['Pattern', 'Solid']], bullets: ['Solid polo with contrast stripes on collar'] }).tier, 'consistent');
  assert.equal(pa({ title: 'Zentra Shirt', rows: [['Pattern', 'Solid']], bullets: ['Please check the size chart before ordering'] }).tier, 'unchecked');
  assert.equal(pa({ title: 'Zentra Shirt', rows: [['Pattern', 'Solid']], bullets: ['Solid wood buttons'] }).tier, 'unchecked');
});

test('category scoping: furniture has no apparel checks and apparel has no furniture checks', () => {
  const furn = findingsOf({ breadcrumb: FURN, title: 'Zentra 3 Seater Sofa', bullets: ['Regular fit seat', 'Full sleeve cover', 'Runs small'], rows: [['Fit type', 'Slim']] }).map((f) => f.attr);
  for (const x of ['fit-class', 'size-type', 'size-advice', 'sleeve', 'closure', 'gender-age', 'compat']) assert.ok(!furn.includes(x), x);
  assert.ok(furn.includes('dimensions') && furn.includes('assembly'));
  const app = findingsOf({ breadcrumb: APP, title: 'Zentra Shirt' }).map((f) => f.attr);
  for (const x of ['dimensions', 'assembly', 'compat', 'electrical']) assert.ok(!app.includes(x), x);
  assert.ok(app.includes('fit-class') && app.includes('sleeve'));
  const shoe = findingsOf({ breadcrumb: SHOE, title: 'Zentra Shoes' }).map((f) => f.attr);
  assert.ok(!shoe.includes('sleeve') && shoe.includes('closure'));
  const kitchen = findingsOf({ breadcrumb: KITCH, title: 'Zentra Mixer' }).map((f) => f.attr);
  assert.ok(kitchen.includes('electrical') && !kitchen.includes('assembly'));
});
