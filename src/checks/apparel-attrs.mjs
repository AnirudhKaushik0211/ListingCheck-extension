// Sleeve, closure and pattern: the details rows against title, bullets and description.
import { rd, decide, toFinding, freeReadings } from '../finding.mjs';

const SLEEVE_RULE = { id: 'sleeve', title: 'Sleeve', text: 'Reads sleeve length (full, half, three-quarter, sleeveless) from the Sleeve type row, title, bullets and description. Full against half or sleeveless, and half against sleeveless, are apparent inconsistencies. Three-quarter against full or half is a note. A vague row value such as "regular sleeve" against an explicit length is a note.' };
const CLOSURE_RULE = { id: 'closure', title: 'Closure', text: 'Reads the closure (zip, button, lace-up, slip-on, hook and loop, buckle, snap, drawstring) from the Closure type row, title, bullets and description. Lace-up, slip-on and hook and loop against each other are apparent inconsistencies. Zip with button, and buckle with slip-on, are notes. Other differences are an apparent inconsistency only when a row names one closure and the text names another with the word closure or fastening; otherwise a note.' };
const PATTERN_RULE = { id: 'pattern', title: 'Pattern', text: 'Reads the pattern (solid, striped, checked, floral, polka dot, geometric, animal, printed) from the Pattern row, title, bullets and description. Solid against any pattern is an apparent inconsistency; so are most other different patterns. Striped with checked is a note, and printed is compatible with floral, dotted, geometric and animal. "Solid" before wood, steel or similar, and "contrast stripes" on a solid garment, are not patterns.' };

const SLEEVE = [
  ['three_quarter', /(?<![a-z\d])(?:3\/4|three[ -]?quarter)[ -]?(?:sleeves?|sleeved)|three-quarter|elbow[ -]length/i],
  ['full', /(?<![a-z])(?:full|long)[ -]?(?:sleeves?|sleeved)(?![a-z])/i],
  ['half', /(?<![a-z])(?:half|short|cap)[ -]?(?:sleeves?|sleeved)(?![a-z])/i],
  ['sleeveless', /(?<![a-z])(?:sleeveless|tank top|no sleeves?)(?![a-z])/i]
];
const SLEEVE_ROW_EXTRA = [['full', /^long$/i], ['half', /^short$/i], ['vague', /(?:regular|standard|normal)\s+sleeves?/i]];
const CLOSURE = [
  ['lace_up', /(?<![a-z])(?:lace[ -]?up|laces?|shoe ?lace|lace closure)(?![a-z])/i],
  ['slip_on', /(?<![a-z])(?:slip[ -]?on|pull[ -]?on|laceless)(?![a-z])/i],
  ['velcro', /(?<![a-z])(?:velcro|hook (?:and|&) loop|touch fastening)(?![a-z])/i],
  ['zip', /(?<![a-z])(?:zip(?:per)?(?:[ -]up)?(?: closure| fastening| front)?|full zip)(?![a-z])/i],
  ['button', /(?<![a-z])(?:button(?:s|ed)?(?:[ -]?down|[ -]?up| closure| front| fastening)?)(?![a-z])/i],
  ['buckle', /(?<![a-z])(?:buckle(?: closure| fastening| strap)?|belt closure)(?![a-z])/i],
  ['snap', /(?<![a-z])(?:snap(?: closure| button)?|press stud|popper)(?![a-z])/i],
  ['drawstring', /(?<![a-z])(?:drawstring|elastic waist)(?![a-z])/i]
];
// Free text is stricter than rows: a bare "zip" or "button" must carry closure, fastening, front, up or down.
const CLOSURE_FREE = [
  ['lace_up', /(?<![a-z])(?:lace[ -]?up|lace closure|shoe ?laces?)(?![a-z])/i],
  ['slip_on', /(?<![a-z])(?:slip[ -]?on|pull[ -]?on|laceless)(?![a-z])/i],
  ['velcro', /(?<![a-z])(?:velcro|hook (?:and|&) loop|touch fastening)(?![a-z])/i],
  ['zip', /(?<![a-z])(?:zip(?:per)?[ -]?up|full zip|zip(?:per)? (?:closure|fastening|front)|front zip)(?![a-z])/i],
  ['button', /(?<![a-z])(?:button[ -]?down|button[ -]?up|button (?:closure|front|fastening)|front button)(?![a-z])/i],
  ['buckle', /(?<![a-z])buckle (?:closure|fastening|strap)(?![a-z])/i],
  ['snap', /(?<![a-z])(?:snap (?:closure|button)|press stud|popper)(?![a-z])/i],
  ['drawstring', /(?<![a-z])(?:drawstring|elastic waist)(?![a-z])/i]
];
const PATTERN = [
  ['solid', /(?<![a-z])(?:solid\s+(?:colou?rs?|pattern|design|print)|solid(?=\s+(?:[a-z-]+\s+){0,3}(?:shirt|t-?shirt|tee|polo|dress|top|kurta|kurti|hoodie|jacket|trousers|jeans|shorts)s?(?![a-z]))|plain(?!\s+(?:weave|cotton|sheet|water|text|paper)))(?![a-z])/i],
  ['striped', /(?<![a-z])(?:stripe[ds]?|stripes|pin ?stripes?|pinstriped)(?![a-z])/i],
  ['checked', /(?<![a-z])(?:checked|checks|plaid|gingham|tartan|houndstooth|check (?:pattern|print|design))(?![a-z])/i],
  ['floral', /(?<![a-z])(?:floral|flowers?)(?![a-z])/i],
  ['polka_dot', /(?<![a-z])(?:polka(?: dots?)?|dotted)(?![a-z])/i],
  ['geometric', /(?<![a-z])(?:geometric|abstract)(?![a-z])/i],
  ['animal', /(?<![a-z])(?:leopard|zebra|animal print|snake print)(?![a-z])/i],
  ['printed', /(?<![a-z])(?:printed|print|graphic|motif|tie[ -]?dye|paisley|camouflage|camo)(?![a-z])/i]
];
const PATTERN_ROW = [['solid', /^(?:solid|plain)$/i], ...PATTERN];
const SOLID_WORD_NEXT = /^\s*(?:wood|oak|teak|sheesham|brass|steel|metal|aluminium|state|surface|top|base|body|rubber|construction|fuel|food|gold|silver)\b/i;
const CONTRAST_RX = /\b(?:contrast|collar|cuff|sleeve|side|trim|piping|detail|logo|chest)\b/i;

