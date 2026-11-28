import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { summarize, badgeFor, sortFindings } from '../src/engine.mjs';
import { RISK } from '../src/risk.mjs';
import { CHECKS } from '../src/checks/index.mjs';
import { ROOT } from './helpers.mjs';

const mk = (attr, tier) => ({ attr, tier, risk: RISK[attr], headline: `${tier} ${attr}`, details: [], evidence: [], cautions: [], rule: { id: attr, title: attr, text: '' }, reason: tier === 'unchecked' ? 'no-data' : null });

test('badge: one tier names the tier once, pluralised by the last group', () => {
  assert.equal(badgeFor([mk('fit-class', 'inconsistent'), mk('material', 'inconsistent'), mk('pack', 'inconsistent')]), '1 high-risk, 2 medium-risk inconsistencies');
  assert.equal(badgeFor([mk('pattern', 'note'), mk('sleeve', 'note')]), '2 low-risk notes');
  assert.equal(badgeFor([mk('fit-class', 'inconsistent'), mk('gender-age', 'inconsistent'), mk('dimensions', 'inconsistent')]), '3 high-risk inconsistencies');
  assert.equal(badgeFor([mk('fit-class', 'inconsistent')]), '1 high-risk inconsistency');
  assert.equal(badgeFor([mk('care', 'note')]), '1 low-risk note');
});
test('badge: mixed tiers carry their own tier word', () => {
  assert.equal(badgeFor([mk('fit-class', 'inconsistent'), mk('colour', 'note')]), '1 high-risk inconsistency, 1 medium-risk note');
  assert.equal(badgeFor([mk('fit-class', 'note'), mk('gender-age', 'inconsistent'), mk('colour', 'note')]), '1 high-risk inconsistency, 1 high-risk note, 1 medium-risk note');
});
test('Case A: Low findings leave the badge and go to the collapsed group', () => {
  const s = summarize([mk('pattern', 'inconsistent'), mk('fit-class', 'inconsistent'), mk('material', 'note'), mk('pack', 'inconsistent'), mk('size-chart', 'consistent'), mk('warranty', 'unchecked')]);
  assert.equal(s.case, 'A');
  assert.equal(s.badge, '1 high-risk inconsistency, 1 medium-risk inconsistency, 1 medium-risk note');
  assert.deepEqual(s.hm.map((f) => f.attr), ['fit-class', 'pack', 'material']);
  assert.deepEqual(s.low.map((f) => f.attr), ['pattern']);
  assert.equal(s.ok.length, 1);
  assert.equal(s.nc.length, 1);
  assert.equal(s.top, 'high');
});
test('Case B: only Low findings show in the badge', () => {
  const s = summarize([mk('pattern', 'note'), mk('sleeve', 'note'), mk('fit-class', 'consistent')]);
  assert.equal(s.case, 'B');
  assert.equal(s.badge, '2 low-risk notes');
  assert.equal(s.top, 'low');
  assert.deepEqual(s.shown.map((f) => f.attr), ['pattern', 'sleeve']);
});
test('Case C and D', () => {
  const c = summarize([mk('fit-class', 'consistent'), mk('gender-age', 'consistent'), mk('colour', 'consistent'), mk('pack', 'consistent'), mk('material', 'consistent'), mk('care', 'unchecked')]);
  assert.equal(c.case, 'C');
  assert.equal(c.badge, '\u2713 5 attributes consistent');
  assert.equal(c.top, 'pass');
  assert.equal(summarize([mk('fit-class', 'consistent')]).badge, '\u2713 1 attribute consistent');
  const d = summarize([mk('fit-class', 'unchecked')]);
  assert.equal(d.case, 'D');
  assert.equal(d.badge, 'Nothing checkable');
  assert.equal(summarize([]).badge, 'Nothing checkable');
});
test('ordering: risk, then tier, then check order', () => {
  const sorted = sortFindings([mk('pattern', 'inconsistent'), mk('colour', 'note'), mk('pack', 'inconsistent'), mk('gender-age', 'note'), mk('fit-class', 'inconsistent')]);
  assert.deepEqual(sorted.map((f) => f.attr), ['fit-class', 'gender-age', 'pack', 'colour', 'pattern']);
});
test('every check has a risk and none sets risk itself', () => {
  for (const c of CHECKS) assert.ok(RISK[c.attr], c.attr);
  assert.equal(new Set(CHECKS.map((c) => c.attr)).size, 24);
});
test('the risk table matches docs/CHECKS.md', () => {
  const doc = readFileSync(join(ROOT, 'docs/CHECKS.md'), 'utf8');
  const rows = [...doc.matchAll(/^\|\s*`([a-z-]+)`\s*\|\s*(High|Medium|Low)\s*\|/gm)];
  const fromDoc = Object.fromEntries(rows.map((m) => [m[1], m[2].toLowerCase()]));
  assert.deepEqual(fromDoc, RISK);
});
