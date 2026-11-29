// Runs the checks that apply to the page category, assigns Return risk, orders and summarises the findings.
// This is the only place that applies category scoping and the only place that sets risk.
import { CHECKS } from './checks/index.mjs';
import { makeCtx, uncheckedFinding, clampPhoto } from './finding.mjs';
import { RISK, RISK_RANK } from './risk.mjs';

const TIER_ORDER = { inconsistent: 0, note: 1 };
const CHECK_INDEX = Object.fromEntries(CHECKS.map((c, i) => [c.attr, i]));

/** facts is a PageFacts. Returns { findings, category }. */
export function evaluate(facts) {
  const category = facts.category || 'other';
  const findings = [];
  let ctx = null;
  try { ctx = makeCtx(facts); } catch (e) { console.debug('[ListingCheck] context failed'); return { findings, category }; }
  for (const check of CHECKS) {
    if (!check.categories.includes(category)) continue;
    let f;
    try {
      f = check.run(facts, ctx);
    } catch (e) {
      console.debug('[ListingCheck] check failed', check.id);
      f = uncheckedFinding(check.attr, 'read-error', { id: check.id, title: check.id, text: '' });
    }
    if (!f) continue;
    f = clampPhoto(f);
    // Product class: sibling classes (a note) are Low risk; only a clear cross-class conflict is High.
    // A description or A+ value that is not phrased about this product can only raise a Low note.
    const risk = f.lowTrust && f.tier === 'note' ? 'low' : check.attr === 'product-class' && f.tier === 'note' ? 'low' : (check.attr === 'fit-feedback' && f.tier === 'note' && f.risk === 'medium' ? 'medium' : RISK[check.attr]);
    findings.push({ ...f, attr: check.attr, risk });
  }
  return { findings, category };
}
const actionable = (f) => f.tier === 'inconsistent' || f.tier === 'note';
export function sortFindings(list) {
  return [...list].sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk] || (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || CHECK_INDEX[a.attr] - CHECK_INDEX[b.attr]);
}
const word = (tier, n) => (tier === 'inconsistent' ? (n === 1 ? 'inconsistency' : 'inconsistencies') : (n === 1 ? 'note' : 'notes'));
/** Badge text for a set of actionable findings (all in one display group). */
export function badgeFor(list) {
  const groups = [];
  for (const risk of ['high', 'medium', 'low']) {
    for (const tier of ['inconsistent', 'note']) {
      const n = list.filter((f) => f.risk === risk && f.tier === tier).length;
      if (n) groups.push({ risk, tier, n });
    }
  }
  if (!groups.length) return '';
  const tiers = new Set(groups.map((g) => g.tier));
  if (tiers.size === 1) {
    const last = groups[groups.length - 1];
    return groups.map((g) => `${g.n} ${g.risk}-risk`).join(', ') + ' ' + word(last.tier, last.n);
  }
  return groups.map((g) => `${g.n} ${g.risk}-risk ${word(g.tier, g.n)}`).join(', ');
}
/** The display structure (section 11.3). */
export function summarize(findings) {
  const sorted = sortFindings(findings.filter(actionable));
  const hm = sorted.filter((f) => f.risk === 'high' || f.risk === 'medium');
  const low = sorted.filter((f) => f.risk === 'low');
  const ok = findings.filter((f) => f.tier === 'consistent').sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk] || CHECK_INDEX[a.attr] - CHECK_INDEX[b.attr]);
  const nc = findings.filter((f) => f.tier === 'unchecked');
  let kase; let badge; let top;
  if (hm.length) { kase = 'A'; badge = badgeFor(hm); top = hm[0].risk; }
  else if (low.length) { kase = 'B'; badge = badgeFor(low); top = 'low'; }
  else if (ok.length) { kase = 'C'; badge = `\u2713 ${ok.length} ${ok.length === 1 ? 'attribute' : 'attributes'} consistent`; top = 'pass'; }
  else { kase = 'D'; badge = 'Nothing checkable'; top = 'nothing'; }
  return { case: kase, hm, low, ok, nc, badge, top, shown: kase === 'A' ? hm : kase === 'B' ? low : [] };
}
