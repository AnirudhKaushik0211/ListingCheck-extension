// Layer coverage matrix: every check layer, on amazon.in and amazon.com, four synthetic cases each (see tests/helpers/matrix-cases.mjs).
// Each cell asserts the tier, the Return risk label and where the finding lands in the badge and panel.
// Set LISTINGCHECK_MATRIX_OUT=<path outside the repository> to also write the matrix with pass/fail per cell as markdown.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { dom, findingsOf, pick, ROOT } from './helpers.mjs';
import { FIXTURES } from './helpers/fixtures.mjs';
import { LAYERS, CASES, HOSTS } from './helpers/matrix-cases.mjs';
import { renderBadge } from '../src/ui.mjs';
import { summarize, badgeFor } from '../src/engine.mjs';
import { RISK, RISK_LABEL, ATTR_TITLE } from '../src/risk.mjs';
const EXPECTED_RISK = {
  'fit-class': 'high', 'size-type': 'high', 'size-system': 'high', 'size-title': 'high', 'size-advice': 'high', 'size-chart': 'high', 'gender-age': 'high', dimensions: 'high', 'product-class': 'high', electrical: 'high',
  colour: 'medium', material: 'medium', pack: 'medium', compat: 'medium', care: 'low', warranty: 'low', pattern: 'low', sleeve: 'low', closure: 'low', assembly: 'low'
};
const results = [];
const CASE_NAME = { a: 'consistent', b: 'inconsistent', c: 'not checkable', d: 'benefit of the doubt' };
function render(findings, url) {
  const d = dom('<!doctype html><html><body></body></html>', url);
  const host = renderBadge(d.window.document, findings, { info: { version: '0.2.0' }, asin: 'B0SYNTH001', pageUrl: url });
  return host.shadowRoot;
}
/** Where the finding must land: 'panel' (expanded), 'folded' (Low group while High or Medium exist), 'consistent' or 'not-checkable'. */
function placementOf(f, s) {
  if (f.tier === 'consistent') return 'consistent';
  if (f.tier === 'unchecked') return 'not-checkable';
  return f.risk === 'low' && s.hm.length ? 'folded' : 'panel';
}
function checkBadge(sh, s, f) {
  const pill = sh.querySelector('.pill').textContent;
  if (f) { // strict: the page carries only this layer's finding, so the pill is fully determined by it
    if (f.tier === 'consistent') assert.match(pill, /^ListingCheck: \u2713 \d+ attributes? consistent$/);
    else if (f.tier === 'unchecked') assert.match(pill, /^ListingCheck: (?:\u2713 \d+ attributes? consistent|Nothing checkable)$/);
    else assert.equal(pill, 'ListingCheck: ' + badgeFor([f]), 'the badge names only this finding');
    return pill;
  }
  if (s.case === 'A') {
    assert.match(pill, /(?:high|medium)-risk/);
    assert.doesNotMatch(pill, /low-risk/, 'Low findings are not counted while High or Medium exist');
  } else if (s.case === 'B') {
    assert.match(pill, /^ListingCheck: \d+ low-risk (?:inconsistenc(?:y|ies)|notes?)/);
    assert.equal(sh.querySelector('details.lowrisk'), null, 'Low-only findings are listed normally');
  } else if (s.case === 'C') assert.match(pill, /^ListingCheck: \u2713 \d+ attributes? consistent$/);
  else assert.equal(pill, 'ListingCheck: Nothing checkable');
  return pill;
}
function checkPlacement(sh, L, f, place) {
  const card = sh.querySelector(`.card[data-lc-attr="${f.attr}"]`);
  if (place === 'panel') {
    assert.ok(card, 'card is shown');
    assert.equal(card.parentElement.className, 'panel', 'expanded in the panel, not inside a group');
    assert.equal(card.getAttribute('data-lc-tier'), f.tier);
    assert.match(card.textContent, new RegExp(`Return risk: ${RISK_LABEL[f.risk]}`));
  } else if (place === 'folded') {
    const g = sh.querySelector('details.lowrisk');
    assert.ok(g && card && g.contains(card), 'card is in the Low-risk group');
    assert.equal(g.open, false, 'the Low-risk group is collapsed');
    assert.match(card.textContent, /Return risk: Low/);
  } else if (place === 'consistent') {
    const g = sh.querySelector('details.okgroup');
    assert.ok(g && card && g.contains(card), 'listed under consistent attributes');
    assert.equal(g.open, false);
  } else {
    assert.equal(card, null, 'no card for an attribute that could not be checked');
    assert.ok(sh.querySelector('details.notcheck').textContent.toLowerCase().includes("can't check " + ATTR_TITLE[f.attr].toLowerCase()), 'named under Not checkable');
  }
}
for (const L of LAYERS) {
  for (const H of HOSTS) {
    const cells = L.build(H.id);
    // Cases past d are layer-specific extensions (0.3.2: title zones for Colour name, range mentions for Fit).
    for (const c of [...CASES, ...Object.keys(cells).filter((k) => !CASES.includes(k))]) {
      const cell = cells[c];
      test(`matrix ${L.layer} | ${H.label} | ${c} ${CASE_NAME[c] || cell.why}`, () => {
        const row = { layer: L.layer, host: H.label, c, tier: cell.tier, why: cell.why, ok: false };
        results.push(row);
        const findings = findingsOf(cell.o, cell.photo, H.host);
        const f = pick(findings, L.attr);
        assert.ok(f, 'the layer produced a finding');
        row.got = f.tier; row.risk = RISK_LABEL[f.risk];
        assert.equal(f.tier, cell.tier, `${f.headline || f.reason}`);
        assert.equal(RISK[L.attr], EXPECTED_RISK[L.attr]);
        assert.equal(f.risk, EXPECTED_RISK[L.attr], 'Return risk label');
        // Stray-finding guard: no other layer may be inconsistent or noted on a cell page (the Colour name and Photo colour layers share one attribute).
        const stray = findings.filter((x) => x.attr !== L.attr && (x.tier === 'inconsistent' || x.tier === 'note')).map((x) => `${x.attr}:${x.tier}`);
        assert.deepEqual(stray, [], 'unrelated findings on the cell page');
        const s = summarize(findings);
        const place = placementOf(f, s);
        row.place = place === 'panel' ? 'expanded' : place === 'folded' ? 'Low group (folded)' : place === 'consistent' ? 'consistent list' : 'Not checkable';
        const sh = render(findings, H.url);
        row.badge = checkBadge(sh, s, f);
        checkPlacement(sh, L, f, place);
        row.ok = true;
      });
    }
    // Low-risk layers: an inconsistency stays out of the badge and is folded when a High finding exists on the page.
    if (EXPECTED_RISK[L.attr] === 'low') {
      test(`matrix ${L.layer} | ${H.label} | b+ folded under a High finding`, () => {
        const row = { layer: L.layer, host: H.label, c: 'b+', tier: 'inconsistent', why: 'same inconsistency on a page that also has a High fit conflict', ok: false };
        results.push(row);
        const own = findingsOf(cells.b.o, cells.b.photo, H.host);
        const high = findingsOf(FIXTURES['apparel-fit-conflict'], null, 'www.amazon.in').filter((x) => x.attr === 'fit-class');
        assert.equal(high[0].tier, 'inconsistent');
        const findings = [...high, ...own.filter((x) => x.attr !== 'fit-class')];
        const f = pick(findings, L.attr);
        row.got = f.tier; row.risk = RISK_LABEL[f.risk];
        const s = summarize(findings);
        assert.equal(s.case, 'A');
        const sh = render(findings, H.url);
        row.badge = checkBadge(sh, s);
        checkPlacement(sh, L, f, 'folded');
        row.place = 'Low group (folded)';
        row.ok = true;
      });
    }
  }
}
test('matrix covers 21 layers on 2 hosts with 4 cases each', () => {
  assert.equal(LAYERS.length, 21);
  assert.equal(HOSTS.length, 2);
  assert.deepEqual(CASES, ['a', 'b', 'c', 'd']);
  assert.deepEqual([...new Set(LAYERS.map((l) => l.attr))].sort(), [...new Set(Object.keys(EXPECTED_RISK))].sort());
});
after(() => {
  const out = process.env.LISTINGCHECK_MATRIX_OUT;
  if (!out) return;
  const path = resolve(out);
  const rel = relative(ROOT, path);
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error('the matrix report must be written outside the repository');
  const cells = results.filter((r) => r.c !== 'b+');
  const pass = (list) => list.filter((r) => r.ok).length;
  const lines = ['# ListingCheck 0.2.0 layer coverage matrix', '',
    `Generated ${new Date().toISOString()} by tests/layer-matrix.test.mjs. Synthetic pages only (invented brands and B0SYNTH ASINs).`, '',
    `Cells: ${pass(cells)} of ${cells.length} pass (20 layers x 2 hosts x 4 cases). Fold checks with a High finding present: ${pass(results.filter((r) => r.c === 'b+'))} of ${results.filter((r) => r.c === 'b+').length} pass.`, '',
    'Case a = consistent, b = inconsistent, c = not checkable (one source or no data), d = benefit of the doubt (synonym, unit conversion within tolerance, sibling class, multi-colour, accessory head noun, Unit Count pieces, negation). b+ = the b case on a page that also has a High finding.',
    'Each cell asserts the tier, the Return risk label and the badge grouping: High and Medium expanded; Low folded only when High or Medium exist, Low-only listed normally; a clean page reads "\u2713 N attributes consistent".', ''];
  for (const L of LAYERS) {
    lines.push(`## ${L.layer} (${ATTR_TITLE[L.attr]}, Return risk ${RISK_LABEL[RISK[L.attr]]})`, '', '| Host | Case | Expected tier | Got | Return risk | Where it lands | Badge | Result | What the cell shows |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of results.filter((x) => x.layer === L.layer)) lines.push(`| ${r.host} | ${r.c} | ${r.tier} | ${r.got || '-'} | ${r.risk || '-'} | ${r.place || '-'} | ${r.badge ? r.badge.replace(/^ListingCheck: /, '') : '-'} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.why} |`);
    lines.push('');
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, lines.join('\n'));
});
