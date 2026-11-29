// Fit class and special size type. Variant selectors and rows are compared with title, bullets, description and A+.
import { rd, decide, toFinding, directFinding, variantSource, freeReadings } from '../finding.mjs';
import { parseSize, isLarge, alphaIndex } from '../size-common.mjs';

const FIT_RULE = { id: 'fit-class', title: 'Fit class', text: 'Reads the fit class (skinny, slim, tailored, regular, relaxed, oversized) from the selected style, the Fit row, title, bullets and description. Different classes are an apparent inconsistency, neighbouring classes (skinny and slim, relaxed and oversized, tailored and slim or regular) are a note. Free text counts only when it says "<class> fit" or "<class> cut". Negated, compared and disclaimer clauses are ignored.' };
const SIZE_TYPE_RULE = { id: 'size-type', title: 'Special size type', text: 'Reads the size type (regular, plus or extended, petite, tall, big and tall, maternity) from a size-type selector, the Special size type row, title, bullets and description. Different types are an apparent inconsistency; plus with big and tall, and tall with big and tall, are a note. "Extended sizes" or "Plus" with a size list that stops at the usual range is a note.' };

const FIT_TERMS = {
  skinny: String.raw`super[ -]skinny|skinny|drainpipe`,
  slim: String.raw`slimmer|slim`,
  tailored: String.raw`tailor[- ]made|tailored`,
  regular: String.raw`regular|classic|standard|straight|true`,
  relaxed: String.raw`relaxed|loose|comfort|comfy|easy|baggy|roomy`,
  oversized: String.raw`over[- ]sized|oversized|oversize|boxy`
};
const FIT_FREE_RX = new RegExp(String.raw`(?<![a-z])(${Object.values(FIT_TERMS).join('|')})[ -]?(?:fit|fitting|cut)(?![a-z])|(?<![a-z-])(relaxed|loose|oversized|over-sized|oversize)(?![a-z])`, 'i');
const FIT_BARE = Object.entries(FIT_TERMS).map(([cls, t]) => [cls, new RegExp(String.raw`(?<![a-z])(?:${t})(?![a-z])`, 'i')]);
export const FIT_ORDER = ['skinny', 'slim', 'regular', 'relaxed', 'oversized'];
/** Fit class named by a structured value (a selector option or a Fit row), bare words allowed. */
export function fitClassOf(text) {
  const t = String(text || '');
  for (const [cls, rx] of FIT_BARE) { const m = rx.exec(t); if (m) return { cls, raw: m[0] }; }
  return null;
}
function fitClassFree(raw) {
  for (const [cls, rx] of FIT_BARE) if (rx.test(raw)) return cls;
  return null;
}
const SIZE_TYPE_WORDS_RX = /(?<![a-z])(?:plus|petite|tall|big\s*(?:&|and)\s*tall|maternity|extended)(?![a-z])/i;
const FIT_WORDS_RX = /(?<![a-z])(?:slim|skinny|relaxed|loose|oversized|tailored)(?![a-z])/i;
/** Which selector dimensions describe size type and which describe fit. Returns { sizeType: [dim], fit: [dim] }. */
export function dimKinds(ctx) {
  const dims = new Set([...Object.keys((ctx.facts.variants || {}).options || {}), ...Object.keys((ctx.facts.variants || {}).selected || {})]);
  const out = { sizeType: [], fit: [] };
  for (const dim of dims) {
    if (dim === 'color_name' || dim === 'size_name' && !ctx.options(dim).some((o) => SIZE_TYPE_WORDS_RX.test(o) || FIT_WORDS_RX.test(o))) continue;
    const texts = [...ctx.options(dim), ctx.selected(dim)].filter(Boolean);
    if (texts.some((t) => SIZE_TYPE_WORDS_RX.test(t))) out.sizeType.push(dim);
    else if (texts.some((t) => FIT_WORDS_RX.test(t))) out.fit.push(dim);
  }
  return out;
}
const FIT_ROW_RX = /^(?:fit(?:\s*type)?|fit\s*style)$/i;
// A description or A+ text that names two or more fit classes, even as bare words in a fit guide ("Straight", "Slim", "Loose"),
// lists the range: none of its fit values are used (0.3.2).
// "Straight" and "classic" name the regular class in a fit list; "true", "standard", "comfort" and "easy" are too common to count here.
const FIT_RANGE_TERMS = { ...FIT_TERMS, regular: String.raw`regular|classic|straight`, relaxed: String.raw`relaxed|loose|baggy` };
const FIT_RANGE_WORDS = Object.entries(FIT_RANGE_TERMS).map(([cls, t]) => [cls, new RegExp(String.raw`(?<![a-z])(?:${t})(?![a-z])`, 'gi')]);
function fitRangeSources(ctx) {
  const out = new Set();
  for (const [id, text] of [['description', ctx.facts.description], ['aplus', ctx.facts.aplus]]) {
    const classes = new Set();
    for (const [cls, rx] of FIT_RANGE_WORDS) { rx.lastIndex = 0; if (rx.test(text || '')) classes.add(cls); }
    if (classes.size >= 2) out.add(id);
  }
  return out;
}
function fitReadings(ctx) {
  const out = [];
  const ranges = fitRangeSources(ctx);
  const kinds = dimKinds(ctx);
  for (const dim of kinds.fit) {
    const text = ctx.selected(dim);
    const c = text && fitClassOf(text);
    if (c) out.push(rd('fit-class', c.cls, text, variantSource(dim), { explicit: true }));
  }
  for (const row of ctx.rowsLike(FIT_ROW_RX)) {
    const c = fitClassOf(row.value);
    if (c) out.push(rd('fit-class', c.cls, row.value, row.source, { explicit: true }));
  }
  out.push(...freeReadings(ctx, FIT_FREE_RX, (h, source) => {
    const cls = fitClassFree(h.raw);
    return cls && !ranges.has(source.id) ? rd('fit-class', cls, h.raw, source, { explicit: true }) : null;
  }, { only: ['title', 'bullets', 'description', 'aplus'], withCart: true }));
  for (const row of ctx.rowsLike(/^(?:generic name|item name)$/i)) {
    const m = FIT_FREE_RX.exec(row.value);
    const cls = m && fitClassFree(m[0]);
    if (cls) out.push(rd('fit-class', cls, m[0], row.source, { explicit: true }));
  }
  return out;
}
function fitRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  const pair = [x, y].sort().join('~');
  if (pair === 'skinny~slim' || pair === 'oversized~relaxed') return 'adjacent';
  if ((x === 'tailored' || y === 'tailored') && ['slim', 'regular', 'skinny'].includes(x === 'tailored' ? y : x)) return 'adjacent';
  return 'conflict';
}
export const CHECK_FIT = {
  id: 'fit-class', attr: 'fit-class', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    return toFinding('fit-class', decide(fitReadings(ctx), fitRelation), FIT_RULE);
  }
};

