// Clause filters: negation, comparison, disclaimer, question. Adapted from ClaimCheck 0.3.2 (clause logic only).
// Free text is split into clauses; extractors call usable(clause) first, then blockedBefore(text before a match).
import { fragmentOf, wholeSpan } from './units.mjs';
/** Splits text after . ; ! ? newline | and bullet marks, keeping decimal points. Curly apostrophes become straight ones. */
export function clauses(text) {
  return String(text || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'")
    .split(/(?<=[.;!?\n|\u2022])(?!\d)/).map((c) => c.trim()).filter(Boolean);
}
export const NEGATION_RE = /\b(?:not|isn't|aren't|never|doesn't|does not|don't|do not|without|no)\b/i;
export const PREFIX_NEGATION_RE = /\b(?:non|un|anti)[\s-]*$/i;
export const COMPARISON_RE = /\b(?:unlike|compared\s+(?:to|with)|than|versus|vs\.?|instead\s+of|as\s+opposed\s+to|other\s+brands?|ordinary\s+brands?|similar\s+to|looks?\s+like|feels?\s+like|resembles?|alternative\s+to|replaces?|better\s+than|just\s+like)\b/i;
export const DISCLAIMER_RE = /\b(?:disclaimer|may\s+contain|actual\s+product|images?\s+(?:shown|for\s+illustration)|we\s+strive|also\s+available|available\s+in|variants?|colou?r\s+may\s+vary|slight(?:ly)?\s+(?:variation|differ)|shade\s+may|model\s+(?:is|wears|wearing|height)|wearing\s+size|gift(?:s|ing)?\s+for|perfect\s+gift|ideal\s+gift|size\s+chart|measurements?\s+(?:may|are)|(?:\d+\s?(?:cm|in)\s+)?tolerance)\b/i;
const NEGATION_WINDOW = 20;
/** False for questions and disclaimer wording. */
export function usable(clause) {
  const c = String(clause || '');
  return !c.trim().endsWith('?') && !DISCLAIMER_RE.test(c);
}
/** True when the text before a match negates or compares it. prefixNeg also tests non-/un-/anti- directly before the match. */
export function blockedBefore(before, prefixNeg = false) {
  const b = String(before || '');
  if (NEGATION_RE.test(b.slice(-NEGATION_WINDOW)) || COMPARISON_RE.test(b)) return true;
  return prefixNeg && PREFIX_NEGATION_RE.test(b);
}
/** All matches of rx in a clause that are not negated or compared. Returns [{ m, raw, index, before }]. */
export function hits(clause, rx, opts = {}) {
  const g = new RegExp(rx.source, rx.flags.replace('g', '') + 'g');
  const out = [];
  for (const m of String(clause).matchAll(g)) {
    if (m[0].length === 0) continue;
    // Whole-unit parsing (0.3.2): a match inside a larger unit ('29' in '29W x 30L', 'stretch' in 'non-stretch') is not a claim.
    if (fragmentOf(clause, m.index, m.index + m[0].length)) continue;
    const before = clause.slice(0, m.index);
    if (!opts.ownNegator && blockedBefore(before, opts.prefixNeg)) continue;
    if (opts.ownNegator && (COMPARISON_RE.test(before) || (opts.prefixNeg && PREFIX_NEGATION_RE.test(before)))) continue;
    const [s, e] = wholeSpan(clause, m.index, m.index + m[0].length);
    out.push({ m, raw: clause.slice(s, e).slice(0, 60), index: m.index, before });
  }
  return out;
}
