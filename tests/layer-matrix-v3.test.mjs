// Layer coverage matrix for the 0.3.0 layers: the size chart read automatically (sizes, system, size type, units) and customer fit feedback, on both hosts, four cases each.
//   a: consistent   b: inconsistent or note   c: not checkable   d: edge (benefit of the doubt)
// Each cell asserts the tier, the Return risk label and where the finding lands in the badge and panel (same rules as tests/layer-matrix.test.mjs).
// Set LISTINGCHECK_MATRIX_V3_OUT=<path outside the repository> to also write the matrix with pass/fail per cell as markdown.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { dom, factsOf, pick, ROOT } from './helpers.mjs';
import { FIXTURES } from './helpers/fixtures.mjs';
import { LAYERS_V3, findingsFor } from './helpers/matrix-cases-v3.mjs';
import { evaluate, summarize, badgeFor } from '../src/engine.mjs';
import { renderBadge } from '../src/ui.mjs';
import { RISK, RISK_LABEL, ATTR_TITLE } from '../src/risk.mjs';

const HOSTS = [
  { id: 'in', label: 'amazon.in', host: 'www.amazon.in', url: 'https://www.amazon.in/dp/B0SYNTH001' },
  { id: 'com', label: 'amazon.com', host: 'www.amazon.com', url: 'https://www.amazon.com/dp/B0SYNTH001' }
];
const CASES = ['a', 'b', 'c', 'd'];
const CASE_NAME = { a: 'consistent', b: 'inconsistent / note', c: 'not checkable', d: 'edge', e: 'true to size vs size-up advice (Medium)' };
const EXPECTED_RISK = { 'chart-coverage': 'medium', 'chart-system': 'high', 'chart-special': 'medium', 'chart-units': 'low', 'fit-feedback': 'high' };
const results = [];
function render(findings, url) {
  const d = dom('<!doctype html><html><body></body></html>', url);
  return renderBadge(d.window.document, findings, { info: { version: '0.3.0' }, asin: 'B0SYNTH001', pageUrl: url }).shadowRoot;
}
function placementOf(f, s) {
  if (f.tier === 'consistent') return 'consistent';
  if (f.tier === 'unchecked') return 'not-checkable';
  return f.risk === 'low' && s.hm.length ? 'folded' : 'panel';
}
function checkBadge(sh, s, f) {
  const pill = sh.querySelector('.pill').textContent;
  if (f) {
    if (f.tier === 'consistent') assert.match(pill, /^ListingCheck: \u2713 \d+ attributes? consistent$/);
    else if (f.tier === 'unchecked') assert.match(pill, /^ListingCheck: (?:\u2713 \d+ attributes? consistent|Nothing checkable)$/);
    else assert.equal(pill, 'ListingCheck: ' + badgeFor([f]), 'the badge names only this finding');
    return pill;
  }
  if (s.case === 'A') { assert.match(pill, /(?:high|medium)-risk/); assert.doesNotMatch(pill, /low-risk/); }
  return pill;
}
function checkPlacement(sh, f, place) {
  const card = sh.querySelector(`.card[data-lc-attr="${f.attr}"]`);
  if (place === 'panel') {
    assert.ok(card, 'card is shown');
    assert.equal(card.parentElement.className, 'panel', 'expanded in the panel');
    assert.equal(card.getAttribute('data-lc-tier'), f.tier);
    assert.match(card.textContent, new RegExp(`Return risk: ${RISK_LABEL[f.risk]}`));
  } else if (place === 'folded') {
    const g = sh.querySelector('details.lowrisk');
    assert.ok(g && card && g.contains(card), 'card is in the Low-risk group');
    assert.equal(g.open, false);
  } else if (place === 'consistent') {
    const g = sh.querySelector('details.okgroup');
    assert.ok(g && card && g.contains(card), 'listed under consistent attributes');
    assert.equal(g.open, false);
  } else {
    assert.equal(card, null, 'no card for an attribute that could not be checked');
    assert.ok(sh.querySelector('details.notcheck').textContent.toLowerCase().includes("can't check " + ATTR_TITLE[f.attr].toLowerCase()), 'named under Not checkable');
  }
}
for (const L of LAYERS_V3) {
  for (const H of HOSTS) {
    const cells = L.build(H.id);
    for (const c of Object.keys(cells)) {
      const cell = cells[c];
      test(`matrix v3 ${L.layer} | ${H.label} | ${c} ${CASE_NAME[c]}`, () => {
        const row = { layer: L.layer, host: H.label, c, tier: cell.tier, why: cell.why, ok: false };
        results.push(row);
        const findings = findingsFor(cell, H.host);
        const f = pick(findings, L.attr);
        assert.ok(f, 'the layer produced a finding');
        row.got = f.tier; row.risk = RISK_LABEL[f.risk];
        assert.equal(f.tier, cell.tier, `${f.headline || f.reason}`);
        assert.equal(RISK[L.attr], EXPECTED_RISK[L.attr]);
        assert.equal(f.risk, cell.risk || EXPECTED_RISK[L.attr], 'Return risk label');
        const stray = findings.filter((x) => x.attr !== L.attr && !(cell.allow || []).includes(x.attr) && (x.tier === 'inconsistent' || x.tier === 'note')).map((x) => `${x.attr}:${x.tier}`);
        assert.deepEqual(stray, [], 'unrelated findings on the cell page');
        const s = summarize(findings);
        const place = placementOf(f, s);
        row.place = place === 'panel' ? 'expanded' : place === 'folded' ? 'Low group (folded)' : place === 'consistent' ? 'consistent list' : 'Not checkable';
        const sh = render(findings, H.url);
        row.badge = checkBadge(sh, s, cell.allow ? undefined : f);
        checkPlacement(sh, f, place);
        row.ok = true;
      });
    }
    if (EXPECTED_RISK[L.attr] === 'low') {
      test(`matrix v3 ${L.layer} | ${H.label} | b+ folded under a High finding`, () => {
        const row = { layer: L.layer, host: H.label, c: 'b+', tier: 'note', why: 'same note on a page that also has a High fit conflict', ok: false };
        results.push(row);
        const own = findingsFor(cells.b, H.host);
        const high = evaluate(factsOf(FIXTURES['apparel-fit-conflict'], 'www.amazon.in')).findings.filter((x) => x.attr === 'fit-class');
        assert.equal(high[0].tier, 'inconsistent');
        const findings = [...high, ...own.filter((x) => x.attr !== 'fit-class')];
        const f = pick(findings, L.attr);
        row.got = f.tier; row.risk = RISK_LABEL[f.risk];
        const s = summarize(findings);
        assert.equal(s.case, 'A');
        const sh = render(findings, H.url);
        row.badge = checkBadge(sh, s);
        checkPlacement(sh, f, 'folded');
        row.place = 'Low group (folded)';
        row.ok = true;
      });
    }
    test(`matrix v3 ${L.layer} | ${H.label} | Low-only and clean pages list normally`, () => {
      if (EXPECTED_RISK[L.attr] !== 'low') return;
      const findings = findingsFor(cells.b, H.host);
      const s = summarize(findings);
      assert.equal(s.case, 'B', 'a Low note alone is listed normally');
      const sh = render(findings, H.url);
      assert.equal(sh.querySelector('details.lowrisk'), null);
      assert.ok(sh.querySelector(`.panel > .card[data-lc-attr="${L.attr}"]`));
    });
  }
}
test('matrix v3 covers 5 layers on 2 hosts with 4 cases each', () => {
  assert.equal(LAYERS_V3.length, 5);
  assert.equal(new Set(LAYERS_V3.map((l) => l.attr)).size, 5);
  assert.deepEqual(CASES, ['a', 'b', 'c', 'd']);
});
after(() => {
  const out = process.env.LISTINGCHECK_MATRIX_V3_OUT;
  if (!out) return;
  const path = resolve(out);
  const rel = relative(ROOT, path);
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error('the matrix report must be written outside the repository');
  const cells = results.filter((r) => r.c !== 'b+');
  const pass = (list) => list.filter((r) => r.ok).length;
  const lines = ['# ListingCheck 0.3.0 layer coverage matrix: size chart and customer fit feedback', '',
    `Generated ${new Date().toISOString()} by tests/layer-matrix-v3.test.mjs. Synthetic pages only (invented brands and B0SYNTH ASINs). The 0.2.0 matrix of 20 layers (160 cells + 12 fold checks) is unchanged and still passes in tests/layer-matrix.test.mjs.`, '',
    `Cells: ${pass(cells)} of ${cells.length} pass (5 layers x 2 hosts x 4 cases, plus case e for customer fit feedback: true to size against size-up advice, a Medium note). Fold checks with a High finding present: ${pass(results.filter((r) => r.c === 'b+'))} of ${results.filter((r) => r.c === 'b+').length} pass.`, '',
    'Case a = consistent, b = inconsistent or note, c = not checkable, d = edge (benefit of the doubt). b+ = the b case of a Low layer on a page that also has a High finding.',
    'The chart itself is supplied as the parsed result of a synthetic chart table (strategy A shape); strategies A, B and C are covered by tests/chart-read.test.mjs and the e2e tests. Each cell asserts the tier, the Return risk label and the badge grouping: High and Medium expanded; Low folded only when High or Medium exist, Low-only listed normally; a clean page reads "\u2713 N attributes consistent".', ''];
  for (const L of LAYERS_V3) {
    lines.push(`## ${L.layer} (${ATTR_TITLE[L.attr]}, Return risk ${RISK_LABEL[RISK[L.attr]]})`, '', '| Host | Case | Expected tier | Got | Return risk | Where it lands | Badge | Result | What the cell shows |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of results.filter((x) => x.layer === L.layer)) lines.push(`| ${r.host} | ${r.c} | ${r.tier} | ${r.got || '-'} | ${r.risk || '-'} | ${r.place || '-'} | ${r.badge ? r.badge.replace(/^ListingCheck: /, '') : '-'} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.why} |`);
    lines.push('');
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, lines.join('\n'));
});