function rowClass(table, value) {
  for (const [cls, rx] of table) { const m = rx.exec(value); if (m) return { cls, raw: m[0] }; }
  return null;
}
function freeClasses(ctx, attr, table, guard) {
  const out = [];
  for (const [cls, rx] of table) {
    out.push(...freeReadings(ctx, rx, (h, source, clause) => {
      if (guard && guard(cls, h, clause)) return null;
      return rd(attr, cls, h.raw, source, { phrase: /closure|fastening|front/i.test(clause) });
    }, { only: ['title', 'bullets', 'description', 'aplus'] }));
  }
  return out;
}
function rowReadings(ctx, attr, rowRx, table, extra = []) {
  const out = [];
  for (const row of ctx.rowsLike(rowRx)) {
    const c = rowClass([...extra, ...table], row.value);
    if (c) out.push(rd(attr, c.cls, row.value, row.source, { row: true }));
  }
  return out;
}

function sleeveRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  if (x === 'vague' || y === 'vague') return (x === 'vague' ? a : b).q.row ? 'adjacent' : null;
  const k = [x, y].sort().join('~');
  if (k === 'full~three_quarter' || k === 'half~three_quarter') return 'adjacent';
  return 'conflict';
}
export const CHECK_SLEEVE = {
  id: 'sleeve', attr: 'sleeve', categories: ['apparel'],
  run(facts, ctx) {
    const readings = [...rowReadings(ctx, 'sleeve', /^sleeve(?:\s*(?:type|length))?$/i, SLEEVE, SLEEVE_ROW_EXTRA), ...freeClasses(ctx, 'sleeve', SLEEVE)];
    return toFinding('sleeve', decide(readings, sleeveRelation), SLEEVE_RULE);
  }
};

function closureRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  const k = [x, y].sort().join('~');
  if (['lace_up~slip_on', 'lace_up~velcro', 'slip_on~velcro'].includes(k)) return 'conflict';
  if (k === 'button~zip' || k === 'buckle~slip_on') return 'adjacent';
  const row = a.q.row ? a : b.q.row ? b : null;
  const other = row === a ? b : a;
  if (row && !other.q.row && other.q.phrase) return 'conflict';
  return 'adjacent';
}
export const CHECK_CLOSURE = {
  id: 'closure', attr: 'closure', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const readings = [...rowReadings(ctx, 'closure', /^(?:closure(?:\s*type)?|fastening)$/i, CLOSURE), ...freeClasses(ctx, 'closure', CLOSURE_FREE)];
    return toFinding('closure', decide(readings, closureRelation), CLOSURE_RULE);
  }
};

function patternGuard(cls, h, clause) {
  if (cls === 'solid' && SOLID_WORD_NEXT.test(clause.slice(h.index + h.m[0].length))) return true;
  if (['striped', 'checked', 'printed', 'floral', 'polka_dot', 'geometric', 'animal'].includes(cls) && /(?<![a-z])solid(?![a-z])|(?<![a-z])plain(?![a-z])/i.test(clause) && CONTRAST_RX.test(clause)) return true;
  return false;
}
function patternRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  const k = [x, y].sort().join('~');
  if (k === 'checked~striped') return 'adjacent';
  if (x === 'printed' || y === 'printed') return ['floral', 'polka_dot', 'geometric', 'animal'].includes(x === 'printed' ? y : x) ? 'compatible' : 'conflict';
  return 'conflict';
}
export const CHECK_PATTERN = {
  id: 'pattern', attr: 'pattern', categories: ['apparel', 'footwear', 'home'],
  run(facts, ctx) {
    const readings = [...rowReadings(ctx, 'pattern', /^pattern(?:\s*type)?$/i, PATTERN_ROW), ...freeClasses(ctx, 'pattern', PATTERN, patternGuard)];
    return toFinding('pattern', decide(readings, patternRelation), PATTERN_RULE);
  }
};
