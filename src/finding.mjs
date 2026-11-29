// Sources, readings, findings and the one generic comparison rule (decide). Checks supply readings and a relation; this module decides the tier.
import { clauses, usable, hits } from './clauses.mjs';
import { ATTR_TITLE } from './risk.mjs';
import { titleZones } from './title-zones.mjs';

export const TIER_RANK = { inconsistent: 3, note: 2, consistent: 1, unchecked: 0 };
export const CAUTIONS = {
  'variant-description': 'Descriptions sometimes cover other variants; check the product details.',
  'photo-variant': 'The main photo can show another colour variant than the one selected; check the photo.',
  'size-chart-partial': 'The chart may list sizes that are out of stock or sold separately.'
};
export const SRC = {
  title: { id: 'title', label: 'Title', level: 'product', kind: 'title', weak: false },
  // The item title of the selected child ASIN, as it reads in the cart (0.3.2).
  cart: { id: 'cart', label: 'Item title (cart)', level: 'variant', kind: 'title', weak: false },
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
// The page title comes from the parent ASIN, so variant attributes in it describe the family and are not compared (0.3.2). Which attributes are variant
// attributes follows the variation dimensions on the page: colour (color_name), size and size system (size_name), pack (item_package_quantity,
// number_of_items), special size type (a dimension whose values name Plus, Petite, Tall and similar) and fit where it is a dimension.
const VARIANT_TYPE_RX = /(?<![a-z])(?:plus|petite|tall|big\s*(?:&|and)\s*tall|maternity|extended)(?![a-z])/i;
const VARIANT_FIT_RX = /(?<![a-z])(?:slim|skinny|relaxed|loose|oversized|tailored|regular|straight|athletic|bootcut|taper(?:ed)?)(?![a-z])/i;
export function variantAttrsOf(facts) {
  const v = facts.variants || {};
  const sel = v.selected || {}; const opts = v.options || {};
  const dims = new Set([...Object.keys(sel), ...Object.keys(opts)]);
  const out = new Set();
  if (dims.has('color_name')) out.add('colour');
  if (dims.has('size_name')) { out.add('size-system'); out.add('size-title'); }
  if (dims.has('item_package_quantity') || dims.has('number_of_items')) out.add('pack');
  for (const d of dims) if ([sel[d], ...(opts[d] || [])].some((t) => VARIANT_TYPE_RX.test(t || ''))) out.add('size-type');
  // Fit is a variant attribute only where it is a variation dimension (fit_type, or a style dimension whose values name fits).
  for (const d of dims) if (d !== 'color_name' && d !== 'size_name' && (d === 'fit_type' || [sel[d], ...(opts[d] || [])].some((t) => VARIANT_FIT_RX.test(t || '')))) out.add('fit-class');
  return out;
}
export function makeCtx(facts) {
  const free = [];
  const add = (source, text) => {
    const all = clauses(text);
    free.push({ source, all, ok: all.filter(usable).map(spreadHead) });
  };
  if (facts.titleText) add(SRC.title, facts.titleText);
  if (facts.bullets && facts.bullets.length) add(SRC.bullets, facts.bullets.join('\n'));
  if (facts.description) add(SRC.description, facts.description);
  if (facts.aplus) add(SRC.aplus, facts.aplus);
  const rows = (facts.rows || []).map((r) => ({ label: r.label, key: r.label.toLowerCase(), value: r.value, source: rowSource(r.label) }));
  const sel = (facts.variants && facts.variants.selected) || {};
  const zones = titleZones(facts.titleText, facts.brands);
  const titleEndOk = clauses(zones.end).filter(usable).map(spreadHead);
  const bulletBlocks = (facts.bullets || []).map((b) => String(b).normalize('NFKC').replace(/[\u2018\u2019]/g, "'").toLowerCase());
  let cart = null;
  if (facts.childTitle) {
    const childZones = titleZones(facts.childTitle, facts.brands);
    cart = { source: SRC.cart, all: clauses(facts.childTitle), ok: clauses(facts.childTitle).filter(usable).map(spreadHead), endOk: clauses(childZones.end).filter(usable).map(spreadHead), zones: childZones };
  }
  PAGE = { aplusGuide: FIT_GUIDE_RX.test(facts.aplus || ''), bulletBlocks, variantAttrs: variantAttrsOf(facts) };
  return {
    facts, free, rows, zones, titleEndOk, cart,
    rowsLike: (rx) => rows.filter((r) => rx.test(r.key)),
    selected: (dim) => sel[dim] || '',
    options: (dim) => (facts.variants && facts.variants.options && facts.variants.options[dim]) || [],
    freeSource: (id) => free.find((f) => f.source.id === id) || null
  };
}
// Collective mentions (0.3.2): values joined as alternatives in one phrase ("short or long sleeve", "slim or regular fit", "black/navy").
// A shared head noun is spread over the values first ("short or long sleeve" reads "short sleeve or long sleeve"), so each value is read.
const COORD = String.raw`(?:\s*[,/&]\s*|\s+(?:and|or)\s+)`;
const SPREAD_RX = new RegExp(String.raw`(?<![a-z\d/-])([a-z][a-z-]*(?:${COORD}[a-z][a-z-]*)+)\s+(sleeves?|fit|cut|closure|fastening|pattern|print)(?![a-z])`, 'gi');
const COORD_GAP_RX = new RegExp('^' + COORD + '$', 'i');
/** Spreads a shared head noun over coordinated values. */
export function spreadHead(clause) {
  return String(clause).replace(SPREAD_RX, (m, list, head) => list.replace(new RegExp(COORD, 'gi'), (sep) => ' ' + head + sep) + ' ' + head);
}
/** Merges readings of one clause joined only by or, /, &, and or commas into one collective reading (r.collective lists the values). */
function mergeCollective(readings) {
  const groups = new Map(); const out = [];
  for (const r of readings) {
    if (!r.clause || !r.span) { out.push(r); continue; }
    const k = r.source.id + '|' + (r.part || '') + '|' + r.clause;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const list of groups.values()) {
    list.sort((x, y) => x.span[0] - y.span[0]);
    let run = [list[0]];
    const flush = () => {
      const keys = [...new Set(run.flatMap((r) => valueKeys(r.value)))];
      if (run.length > 1 && keys.length > 1) {
        const c = run[0].clause.slice(run[0].span[0], run[run.length - 1].span[1]);
        out.push({ ...run[0], raw: c.slice(0, 60), collective: keys, span: [run[0].span[0], run[run.length - 1].span[1]] });
      } else out.push(...run);
    };
    for (const r of list.slice(1)) {
      const prev = run[run.length - 1];
      if (r.span[0] < prev.span[1]) { flush(); run = [r]; continue; }
      const gap = r.clause.slice(prev.span[1], r.span[0]);
      if (COORD_GAP_RX.test(gap)) run.push(r); else { flush(); run = [r]; }
    }
    flush();
  }
  return out;
}
const collectiveKeys = (r) => (r.collective ? r.collective : null);
/** Matches of rx in the usable clauses of the free-text sources. make(hit, source, clause) returns a reading, an array, or null. */
export function freeReadings(ctx, rx, make, opts = {}) {
  const out = [];
  // opts.withCart also reads the item title of the selected child ASIN (variant attributes only).
  const list = opts.withCart && ctx.cart ? [...ctx.free, ctx.cart] : ctx.free;
  for (const f of list) {
    if (opts.only && !opts.only.includes(f.source.id) && f.source.id !== 'cart') continue;
    for (const clause of (opts.titleEnd && f.source.id === 'title' ? ctx.titleEndOk : opts.titleEnd && f.source.id === 'cart' ? ctx.cart.endOk : f.ok)) {
      for (const h of hits(clause, rx, opts)) {
        const r = make(h, f.source, clause);
        for (const x of [].concat(r || [])) if (x) { x.clause = clause; x.span = [h.index, h.index + h.m[0].length]; out.push(x); }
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
// Range mentions and low-trust sources (0.3.2). A bullet, or the description or A+ content as a whole (their module boundaries are not kept),
// that names 2 or more distinct values of one attribute lists a range or collection: none of its values are used ('range mention, ignored').
// A+ content that carries a fit guide, comparison or collection module is ignored for conflicts. A single value in the description or A+ content
// raises an inconsistency only when it is phrased about this product ("this jean", "these pants", "our slim fit jean"); otherwise the pair is a Low note.
let PAGE = { aplusGuide: false, bulletBlocks: [], variantAttrs: new Set() };
const FIT_GUIDE_RX = /\b(?:fit\s+guide|find\s+your\s+(?:fit|style)|compare|comparison|collection|our\s+fits)\b/i;
const ABOUT_PRODUCT_RX = /\b(?:this|these|our)\s+[a-z]/i;
const BLOCK_SOURCES = new Set(['bullets', 'description', 'aplus']);
const LOW_TRUST = new Set(['description', 'aplus']);
const valueKeys = (v) => (Array.isArray(v) ? v.map(String) : [typeof v === 'object' ? JSON.stringify(v) : String(v)]);
function blockOf(r) {
  if (r.source.id !== 'bullets') return r.source.id;
  const raw = String(r.raw).normalize('NFKC').replace(/[\u2018\u2019]/g, "'").toLowerCase();
  const i = PAGE.bulletBlocks.findIndex((b) => b.includes(raw));
  return i >= 0 ? 'bullets#' + i : 'bullets?' + raw;
}
/** Drops range mentions and A+ guide modules. Exported for tests. */
export function dropRangeMentions(readings) {
  const blocks = new Map();
  for (const r of readings) {
    if (!BLOCK_SOURCES.has(r.source.id) || r.value == null || r.value === '') continue;
    const k = (r.part || '') + '|' + blockOf(r);
    if (!blocks.has(k)) blocks.set(k, new Set());
    if (isComposition(r)) continue;
    for (const v of r.collective || valueKeys(r.value)) if (v !== 'multi') blocks.get(k).add(v);
  }
  return readings.filter((r) => {
    if (r.source.id === 'aplus' && PAGE.aplusGuide) return false;
    // The page title comes from the parent ASIN: it is never a source for a variant attribute (0.3.2). The item title of the
    // selected child ASIN (as in the cart), the details rows and the bullets are.
    if (r.source.id === 'title' && PAGE.variantAttrs.has(r.attr)) return false;
    // For the other attributes the page title is the source, and the item title would only repeat it.
    if (r.source.id === 'cart' && !PAGE.variantAttrs.has(r.attr)) return false;
    if (!BLOCK_SOURCES.has(r.source.id)) return true;
    const s = blocks.get((r.part || '') + '|' + blockOf(r));
    return !(s && s.size >= 2);
  });
}
// A fibre composition ("60% cotton, 40% polyester") is one claim, not a range.
const isComposition = (r) => r.attr === 'material' && r.value && typeof r.value === 'object' && (r.value.kind === 'pct' || r.value.kind === 'blend');
const aboutProduct = (r) => ABOUT_PRODUCT_RX.test(String(r.clause || r.raw));
/**
 * Generic outcome. relate(a, b) returns 'same' | 'compatible' | 'adjacent' | 'conflict' | null (skip).
 * Only readings from different sources are compared. Groups are formed by reading.part.
 * Returns { tier, pairs: [{a, b, rel, weak}], head, cautions, reason }.
 */
export function decide(readings, relate) {
  const groups = new Map();
  for (const r of dropRangeMentions(mergeCollective(readings))) {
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
        let lowTrust = false;
        // A collective mention supports a single value it lists; a value outside the list is a Low note, never an inconsistency.
        const ca = collectiveKeys(a); const cb = collectiveKeys(b);
        if (ca || cb) {
          const A = ca || valueKeys(a.value); const B = cb || valueKeys(b.value);
          if (A.some((x) => B.includes(x))) rel = 'same'; else { rel = 'adjacent'; lowTrust = true; }
        }
        // Gender from the description or A+ content counts only when it is a single statement about this product; otherwise it gives nothing.
        if (rel === 'conflict' && a.attr === 'gender-age' && [a, b].some((r) => LOW_TRUST.has(r.source.id) && !aboutProduct(r))) continue;
        if (lowTrust) { /* collective, decided above */ } else if (rel === 'conflict' && a.source.weak && b.source.weak) rel = 'adjacent';
        else if ((rel === 'conflict' || rel === 'adjacent') && [a, b].some((r) => LOW_TRUST.has(r.source.id) && !aboutProduct(r))) { rel = 'adjacent'; lowTrust = true; }
        pairs.push({ a, b, rel, weak: a.source.weak || b.source.weak, lowTrust });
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
  const lowTrust = tier === 'note' && top.length > 0 && top.every((p) => p.lowTrust);
  return { tier, pairs: top, head, cautions, reason, lowTrust };
}

/** Builds a finding from a decide() outcome. say(r) can override how a reading is quoted. */
export function toFinding(attr, out, rule, opts = {}) {
  const title = (ATTR_TITLE[attr] || attr).toLowerCase();
  const f = { attr, check: opts.check || attr, tier: out.tier, headline: '', details: [], evidence: [], rule, cautions: out.cautions || [], reason: out.reason || null };
  if (out.lowTrust) { f.lowTrust = true; if (!f.cautions.includes('variant-description')) f.cautions = [...f.cautions, 'variant-description']; }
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