const TYPE_FREE_RX = /(?<![a-z])(plus[ -]sizes?|extended[ -]sizes?|curvy|xl\+|petite|big\s*(?:&|and)\s*tall|tall[ -](?:sizes?|fit)|maternity|pregnancy)(?![a-z])/i;
/** Size type named by a structured value (selector option or row); bare words allowed. */
export function sizeTypeOf(text, structured = true) {
  const t = String(text || '');
  if (/big\s*(?:&|and)\s*tall/i.test(t)) return 'big_tall';
  if (/(?<![a-z])(?:plus|extended|curvy)(?![a-z])|xl\+/i.test(t)) return 'plus';
  if (/(?<![a-z])petite(?![a-z])/i.test(t)) return 'petite';
  if (/(?<![a-z])tall(?![a-z])/i.test(t)) return 'tall';
  if (/(?<![a-z])(?:maternity|pregnancy)(?![a-z])/i.test(t)) return 'maternity';
  if (structured && /(?<![a-z])(?:regular|standard)(?![a-z])/i.test(t)) return 'regular';
  return null;
}
const TYPE_ROW_RX = /^(?:(?:special\s+)?size\s*(?:type|category)|size\s+group)$/i;
export function sizeTypeReadings(ctx) {
  const out = [];
  for (const dim of dimKinds(ctx).sizeType) {
    const text = ctx.selected(dim);
    const c = text && sizeTypeOf(text);
    if (c) out.push(rd('size-type', c, text, variantSource(dim), { explicit: true }));
  }
  for (const row of ctx.rowsLike(TYPE_ROW_RX)) {
    const c = sizeTypeOf(row.value);
    if (c) out.push(rd('size-type', c, row.value, row.source, { explicit: true }));
  }
  out.push(...freeReadings(ctx, TYPE_FREE_RX, (h, source) => {
    const c = sizeTypeOf(h.raw, false);
    return c ? rd('size-type', c, h.raw, source, { explicit: true }) : null;
  }, { only: ['title', 'bullets', 'description', 'aplus'], titleEnd: true, withCart: true }));
  return out;
}
function typeRelation(a, b) {
  if (a.value === b.value) return 'same';
  const pair = [a.value, b.value].sort().join('~');
  return pair === 'big_tall~plus' || pair === 'big_tall~tall' ? 'adjacent' : 'conflict';
}
/** Extended sizes claimed while the size list stops at the usual range (apparel only). */
function extendedNote(ctx, readings) {
  if (ctx.facts.category !== 'apparel') return null;
  const plus = readings.find((r) => r.value === 'plus');
  if (!plus) return null;
  const sizes = ctx.options('size_name').map((o) => parseSize(o)).filter(Boolean);
  if (sizes.length < 3 || sizes.some(isLarge)) return null;
  const alpha = sizes.filter((s) => s.alpha).sort((x, y) => alphaIndex(y.alpha) - alphaIndex(x.alpha));
  const largest = alpha.length ? alpha[0].raw : String(Math.max(...sizes.map((s) => s.number || 0)));
  return directFinding('size-type', 'note', `Note: ${plus.source.label} says '${plus.raw}', but the listed sizes stop at ${largest}.`,
    [{ sourceLabel: plus.source.label, level: plus.source.level, kind: plus.source.kind, text: plus.raw, value: 'plus' }, { sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: ctx.options('size_name').join(', ').slice(0, 80), value: largest }], SIZE_TYPE_RULE, { say: { a: { v: plus.raw, src: plus.source.label }, but: `the listed sizes stop at ${largest}` } });
}
export const CHECK_SIZE_TYPE = {
  id: 'size-type', attr: 'size-type', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const readings = sizeTypeReadings(ctx);
    const f = toFinding('size-type', decide(readings, typeRelation), SIZE_TYPE_RULE);
    if (f.tier === 'inconsistent') return f;
    const n = extendedNote(ctx, readings);
    return n || f;
  }
};
