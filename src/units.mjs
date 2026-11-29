// Whole-unit parsing (0.3.2). Before a check accepts a match it asks whether the matched text is a fragment of a larger unit; if it is,
// the fragment is not a claim. Rule-based and local: there is no language model in ListingCheck.
// Units: waist x inseam sizes, size + system, ranges, numbers with units, modifier compounds (non-stretch, sugar-free, leather-look),
// possessives (women's), model numbers and SKUs, and brand or line names that contain attribute words.
export const BRAND_GUARD = ['Gold Label', 'Red Tape', 'Blue Star', 'Black Diamond', 'Green Tea', 'Silver Jeans', 'White Stag'];
const unitEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT_RULES = [
  ['wxl', /(?<![\w.])\d{2}\s*w?\s*[x\u00d7]\s*\d{2}\s*l?(?![a-z\d])/gi],
  ['size-system', /(?<![a-z\d])(?:uk|us|eu|eur)\s?\d{1,2}(?:\.\d)?(?![\d])|(?<![\d.])\d{1,2}(?:\.\d)?\s?(?:uk|us|eu)(?![a-z])/gi],
  ['range', /(?<![\w.])(?:\d+(?:\.\d+)?\s*[-\u2013]\s*\d+(?:\.\d+)?|(?:xxs|xs|s|m|l|xl|xxl|[2-5]xl)\s*[-\u2013]\s*(?:xs|s|m|l|xl|xxl|[2-6]xl))(?![\w/])/gi],
  ['number-unit', /(?<![\w.])\d+(?:[.,]\d+)?\s?(?:%|g|kg|mg|ml|cm|mm|in|inch(?:es)?|ft|oz|lbs?|count|ct|pcs|mah)(?![a-z])/gi],
  ['compound', /(?<![a-z-])(?:(?:non|no|anti)-[a-z]+|[a-z]+-(?:free|less|like|look|style|inspired|effect))(?![a-z-])/gi],
  ['possessive', /(?<![a-z'])[a-z]+'s(?![a-z])/gi],
  ['sku', /(?<![a-z\d-])(?=[a-z\d-]*\d)(?=[a-z\d-]*[a-z])[a-z\d]+(?:-[a-z\d]+)+(?![a-z\d-])|(?<![a-z\d])[a-z]{1,4}\d{3,}[a-z\d]*(?![a-z\d])/gi],
  ['brand', new RegExp('(?<![a-z])(?:' + BRAND_GUARD.map((g) => unitEsc(g).replace(/\\? /g, '\\s+')).join('|') + ')(?![a-z])', 'gi')]
];
// The same clause is asked about many matches; the last few results are kept.
const UNIT_CACHE = new Map();
const UNIT_CACHE_MAX = 64;
/** All units in a text: [{ kind, start, end, text }]. */
export function unitsIn(text) {
  const t = String(text || '');
  const hit = UNIT_CACHE.get(t);
  if (hit) return hit;
  const out = unitsScan(t);
  if (UNIT_CACHE.size >= UNIT_CACHE_MAX) UNIT_CACHE.delete(UNIT_CACHE.keys().next().value);
  UNIT_CACHE.set(t, out);
  return out;
}
function unitsScan(t) {
  const out = [];
  for (const [kind, rx] of UNIT_RULES) {
    rx.lastIndex = 0;
    for (const m of t.matchAll(rx)) if (m[0].trim()) out.push({ kind, start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return out;
}
/** The unit that strictly contains the span [start, end) of text, or null. kinds limits the unit kinds considered. */
export function fragmentOf(text, start, end, kinds = null) {
  for (const u of unitsIn(text)) {
    if (kinds && !kinds.includes(u.kind)) continue;
    if (u.start <= start && end <= u.end && (u.start < start || end < u.end)) return u;
  }
  return null;
}
/** The span widened to the end of a unit it runs into, so the phrase shown is the whole unit ("women's workwear", not "women's w"). */
export function wholeSpan(text, start, end) {
  let e = end;
  for (const u of unitsIn(text)) if (u.start < e && u.end > e && u.start >= start) e = u.end;
  const t = String(text || '');
  while (e < t.length && /[a-z0-9]/i.test(t[e]) && e > 0 && /[a-z0-9]/i.test(t[e - 1])) e++;
  return [start, e];
}
