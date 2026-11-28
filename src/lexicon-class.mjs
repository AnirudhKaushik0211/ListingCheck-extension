// Product-noun lexicon and class hierarchy for the product-class check. Vocabulary builds on the owner's sibling listing project (SHOES, CHAIR, TABLE, SOFA).
// Each leaf class has a group (siblings share a group) and a dept (the category it belongs to).
const LEAVES = [
  ['shoes', 'footwear', 'footwear', ['shoe', 'shoes', 'sneakers', 'sneaker', 'trainers', 'loafers', 'formal shoes', 'sports shoes', 'running shoes']],
  ['sandals', 'footwear', 'footwear', ['sandal', 'sandals', 'floaters', 'flip flops', 'slides', 'sliders', 'slippers']],
  ['boots', 'footwear', 'footwear', ['boot', 'boots']],
  ['heels', 'footwear', 'footwear', ['heels', 'pumps', 'stilettos', 'wedges']],
  ['flats', 'footwear', 'footwear', ['flats', 'ballerinas']],
  ['tshirt', 'tops', 'apparel', ['t shirt', 'tee shirt', 'tee', 'tshirt', 'graphic tee']],
  ['polo', 'tops', 'apparel', ['polo', 'polo shirt', 'polo t shirt']],
  ['henley', 'tops', 'apparel', ['henley', 'henley shirt']],
  ['shirt', 'tops', 'apparel', ['shirt']],
  ['kurta', 'tops', 'apparel', ['kurta', 'kurti']],
  ['top', 'tops', 'apparel', ['top', 'tank top', 'blouse']],
  ['sweater', 'tops', 'apparel', ['sweater', 'pullover', 'cardigan', 'hoodie', 'sweatshirt']],
  ['jacket', 'tops', 'apparel', ['jacket', 'blazer', 'coat', 'windcheater']],
  ['jeans', 'bottoms', 'apparel', ['jeans', 'denim']],
  ['trousers', 'bottoms', 'apparel', ['trousers', 'pants', 'chinos']],
  ['shorts', 'bottoms', 'apparel', ['shorts']],
  ['leggings', 'bottoms', 'apparel', ['leggings', 'jeggings', 'track pants', 'joggers', 'pyjama']],
  ['dress', 'dresses', 'apparel', ['dress', 'gown', 'jumpsuit']],
  ['saree', 'dresses', 'apparel', ['saree', 'sari']],
  ['lehenga', 'dresses', 'apparel', ['lehenga']],
  ['socks', 'innerwear', 'apparel', ['socks']],
  ['innerwear', 'innerwear', 'apparel', ['vest', 'briefs', 'boxers', 'bra']],
  ['chair', 'seating', 'furniture', ['chair', 'armchair', 'recliner', 'office chair']],
  ['sofa', 'seating', 'furniture', ['sofa', 'couch', 'loveseat', 'sectional', 'settee']],
  ['stool', 'seating', 'furniture', ['stool', 'pouf', 'ottoman']],
  ['bench', 'seating', 'furniture', ['bench']],
  ['table', 'tables', 'furniture', ['table', 'dining table', 'coffee table', 'side table', 'study table', 'desk', 'nightstand', 'console']],
  ['bed', 'beds', 'furniture', ['bed', 'bed frame', 'bedframe', 'platform bed', 'cot', 'bunk bed', 'divan', 'charpai']],
  ['mattress', 'beds', 'furniture', ['mattress']],
  ['wardrobe', 'storage', 'furniture', ['wardrobe', 'almirah']],
  ['shelf', 'storage', 'furniture', ['shelf', 'shelves', 'bookcase', 'bookshelf', 'rack', 'shoe rack']],
  ['cabinet', 'storage', 'furniture', ['cabinet', 'cupboard', 'chest of drawers', 'sideboard', 'shoe cabinet']],
  ['cookware', 'cookware', 'kitchen', ['pan', 'kadhai', 'cooker', 'pot', 'tawa']],
  ['drinkware', 'cookware', 'kitchen', ['bottle', 'flask', 'mug', 'cup', 'glass', 'tumbler']],
  ['storage_kitchen', 'cookware', 'kitchen', ['container', 'jar', 'lunch box']],
  ['appliance_kitchen', 'cookware', 'kitchen', ['mixer', 'grinder', 'kettle', 'toaster', 'blender', 'air fryer']],
  ['cable', 'accessories', 'electronics', ['cable', 'charging cable']],
  ['charger', 'accessories', 'electronics', ['charger', 'adapter', 'power bank']],
  ['case', 'accessories', 'electronics', ['case', 'back cover', 'screen guard', 'tempered glass']],
  ['audio', 'accessories', 'electronics', ['earphones', 'headphones', 'earbuds', 'speaker']],
  ['lamp', 'decor', 'home', ['lamp', 'table lamp', 'light', 'lantern']],
  ['curtain', 'decor', 'home', ['curtain', 'drapes']],
  ['cushion', 'decor', 'home', ['cushion cover', 'cushion']],
  ['rug', 'decor', 'home', ['rug', 'carpet', 'mat', 'doormat']],
  ['bedsheet', 'decor', 'home', ['bedsheet', 'bed sheet', 'bedding', 'comforter']],
  ['decor', 'decor', 'home', ['vase', 'frame', 'wall art', 'showpiece', 'clock']]
];
export const ACCESSORY_HEADS = ['cover', 'covers', 'cushion', 'lamp', 'rack', 'stand', 'holder', 'organiser', 'organizer', 'mat', 'pad', 'polish', 'cleaner', 'brush', 'spray', 'cream', 'laces', 'insole', 'insoles', 'horn', 'bag', 'box', 'tree', 'hanger', 'protector', 'leg', 'legs', 'wheel', 'wheels', 'caster', 'casters', 'slider', 'sliders', 'cap', 'caps'];
export const LEAF_INFO = Object.fromEntries(LEAVES.map(([id, group, dept]) => [id, { group, dept }]));
const SPECIFIC = new Set(['polo', 'henley']);
const CONJ_RE = /^(?:cum|and|&|\+)$/;
const NUMBER_BEFORE_RE = /(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|x)\s*$/i;
const escCls = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Phrase table: leaf phrases first at equal length so "table lamp" is a lamp (leaf) and not an accessory of a table.
const PHRASES = [
  ...LEAVES.flatMap(([id, , , nouns]) => nouns.map((n) => ({ phrase: n, leaf: id }))),
  ...ACCESSORY_HEADS.map((h) => ({ phrase: h, acc: h }))
].sort((a, b) => b.phrase.length - a.phrase.length || (a.leaf ? -1 : 1));
const CLASS_PHRASE_RX = PHRASES.map((p) => ({ ...p, rx: new RegExp('(?<![a-z])' + escCls(p.phrase).replace(/ /g, '[ ]') + '(?:es|s)?(?![a-z])', 'g') }));
const prepare = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Cuts a title at the first of: for, with, dash, comma, pipe, bracket, in, by, plus. */
export function headPhrase(title) {
  const t = String(title || '').normalize('NFKC');
  const cut = /\s(?:for|with|in|by)\s|\s[-\u2013\u2014]\s|,|\||\(|\s\+\s/i.exec(t);
  return cut ? t.slice(0, cut.index) : t;
}
/**
 * Reads a phrase into { classes: [leaf ids], accessory: { head, modifier } | null, depts: [] }.
 * The head noun is the rightmost match not preceded by a number ("4 chairs"). Nouns joined by cum, and, & or + (or sitting side by side) are all kept.
 */
export function classify(phrase) {
  const s = prepare(phrase);
  const taken = new Array(s.length).fill(false);
  const found = [];
  for (const p of CLASS_PHRASE_RX) {
    p.rx.lastIndex = 0;
    for (const m of s.matchAll(p.rx)) {
      const a = m.index; const b = m.index + m[0].length;
      if (taken.slice(a, b).some(Boolean)) continue;
      for (let i = a; i < b; i++) taken[i] = true;
      if (NUMBER_BEFORE_RE.test(s.slice(0, a))) continue;
      found.push({ start: a, end: b, leaf: p.leaf || null, acc: p.acc || null });
    }
  }
  found.sort((x, y) => x.start - y.start);
  if (!found.length) return { classes: [], accessory: null, depts: [] };
  const last = found[found.length - 1];
  if (last.acc) {
    const prev = [...found].reverse().find((f) => f.leaf);
    return { classes: [], accessory: { head: last.acc.replace(/s$/, ''), modifier: prev ? prev.leaf : null }, depts: prev ? [LEAF_INFO[prev.leaf].dept] : [] };
  }
  const set = [last.leaf];
  // Walk left over leaf nouns that are adjacent or joined by a conjunction.
  let i = found.length - 1;
  while (i > 0) {
    const cur = found[i]; const prev = found[i - 1];
    const gap = s.slice(prev.end, cur.start).trim();
    if (prev.leaf && (gap === '' || CONJ_RE.test(gap))) { set.push(prev.leaf); i -= 1; } else break;
  }
  // A named garment type anywhere in the head ('Polo Shirts Casual Collared Shirt') is part of the class: polo shirt = polo.
  for (const f of found) if (f.leaf && SPECIFIC.has(f.leaf)) set.push(f.leaf);
  const classes = [...new Set(set)];
  return { classes, accessory: null, depts: [...new Set(classes.map((c) => LEAF_INFO[c].dept))] };
}
/** Head noun reading of a product title. */
export function titleClasses(title) { return classify(headPhrase(title)); }
/** For category.mjs: { depts } of a title's head phrase. */
export function classesIn(text, opts = {}) {
  return classify(opts.head ? headPhrase(text) : text);
}
/** Relation between two readings from classify(): same, adjacent (note), conflict, or null when either is empty. */
export function classRelation(a, b) {
  const empty = (x) => !x || (!x.classes.length && !x.accessory);
  if (empty(a) || empty(b)) return null;
  if (a.accessory && b.accessory) return a.accessory.head === b.accessory.head ? 'same' : 'adjacent';
  if (a.accessory || b.accessory) {
    const acc = (a.accessory || b.accessory); const main = a.accessory ? b : a;
    return acc.modifier && main.classes.includes(acc.modifier) ? 'adjacent' : 'conflict';
  }
  if (a.classes.some((c) => b.classes.includes(c))) return 'same';
  const groupsA = a.classes.map((c) => LEAF_INFO[c].group); const groupsB = b.classes.map((c) => LEAF_INFO[c].group);
  return groupsA.some((g) => groupsB.includes(g)) ? 'adjacent' : 'conflict';
}
