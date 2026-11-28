// Sources, readings, findings and the one generic comparison rule (decide). Checks supply readings and a relation; this module decides the tier.
import { clauses, usable, hits } from './clauses.mjs';
import { ATTR_TITLE } from './risk.mjs';

export const TIER_RANK = { inconsistent: 3, note: 2, consistent: 1, unchecked: 0 };
export const CAUTIONS = {
  'variant-description': 'Descriptions sometimes cover other variants; check the product details.',
  'photo-variant': 'The main photo can show another colour variant than the one selected; check the photo.',
  'size-chart-partial': 'The chart may list sizes that are out of stock or sold separately.'
};
export const SRC = {
  title: { id: 'title', label: 'Title', level: 'product', kind: 'title', weak: false },
  bullets: { id: 'bullets', label: 'Bullets', level: 'product', kind: 'bullets', weak: false },
  description: { id: 'description', label: 'Description', level: 'product', kind: 'description', weak: true },
  aplus: { id: 'aplus', label: 'A+ content', level: 'product', kind: 'aplus', weak: true },
  breadcrumb: { id: 'breadcrumb', label: 'Breadcrumb', level: 'product', kind: 'breadcrumb', weak: false },
  sizechart: { id: 'sizechart', label: 'Size chart', level: 'variant', kind: 'sizechart', weak: false },
  photo: { id: 'photo', label: 'Main photo', level: 'variant', kind: 'photo', weak: false }
};
const PRODUCT_ROW_RE = /^(?:generic name|item name|item type name|product type)$/i;
export function rowSource(label) {
  return { id: 'row:' + String(label).toLowerCase(), label: 'Product details: ' + label, level: PRODUCT_ROW_RE.test(label) ? 'product' : 'variant', kind: 'details', weak: false };
}
const DIM_LABEL = { color_name: 'Selected colour', size_name: 'Selected size', style_name: 'Selected style', pattern_name: 'Selected pattern', item_package_quantity: 'Selected pack', number_of_items: 'Selected pack' };
export function variantSource(dim) {
  return { id: 'variant:' + dim, label: DIM_LABEL[dim] || 'Selected ' + String(dim).replace(/_name$/, '').replace(/_/g, ' '), level: 'variant', kind: 'selector', weak: false };
}
/** A reading: one attribute value taken from one source. */
export function rd(attr, value, raw, source, q = {}, part = null) {
  return { attr, part, value, raw: String(raw == null ? value : raw).slice(0, 60), source, q };
}
const evidenceOf = (r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.raw).slice(0, 80), value: typeof r.value === 'object' ? String(r.raw) : String(r.value) });

/** Context shared by all checks: sources with their clauses, rows and selectors. */
export function makeCtx(facts) {
  const free = [];
  const add = (source, text) => {
    const all = clauses(text);
    free.push({ source, all, ok: all.filter(usable) });
  };
  if (facts.titleText) add(SRC.title, facts.titleText);
  if (facts.bullets && facts.bullets.length) add(SRC.bullets, facts.bullets.join('\n'));
  if (facts.description) add(SRC.description, facts.description);
  if (facts.aplus) add(SRC.aplus, facts.aplus);
  const rows = (facts.rows || []).map((r) => ({ label: r.label, key: r.label.toLowerCase(), value: r.value, source: rowSource(r.label) }));
  const sel = (facts.variants && facts.variants.selected) || {};
  return {
    facts, free, rows,
    rowsLike: (rx) => rows.filter((r) => rx.test(r.key)),
    selected: (dim) => sel[dim] || '',
    options: (dim) => (facts.variants && facts.variants.options && facts.variants.options[dim]) || [],
    freeSource: (id) => free.find((f) => f.source.id === id) || null
  };
}
/** Matches of rx in the usable clauses of the free-text sources. make(hit, source, clause) returns a reading, an array, or null. */
export function freeReadings(ctx, rx, make, opts = {}) {
  const out = [];
  for (const f of ctx.free) {
    if (opts.only && !opts.only.includes(f.source.id)) continue;
    for (const clause of f.ok) {
      for (const h of hits(clause, rx, opts)) {
        const r = make(h, f.source, clause);
        if (Array.isArray(r)) out.push(...r.filter(Boolean)); else if (r) out.push(r);
      }
    }
  }
  return out;
}

