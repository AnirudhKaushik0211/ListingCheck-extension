// Pack size and quantity: title, bullets, quantity rows and the selected variant.
import { rd, decide, toFinding, variantSource, freeReadings } from '../finding.mjs';
import { wordToNumber, NUM_WORD_RE } from '../numbers.mjs';

const PACK_RULE = { id: 'pack', title: 'Pack size and quantity', text: 'Reads counts from "pack of N", "N-pack", "set of N", "combo of N", "N pcs", "3 x 100 g", the Number of items, Unit count and Item package quantity rows, and the selected variant. Number words become digits. Different counts of the same kind are an apparent inconsistency. A count of pieces against a count of packs is a note. The Unit count row often counts the pieces in a set (screws in a kit, a 10-piece set), not the number of products sold, so it is never the cause of an inconsistency: when it differs from another count that is only a note. An inconsistency needs the title, bullets or selected variant to give different pack or set counts themselves. "Pair" counts as 2 only for socks, earrings, gloves and similar items; for shoes it is one pair and differs from a plain count only as a note. "3 in 1" is not a pack.' };

const N = `(${NUM_WORD_RE})`;
const QTY = String.raw`\d+(?:\.\d+)?\s*(?:g|gm|gms|kg|ml|l|ltr|litre|oz)`;
const PACK_PATTERNS = [
  [new RegExp(String.raw`(?<![a-z])pack\s+of\s+${N}(?![\d])`, 'i'), 'pack'],
  [new RegExp(String.raw`(?<![a-z\d.])${N}\s*-?\s*pack(?:s)?(?![a-z])`, 'i'), 'pack'],
  [new RegExp(String.raw`(?<![a-z])set\s+of\s+${N}(?![\d])`, 'i'), 'set'],
  [new RegExp(String.raw`(?<![a-z])combo\s+(?:of\s+)?${N}(?![\d])`, 'i'), 'pack'],
  [new RegExp(String.raw`(?<![a-z\d.])${N}\s+(?:sets?|units?|nos\.?)(?![a-z])`, 'i'), 'pack'],
  [new RegExp(String.raw`(?<![a-z\d.])${N}\s*x\s*${QTY}`, 'i'), 'pack'],
  [new RegExp(String.raw`${QTY}\s*x\s*${N}(?![\d])`, 'i'), 'pack'],
  [new RegExp(String.raw`(?<![a-z\d.])${N}\s*-?\s*(?:pcs?\.?|pieces?|piece|count|ct)(?![a-z])`, 'i'), 'pieces']
];
const PAIR_RX = new RegExp(String.raw`(?<![a-z\d.])(?:${N}\s+pairs?|pair\s+of|a\s+pair)(?![a-z])`, 'i');
const PAIR_ITEMS_RX = /\b(?:socks?|earrings?|ear studs?|gloves?|cufflinks?|stockings?|anklets?|mittens?)\b/i;
const IN_ONE_RX = /^\s*-?\s*in[ -]?1\b/i;
const ROWS_EITHER = /^(?:number of items|quantity)$/i;
const ROWS_PIECES = /^number of pieces$/i;
const ROWS_UNIT_COUNT = /^unit count$/i;
const ROW_PACK = /^item package quantity$/i;
const PLAIN_COUNT_RX = /^\s*(\d+)(?:\.0+)?\s*(?:count|pieces?|units?|pcs?|nos\.?|items?)?\s*$/i;
const VARIANT_DIMS = ['item_package_quantity', 'number_of_items', 'size_name', 'style_name'];

function packFromText(text, ctx, source, pairItem) {
  const out = [];
  const t = String(text);
  for (const [rx, kind0] of PACK_PATTERNS) {
    const g = new RegExp(rx.source, rx.flags + 'g');
    for (const m of t.matchAll(g)) {
      const n = wordToNumber(m[1]);
      if (n == null || n < 1 || n > 1000) continue;
      if (IN_ONE_RX.test(t.slice(m.index + m[0].length, m.index + m[0].length + 8))) continue;
      const kind = kind0 === 'set' ? (n >= 6 ? 'pieces' : 'pack') : kind0;
      out.push({ count: n, kind, raw: m[0].trim(), index: m.index });
    }
  }
  const pg = new RegExp(PAIR_RX.source, 'gi');
  for (const m of t.matchAll(pg)) {
    const n = m[1] ? wordToNumber(m[1]) : 1;
    if (n == null) continue;
    if (pairItem) out.push({ count: n * 2, kind: 'pack', raw: m[0].trim(), index: m.index });
    else out.push({ count: n, kind: 'pack', unit: 'pair', raw: m[0].trim(), index: m.index });
  }
  return out;
}
function packReadings(ctx) {
  const out = [];
  const pairItem = PAIR_ITEMS_RX.test(ctx.facts.titleText || '') || (ctx.facts.breadcrumb || []).some((b) => PAIR_ITEMS_RX.test(b));
  for (const dim of VARIANT_DIMS) {
    const text = ctx.selected(dim);
    if (!text) continue;
    const plain = PLAIN_COUNT_RX.exec(text);
    if (plain && (dim === 'item_package_quantity' || dim === 'number_of_items')) { out.push(rd('pack', { count: parseInt(plain[1], 10), kind: dim === 'item_package_quantity' ? 'pack' : 'either' }, text, variantSource(dim))); continue; }
    for (const p of packFromText(text, ctx, variantSource(dim), pairItem)) out.push(rd('pack', { count: p.count, kind: p.kind, unit: p.unit }, p.raw, variantSource(dim)));
  }
  for (const row of ctx.rows) {
    const either = ROWS_EITHER.test(row.key); const pack = ROW_PACK.test(row.key); const pieces = ROWS_PIECES.test(row.key); const unitCount = ROWS_UNIT_COUNT.test(row.key);
    if (!either && !pack && !pieces && !unitCount) continue;
    const m = PLAIN_COUNT_RX.exec(row.value);
    if (m) out.push(rd('pack', { count: parseInt(m[1], 10), kind: either ? 'either' : unitCount ? 'unitcount' : pieces ? 'pieces' : 'pack' }, row.value, row.source));
  }
  out.push(...freeReadings(ctx, /[\s\S]+/, (h, source, clause) => {
    if (source.id !== 'title' && source.id !== 'bullets' && source.id !== 'cart') return null;
    return packFromText(clause, ctx, source, pairItem).map((p) => rd('pack', { count: p.count, kind: p.kind, unit: p.unit }, p.raw, source));
  }, { ownNegator: true, withCart: true }));
  return out;
}
function packRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x.count === y.count) return 'same';
  if (x.kind === 'unitcount' || y.kind === 'unitcount') return 'adjacent';
  if (x.unit === 'pair' || y.unit === 'pair') return 'adjacent';
  if (x.kind === 'either' || y.kind === 'either') {
    const other = x.kind === 'either' ? y : x;
    return other.kind === 'pieces' ? 'adjacent' : 'conflict';
  }
  return x.kind === y.kind ? 'conflict' : 'adjacent';
}
export const CHECK_PACK = {
  id: 'pack', attr: 'pack', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const out = decide(packReadings(ctx), packRelation);
    const f = toFinding('pack', out, PACK_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; ${a.value.kind === 'unitcount' || b.value.kind === 'unitcount' ? 'Unit Count often counts the pieces in a set rather than the number of products sold.' : 'a count of pieces and a count of packs may both be right.'}` });
    if (f.tier === 'note' && out.head && (out.head.a.value.kind === 'unitcount' || out.head.b.value.kind === 'unitcount')) f.cautions = [...f.cautions, 'unit-count'];
    return f;
  }
};
