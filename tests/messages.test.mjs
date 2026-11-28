// Snapshot of the card message every layer shows (owner-approved "X vs Y" format, 0.3.0), for each layer-matrix cell on both hosts.
// The snapshot lives in tests/snapshots/messages.json. After an intended wording change run:  LISTINGCHECK_UPDATE_SNAPSHOTS=1 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, findingsOf, pick, dom } from './helpers.mjs';
import { LAYERS, CASES, HOSTS } from './helpers/matrix-cases.mjs';
import { LAYERS_V3, findingsFor } from './helpers/matrix-cases-v3.mjs';
import { messageOf } from '../src/message.mjs';
import { ncText, renderBadge } from '../src/ui.mjs';

const SNAP = join(ROOT, 'tests', 'snapshots', 'messages.json');
const lineOf = (f) => {
  if (f.tier === 'unchecked') return { tier: f.tier, risk: f.risk, text: ncText(f) };
  const m = messageOf(f);
  return { tier: f.tier, risk: f.risk, headline: m.headline, why: m.why, caveat: m.caveat };
};
function current() {
  const out = {};
  const hostOf = { in: 'www.amazon.in', com: 'www.amazon.com' };
  for (const L of LAYERS) {
    for (const H of HOSTS) {
      const cells = L.build(H.id);
      for (const c of CASES) {
        const f = pick(findingsOf(cells[c].o, cells[c].photo, H.host), L.attr);
        out[`${L.layer} | ${H.label} | ${c}`] = lineOf(f);
      }
    }
  }
  for (const L of LAYERS_V3) {
    for (const h of ['in', 'com']) {
      const cells = L.build(h);
      for (const c of CASES) out[`${L.layer} | amazon.${h} | ${c}`] = lineOf(pick(findingsFor(cells[c], hostOf[h]), L.attr));
    }
  }
  return out;
}
test('every layer message matches the snapshot', () => {
  const now = current();
  if (process.env.LISTINGCHECK_UPDATE_SNAPSHOTS === '1' || !existsSync(SNAP)) {
    mkdirSync(join(ROOT, 'tests', 'snapshots'), { recursive: true });
    writeFileSync(SNAP, JSON.stringify(now, null, 1) + '\n');
  }
  const saved = JSON.parse(readFileSync(SNAP, 'utf8'));
  assert.deepEqual(now, saved);
  assert.equal(Object.keys(saved).length, (LAYERS.length + LAYERS_V3.length) * 2 * 4);
});
test('message format rules hold for every layer', () => {
  for (const [key, m] of Object.entries(current())) {
    if (m.tier === 'unchecked') { assert.match(m.text, /^Can't check [a-z].* \u2014 .+\.$/, key); continue; }
    if (m.tier === 'consistent') { assert.match(m.headline, /^\u2713 [A-Z][^:]*: .+\.$/, key); assert.equal(m.why, '', key); continue; }
    assert.match(m.headline, /^(?:Listing says|Size options offer|Size chart lists|Customers say it) .+ \u2014 but .+\.$/, key);
    assert.ok(m.why && /^[A-Z].+\.$/.test(m.why), key + ': one plain line on returns');
    assert.doesNotMatch(m.headline, /Apparent inconsistency|Note:|may have an explanation|not a listing statement/, key);
    assert.ok(!m.caveat || m.caveat.split('. ').length === 1, key + ': at most one caveat');
  }
});
test('owner examples', () => {
  const f = { attr: 'fit-class', tier: 'inconsistent', evidence: [], say: { a: { v: 'Slim fit', src: 'Bullets' }, b: { v: 'Regular', src: 'Product details: Fit type' } }, cautions: [] };
  assert.equal(messageOf(f).headline, "Listing says 'Slim fit' (Bullets) \u2014 but 'Regular' (Product details: Fit type).");
  assert.equal(messageOf(f).why, 'Buyers may pick the wrong fit.');
  const c = { attr: 'colour', tier: 'inconsistent', evidence: [], say: { a: { v: 'Navy', src: 'Selected colour' }, b: { v: 'Black', src: 'Title' } }, cautions: [] };
  assert.equal(messageOf(c).headline, "Listing says 'Navy' (Selected colour) \u2014 but 'Black' (Title).");
  const s = { attr: 'chart-system', tier: 'inconsistent', evidence: [], say: { a: { v: 'UK 8', src: 'Selected size' }, but: 'the size chart is in US sizes, with no conversion' }, cautions: [] };
  assert.equal(messageOf(s).headline, "Listing says 'UK 8' (Selected size) \u2014 but the size chart is in US sizes, with no conversion.");
  const k = { attr: 'fit-feedback', tier: 'note', evidence: [], say: { text: 'Customers say it runs small (62%) \u2014 but the listing gives no sizing advice' }, cautions: [] };
  assert.deepEqual(messageOf(k), { headline: 'Customers say it runs small (62%) \u2014 but the listing gives no sizing advice.', why: 'Buyers may pick the wrong size.', caveat: 'From customer reviews, not the listing.' });
  const photo = { attr: 'colour', check: 'photo-colour', tier: 'note', evidence: [], say: { a: { v: 'Navy', src: 'Selected colour' }, but: 'the main photo looks mostly red (80%)' }, cautions: ['photo-variant'] };
  assert.equal(messageOf(photo).caveat, 'Read from the main photo; lighting can shift colours.');
  const weak = { attr: 'material', tier: 'inconsistent', evidence: [], say: { a: { v: 'cotton', src: 'Title' }, b: { v: 'polyester', src: 'Description' } }, cautions: ['variant-description'] };
  assert.equal(messageOf(weak).caveat, 'Description and A+ text may cover other variants.');
  const ok = { attr: 'fit-class', tier: 'consistent', evidence: [{ sourceLabel: 'Title' }, { sourceLabel: 'Product details: Fit type' }] };
  assert.equal(messageOf(ok).headline, '\u2713 Fit: consistent across Title and Product details: Fit type.');
  assert.equal(ncText({ attr: 'fit-class', reason: 'one-source' }), "Can't check fit \u2014 only one source states it.");
});
test('the card shows the headline, one why line, at most one caveat and the small risk label; no generic caveat', () => {
  const findings = findingsOf({ breadcrumb: ['Clothing & Accessories', 'Shirts'], title: "Zentra Men's Slim Fit Cotton Shirt", rows: [['Fit type', 'Relaxed']] });
  const d = dom('<!doctype html><body></body>');
  const sh = renderBadge(d.window.document, findings, { info: { version: '0.3.0' }, asin: 'B0SYNTH001', pageUrl: 'https://www.amazon.in/dp/B0SYNTH001' }).shadowRoot;
  const card = sh.querySelector('.card[data-lc-attr="fit-class"]');
  assert.equal(card.querySelector('p.msg').textContent, "Listing says 'Relaxed' (Product details: Fit type) \u2014 but 'Slim Fit' (Title).");
  assert.equal(card.querySelector('p.why').textContent, 'Buyers may pick the wrong fit.');
  assert.equal(card.querySelectorAll('p.caveat').length, 0);
  assert.equal(card.querySelector('.risk').textContent, 'Return risk: High');
  assert.doesNotMatch(card.textContent, /may have an explanation/);
});