const sayOf = (r) => `${r.source.label} ${r.source.label === 'Bullets' ? 'say' : 'says'} '${r.raw}'`;
function pairScore(p) {
  const levels = p.a.source.level !== p.b.source.level ? 0 : 2;
  const weak = (p.a.source.weak ? 1 : 0) + (p.b.source.weak ? 1 : 0);
  return levels + weak;
}
/**
 * Generic outcome. relate(a, b) returns 'same' | 'compatible' | 'adjacent' | 'conflict' | null (skip).
 * Only readings from different sources are compared. Groups are formed by reading.part.
 * Returns { tier, pairs: [{a, b, rel, weak}], head, cautions, reason }.
 */
export function decide(readings, relate) {
  const groups = new Map();
  for (const r of readings) {
    if (r.value == null || r.value === '') continue;
    const k = r.part || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  let tier = 'unchecked';
  let reason = readings.length ? 'one-source' : 'no-data';
  const pairs = [];
  for (const group of groups.values()) {
    if (new Set(group.map((r) => r.source.id)).size < 2) continue;
    let gTier = 'unchecked';
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]; const b = group[j];
        if (a.source.id === b.source.id) continue;
        let rel = relate(a, b);
        if (!rel) continue;
        if (rel === 'conflict' && a.source.weak && b.source.weak) rel = 'adjacent';
        pairs.push({ a, b, rel, weak: a.source.weak || b.source.weak });
        const t = rel === 'conflict' ? 'inconsistent' : rel === 'adjacent' ? 'note' : 'consistent';
        if (TIER_RANK[t] > TIER_RANK[gTier]) gTier = t;
      }
    }
    if (TIER_RANK[gTier] > TIER_RANK[tier]) tier = gTier;
  }
  if (tier !== 'unchecked') reason = null;
  const top = pairs.filter((p) => (tier === 'inconsistent' ? p.rel === 'conflict' : tier === 'note' ? p.rel === 'adjacent' : p.rel === 'same' || p.rel === 'compatible'));
  top.sort((x, y) => pairScore(x) - pairScore(y));
  const head = top[0] || null;
  const cautions = head && head.weak && tier !== 'consistent' ? ['variant-description'] : [];
  return { tier, pairs: top, head, cautions, reason };
}

/** Builds a finding from a decide() outcome. say(r) can override how a reading is quoted. */
export function toFinding(attr, out, rule, opts = {}) {
  const title = (ATTR_TITLE[attr] || attr).toLowerCase();
  const f = { attr, check: opts.check || attr, tier: out.tier, headline: '', details: [], evidence: [], rule, cautions: out.cautions || [], reason: out.reason || null };
  if (out.tier === 'unchecked') { f.headline = ''; return f; }
  const { a, b } = out.head;
  if (out.tier !== 'consistent') f.say = { a: { v: a.raw, src: a.source.label }, b: { v: b.raw, src: b.source.label } };
  if (out.tier === 'inconsistent') f.headline = `Apparent inconsistency: ${sayOf(a)}, ${sayOf(b)}.`;
  else if (out.tier === 'note') f.headline = opts.noteText ? opts.noteText(a, b) : `Note: ${sayOf(a)} and ${sayOf(b)}; these may describe the same thing.`;
  else f.headline = `Consistent: ${a.source.label} and ${b.source.label} agree on ${title}.`;
  const seen = new Set();
  for (const p of [out.head, ...out.pairs.slice(1)]) {
    for (const r of [p.a, p.b]) {
      const e = evidenceOf(r); const k = e.sourceLabel + '|' + e.text;
      if (!seen.has(k) && f.evidence.length < 6) { seen.add(k); f.evidence.push(e); }
    }
  }
  if (out.tier !== 'consistent') f.details = out.pairs.slice(1, 5).map((p) => `${sayOf(p.a)}, ${sayOf(p.b)}.`);
  return f;
}
/** A note or inconsistency not built from a pair (composition sums, extended sizes, size advice, photo). */
export function directFinding(attr, tier, headline, evidence, rule, extra = {}) {
  return { attr, check: extra.check || attr, tier, headline, details: extra.details || [], evidence: (evidence || []).slice(0, 6), rule, cautions: extra.cautions || [], reason: null, say: extra.say || null, ...(extra.risk ? { risk: extra.risk } : {}) };
}
export const uncheckedFinding = (attr, reason, rule) => ({ attr, check: attr, tier: 'unchecked', headline: '', details: [], evidence: [], rule, cautions: [], reason });
export const evidenceFromReading = evidenceOf;
/** Photo colour can never be an inconsistency. */
export function clampPhoto(f) {
  if (f && f.check === 'photo-colour' && f.tier === 'inconsistent') return { ...f, tier: 'note', headline: f.headline.replace(/^Apparent inconsistency:/, 'Note:') };
  return f;
}
