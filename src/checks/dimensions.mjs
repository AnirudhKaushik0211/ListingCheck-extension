// Dimensions and seating capacity (furniture, home, kitchen).
import { rd, decide, toFinding, freeReadings, TIER_RANK } from '../finding.mjs';
import { wordToNumber, parseNumber, toCm, toGrams, NUM_WORD_RE, WEIGHT_UNIT_RE } from '../numbers.mjs';

const DIM_RULE = { id: 'dimensions', title: 'Dimensions and seating capacity', text: 'Reads length, width and height triples with units, single measurements, and seating capacity ("6 seater", "seats 4", Seating Capacity row). Triples are compared as sorted lists in centimetres and are the same when each pair is within 5% (at least 1 cm). The same numbers with a different unit (cm against inches) are an apparent inconsistency. Different seating counts are an apparent inconsistency. Clauses about mattress, cushion, seat height, drawers, inner or internal sizes, clearance and legs are skipped; readings without a unit are not compared. On Amazon.com the item weight (Item Weight row, "weight: 2 lbs", "weighs 12 oz") is converted to grams and compared within 5%; package and shipping weights are ignored.' };

const U = String.raw`(?:(?:millimet(?:er|re)s?|centimet(?:er|re)s?|metres?|meters?|inches|inch|feet|foot|mm|cm|ft|in|m)(?![a-z])|["\u201d])`;
const NUMU = String.raw`(\d+(?:\.\d+)?)\s*(${U})?\s*(?:[lwdh](?![a-z])|length|width|depth|height)?`;
const TRIPLE_RX = new RegExp(`${NUMU}\\s*[x\u00d7*]\\s*${NUMU}\\s*[x\u00d7*]\\s*${NUMU}`, 'gi');
const AXIS_RX = new RegExp(String.raw`(?<![a-z])(length|width|depth|height)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(${U})`, 'gi');
const SKIP_RX = /\b(?:mattress|cushion|seat height|seat depth|seat width|drawer|inner|internal|inside|compartment|clearance|gap|leg height|arm)/i;
const UNIT_NAME = (u) => {
  const t = String(u || '').toLowerCase();
  if (/^milli/.test(t)) return 'mm';
  if (/^centi/.test(t)) return 'cm';
  if (/^(?:metre|meter)s?$/.test(t)) return 'm';
  if (/^(?:inch|inches)$/.test(t) || t === '"' || t === '\u201d') return 'in';
  if (/^(?:feet|foot)$/.test(t)) return 'ft';
  return t;
};
const ROW_TRIPLE = /^(?:product dimensions|item dimensions(?: lxwxh)?|dimensions|item dimensions l x w x h)$/i;
const ROW_AXIS = /^item (length|width|height|depth)$/i;
const ROW_SEATS = /^(?:seating capacity|number of seats)$/i;
const SEAT_RXS = [
  new RegExp(String.raw`(?<![a-z\d])(\d+(?:\s*\+\s*\d+)*|${NUM_WORD_RE})[ -]?seater(?![a-z])`, 'i'),
  /(?<![a-z])seats\s+(?:up\s+to\s+)?(\d+)(?![\d])/i,
  /(?<![a-z])seating\s+capacity\s*[:\-]?\s*(\d+)/i,
  /(?<![a-z\d])(\d+)[ -]?person(?![a-z])/i
];
const OTHER_ITEMS_RX = /\bwith\s+(?:\d+|one|two|three|four|five|six)\s+(?:chairs?|stools?|pou?fs?|ottomans?|cushions?|benches|bench)\b/i;
function seatCount(raw) {
  const s = String(raw).replace(/\s+/g, '');
  if (/^\d+(?:\+\d+)+$/.test(s)) return s.split('+').reduce((x, y) => x + parseInt(y, 10), 0);
  return wordToNumber(raw);
}
function triplesIn(text, source, out) {
  const t = String(text);
  for (const m of t.matchAll(TRIPLE_RX)) {
    const nums = [m[1], m[3], m[5]].map(parseFloat);
    const units = [m[2], m[4], m[6]].map((u) => (u ? UNIT_NAME(u) : null));
    const unit = units[2] || units.find(Boolean);
    if (!unit) continue;
    const u = units.map((x) => x || unit);
    const cm = nums.map((n, i) => toCm(n, u[i]));
    if (cm.some((x) => x == null || x <= 0)) continue;
    const order = [0, 1, 2].sort((a, b) => cm[b] - cm[a]);
    out.push(rd('dimensions', { kind: 'triple', cm: order.map((i) => cm[i]), nums: order.map((i) => nums[i]), unit: u[order[0]] }, m[0].replace(/\s+/g, ' ').trim(), source));
  }
}
function axesIn(text, source, out) {
  for (const m of String(text).matchAll(AXIS_RX)) {
    const cm = toCm(parseFloat(m[2]), UNIT_NAME(m[3]));
    if (cm) out.push(rd('dimensions', { kind: 'axis', axis: m[1].toLowerCase(), cm, nums: [parseFloat(m[2])], unit: UNIT_NAME(m[3]) }, m[0].trim(), source));
  }
}
const ROW_WEIGHT = /^(?:item weight|product weight|weight)$/i;
const WEIGHT_RX = new RegExp(String.raw`(?<!(?:package|packaging|shipping|gross|net)\s)(?<![a-z])(?:(?:item|product)\s+)?weight\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(${WEIGHT_UNIT_RE})(?![a-z])|(?<![a-z])weighs\s+(?:about\s+|approximately\s+)?(\d+(?:\.\d+)?)\s*(${WEIGHT_UNIT_RE})(?![a-z])`, 'gi');
function weightIn(text, source, out) {
  for (const m of String(text).matchAll(WEIGHT_RX)) {
    const n = parseFloat(m[1] || m[3]); const g = toGrams(n, m[2] || m[4]);
    if (g) out.push(rd('dimensions', { kind: 'weight', g }, m[0].replace(/\s+/g, ' ').trim(), source));
  }
}
function dimReadings(ctx) {
  const out = [];
  const com = ctx.facts.market === 'com';
  for (const row of ctx.rows) {
    if (ROW_TRIPLE.test(row.key)) triplesIn(row.value, row.source, out);
    if (com && ROW_WEIGHT.test(row.key)) weightIn('weight: ' + row.value, row.source, out);
    const ax = ROW_AXIS.exec(row.key);
    if (ax) {
      const m = new RegExp(`^\\s*(\\d+(?:\\.\\d+)?)\\s*(${U})`, 'i').exec(row.value);
      const cm = m && toCm(parseFloat(m[1]), UNIT_NAME(m[2]));
      if (cm) out.push(rd('dimensions', { kind: 'axis', axis: ax[1].toLowerCase(), cm, nums: [parseFloat(m[1])], unit: UNIT_NAME(m[2]) }, row.value, row.source));
    }
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      if (SKIP_RX.test(clause)) continue;
      triplesIn(clause, f.source, out);
      axesIn(clause, f.source, out);
      if (com) weightIn(clause, f.source, out);
    }
  }
  return out;
}
function seatReadings(ctx) {
  const out = [];
  for (const row of ctx.rows) {
    if (!ROW_SEATS.test(row.key)) continue;
    const n = parseNumber(row.value);
    if (n != null) out.push(rd('dimensions', { kind: 'seats', n }, row.value, row.source));
  }
  out.push(...freeReadings(ctx, /[\s\S]+/, (h, source, clause) => {
    if (OTHER_ITEMS_RX.test(clause)) return null;
    for (const rx of SEAT_RXS) {
      const m = rx.exec(clause);
      if (m) { const n = seatCount(m[1]); if (n != null && n >= 1 && n <= 20) return rd('dimensions', { kind: 'seats', n }, m[0].trim(), source); }
    }
    return null;
  }, { ownNegator: true }));
  return out;
}
const tol = (a, b) => Math.max(0.05 * Math.max(a, b), 1);
const close = (xs, ys) => xs.every((v, i) => Math.abs(v - ys[i]) <= tol(v, ys[i]));
function unitSlip(a, b) {
  const x = a.value; const y = b.value;
  if (x.kind !== 'triple' || y.kind !== 'triple' || x.unit === y.unit) return false;
  return x.nums.every((v, i) => Math.abs(v - y.nums[i]) <= 0.02 * Math.max(v, y.nums[i]));
}
function dimRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x.kind !== y.kind) return null;
  if (x.kind === 'triple') return close(x.cm, y.cm) ? 'same' : 'conflict';
  if (x.kind === 'weight') return Math.abs(x.g - y.g) <= 0.05 * Math.max(x.g, y.g) ? 'same' : 'conflict';
  if (x.axis !== y.axis) return null;
  return Math.abs(x.cm - y.cm) <= tol(x.cm, y.cm) ? 'same' : 'conflict';
}
const seatRelation = (a, b) => (a.value.n === b.value.n ? 'same' : 'conflict');
export const CHECK_DIMENSIONS = {
  id: 'dimensions', attr: 'dimensions', categories: ['furniture', 'home', 'kitchen'],
  run(facts, ctx) {
    const dOut = decide(dimReadings(ctx), dimRelation);
    const sOut = decide(seatReadings(ctx), seatRelation);
    const d = toFinding('dimensions', dOut, DIM_RULE);
    const s = toFinding('dimensions', sOut, DIM_RULE);
    if (d.tier === 'inconsistent' && dOut.head && unitSlip(dOut.head.a, dOut.head.b)) d.headline += ' The same numbers are given in different units.';
    if (s.tier === 'inconsistent') s.headline = s.headline.replace('Apparent inconsistency:', 'Apparent inconsistency (seating):');
    let best = TIER_RANK[s.tier] > TIER_RANK[d.tier] ? s : d;
    const other = best === s ? d : s;
    if (other.tier !== 'unchecked' && other.tier !== 'consistent' && TIER_RANK[other.tier] >= TIER_RANK.note) best = { ...best, details: [other.headline, ...best.details].slice(0, 4) };
    if (best.tier === 'unchecked' && other.reason === 'one-source' && best.reason === 'no-data') best = { ...best, reason: 'one-source' };
    return best;
  }
};
