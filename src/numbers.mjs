// Numbers, words and units. Pure functions.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, dozen: 12, single: 1, twin: 2, triple: 3, quad: 4 };
export const NUM_WORD_RE = '(?:\\d+(?:\\.\\d+)?|half dozen|' + Object.keys(WORDS).join('|') + ')';
/** Digits or a number word to a number; null when it is neither. */
export function wordToNumber(w) {
  const s = String(w || '').trim().toLowerCase();
  if (s === 'half dozen') return 6;
  if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
  return Object.prototype.hasOwnProperty.call(WORDS, s) ? WORDS[s] : null;
}
/** Digits with an optional decimal point; commas are thousands separators when followed by exactly 3 digits. */
export function parseNumber(str) {
  const s = String(str || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const m = /\d+(?:\.\d+)?/.exec(s);
  return m ? parseFloat(m[0]) : null;
}
const LEN_CM = { mm: 0.1, cm: 1, m: 100, metre: 100, meter: 100, metres: 100, meters: 100, in: 2.54, inch: 2.54, inches: 2.54, '"': 2.54, '\u201d': 2.54, ft: 30.48, feet: 30.48, foot: 30.48, "'": 30.48 };
export const LEN_UNIT_RE = '(?:mm|cm|metres?|meters?|m|inches|inch|in|ft|feet|foot|"|\u201d)';
export function toCm(value, unit) {
  const f = LEN_CM[String(unit || '').toLowerCase()];
  return f == null ? null : value * f;
}
const WEIGHT_G = { mg: 0.001, g: 1, gm: 1, gram: 1, grams: 1, kg: 1000, kilogram: 1000, kilograms: 1000, oz: 28.3495, ounce: 28.3495, ounces: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592 };
export const WEIGHT_UNIT_RE = '(?:kilograms?|kg|grams?|gm|g|pounds?|lbs?|ounces?|oz)';
/** A weight in grams; null for an unknown unit. */
export function toGrams(value, unit) {
  const f = WEIGHT_G[String(unit || '').toLowerCase()];
  return f == null ? null : value * f;
}
/** Warranty length in months; lifetime is Infinity. */
export function toMonths(value, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'lifetime') return Infinity;
  if (/^(?:year|yr|y)s?$/.test(u)) return value * 12;
  if (/^(?:month|mo)s?$/.test(u)) return value;
  return null;
}
export function withinPct(a, b, pct) {
  return Math.abs(a - b) <= (pct / 100) * Math.max(Math.abs(a), Math.abs(b));
}
