import { fragmentOf } from './units.mjs';
// Colour families, name map and adjacency. Families, prototypes, near sets and names come from the owner's sibling listing project (src/families.json there), extended.
export const FAMILIES = ['black', 'white', 'grey', 'brown', 'beige', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
export const PROTOTYPES = {
  black: [25, 25, 25], white: [245, 245, 245], grey: [128, 128, 128], brown: [110, 70, 40], beige: [225, 205, 170], red: [200, 30, 40],
  orange: [240, 130, 30], yellow: [240, 215, 50], green: [40, 140, 60], blue: [35, 65, 160], purple: [130, 60, 150], pink: [240, 130, 170]
};
const NEAR = {
  black: ['grey', 'brown', 'blue'], white: ['beige', 'grey'], grey: ['black', 'white', 'blue'], brown: ['black', 'beige', 'orange', 'red'],
  beige: ['white', 'brown', 'yellow'], red: ['pink', 'orange', 'brown', 'purple'], orange: ['red', 'yellow', 'brown'], yellow: ['orange', 'beige', 'green'],
  green: ['blue', 'yellow'], blue: ['purple', 'green', 'black', 'grey'], purple: ['blue', 'pink', 'red'], pink: ['red', 'purple']
};
/** Symmetric closure of the near sets: used to decide whether a photo family agrees with a stated family. */
export const PHOTO_ADJ = (() => {
  const m = {};
  for (const f of FAMILIES) m[f] = new Set(NEAR[f]);
  for (const f of FAMILIES) for (const g of NEAR[f]) m[g].add(f);
  return m;
})();
/** Name pairs that read as neighbouring colours in a listing text (a note, not an inconsistency). */
const NAME_ADJ_PAIRS = [['white', 'beige'], ['beige', 'brown'], ['grey', 'black'], ['red', 'pink'], ['red', 'orange'], ['orange', 'yellow'], ['yellow', 'beige'], ['purple', 'pink'], ['blue', 'green'], ['blue', 'purple']];
export const NAME_ADJ = new Set(NAME_ADJ_PAIRS.flatMap(([a, b]) => [a + '~' + b, b + '~' + a]));
export const NAME_MAP = {
  black: 'black', jet: 'black', ebony: 'black', onyx: 'black',
  white: 'white', ivory: 'white', snow: 'white', 'off white': 'white', 'off-white': 'white',
  grey: 'grey', gray: 'grey', silver: 'grey', charcoal: 'grey', slate: 'grey', graphite: 'grey', gunmetal: 'grey', 'steel grey': 'grey',
  brown: 'brown', tan: 'brown', chocolate: 'brown', coffee: 'brown', espresso: 'brown', walnut: 'brown', cognac: 'brown', mocha: 'brown', chestnut: 'brown', bronze: 'brown', cocoa: 'brown', wenge: 'brown', teak: 'brown',
  beige: 'beige', cream: 'beige', khaki: 'beige', taupe: 'beige', sand: 'beige', camel: 'beige', natural: 'beige', nude: 'beige',
  red: 'red', maroon: 'red', burgundy: 'red', wine: 'red', crimson: 'red', cherry: 'red', scarlet: 'red',
  orange: 'orange', rust: 'orange', coral: 'orange', peach: 'orange', terracotta: 'orange',
  yellow: 'yellow', mustard: 'yellow', gold: 'yellow', golden: 'yellow', lemon: 'yellow',
  green: 'green', olive: 'green', emerald: 'green', lime: 'green', sage: 'green', mint: 'green', forest: 'green', 'bottle green': 'green', mehendi: 'green',
  blue: 'blue', rinse: 'blue', stonewash: 'blue', 'stone wash': 'blue', 'dark wash': 'blue', 'medium wash': 'blue', 'light wash': 'blue', navy: 'blue', 'navy blue': 'blue', teal: 'blue', turquoise: 'blue', cyan: 'blue', aqua: 'blue', cobalt: 'blue', denim: 'blue', indigo: 'blue', azure: 'blue', 'sky blue': 'blue', 'royal blue': 'blue',
  purple: 'purple', violet: 'purple', lavender: 'purple', plum: 'purple', lilac: 'purple', mauve: 'purple',
  pink: 'pink', rose: 'pink', 'rose gold': 'pink', magenta: 'pink', fuchsia: 'pink', blush: 'pink'
};
export const MULTI_WORDS = ['multicolor', 'multicolour', 'multi-color', 'multi-colour', 'multicolored', 'multicoloured', 'multi color', 'multi colour', 'multi', 'assorted', 'mixed', 'rainbow', 'multiple', 'combo of colours', 'combo of colors'];
// Structured sources only: these read as colours in a swatch or a Colour row, never in running text.
const STRUCTURED_ONLY = new Set(['natural', 'nude']);
const NOT_COLOUR_NEXT = new Set(['table', 'tables', 'mug', 'cup', 'maker', 'machine', 'glass', 'glasses', 'rack', 'bottle', 'cooler', 'oil', 'juice', 'paper', 'water', 'tea', 'flavour', 'flavor', 'scent', 'fragrance', 'essence', 'mala', 'standard', 'cake', 'beans', 'powder', 'cream', 'lamp', 'stand', 'holder']);
const WOOD_NAMES = new Set(['cherry', 'rose', 'walnut', 'teak']);
const escCol = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME_KEYS = [...Object.keys(NAME_MAP), ...MULTI_WORDS].sort((a, b) => b.length - a.length);
const NAME_RX = new RegExp('(?<![a-z])(?:' + NAME_KEYS.map(escCol).join('|') + ')(?![a-z])', 'gi');
const MULTI_SET = new Set(MULTI_WORDS);
/** Colour mentions in a text: [{ family, raw, index }], family 'multi' for assorted words. structured: swatch or Colour row text. */
export function colourMentions(text, structured = false) {
  const src = String(text || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'");
  const out = [];
  for (const m of src.matchAll(NAME_RX)) {
    const key = m[0].toLowerCase();
    const after = /^\s*([a-z-]+)/i.exec(src.slice(m.index + m[0].length));
    const next = after ? after[1].toLowerCase() : '';
    const prev = /([a-z-]+)\s*$/i.exec(src.slice(0, m.index));
    const prevWord = prev ? prev[1].toLowerCase() : '';
    // A colour word inside a model number, a waist x inseam size or a brand or line name is not a colour (0.3.2).
    if (fragmentOf(src, m.index, m.index + m[0].length, ['sku', 'wxl', 'brand'])) continue;
    if (MULTI_SET.has(key)) { out.push({ family: 'multi', raw: m[0], index: m.index }); continue; }
    if (!structured) {
      if (STRUCTURED_ONLY.has(key)) continue;
      if (NOT_COLOUR_NEXT.has(next)) continue;
      if (WOOD_NAMES.has(key) && next === 'wood') continue;
      if (key === 'cream' && prevWord === 'ice') continue;
      if (key === 'rinse' && (prevWord === 'no' || next === 'free' || next === 'off')) continue;
      if (key === 'rose' && next === 'gold') continue;
      if (key === 'gold' && prevWord === 'rose') continue;
    } else if (key === 'gold' && prevWord === 'rose') continue;
    out.push({ family: NAME_MAP[key], raw: m[0], index: m.index });
  }
  return out;
}
