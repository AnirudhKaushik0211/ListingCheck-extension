(() => {
'use strict';
const BUILD_INFO = Object.freeze({"version":"0.3.2"});
// ---- text ----
// Text helpers. Pure functions; page text is untrusted and only ever handled as strings.

const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'TABLE', 'SECTION', 'BR', 'DL', 'DT', 'DD', 'ARTICLE', 'HEADER', 'FOOTER']);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Strip bidi marks and control characters, turn no-break spaces into spaces, collapse whitespace. */
function normalizeText(s) {
  if (typeof s !== 'string') return '';
  return s.replace(INVISIBLE_RE, '').replace(CONTROL_RE, '').replace(/\u00A0/g, ' ')
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function clip(str, n) {
  const s = typeof str === 'string' ? str : '';
  return s.length > n ? s.slice(0, n) : s;
}

/** Text of an element. Block elements are separated by newlines; script/style/svg subtrees are skipped. */
function textOf(el, maxChars = 40000) {
  if (!el) return '';
  const parts = [];
  let size = 0;
  const walk = (node) => {
    if (size > maxChars) return;
    if (node.nodeType === 3) { parts.push(node.nodeValue); size += node.nodeValue.length; return; }
    if (node.nodeType !== 1) return;
    const tag = String(node.tagName).toUpperCase();
    if (SKIP_TAGS.has(tag)) return;
    const block = BLOCK_TAGS.has(tag);
    const cell = tag === 'TD' || tag === 'TH';
    if (block) parts.push('\n');
    else if (cell) parts.push(' ');
    for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
    if (block) parts.push('\n');
    else if (cell) parts.push(' ');
  };
  walk(el);
  return normalizeText(parts.join(''));
}

// ---- urls ----
// Amazon.in and Amazon.com product URL recognition. One place decides which URLs are product pages and what their ASIN is.
// The manifest match and exclude patterns are kept consistent with this by tests/manifest.test.mjs.
const MARKETS = { 'www.amazon.in': 'in', 'amazon.in': 'in', 'm.amazon.in': 'in', 'www.amazon.com': 'com', 'amazon.com': 'com', 'm.amazon.com': 'com' };
/** 'in' or 'com' for a supported host, otherwise null. */
function marketOf(hostname) {
  return Object.prototype.hasOwnProperty.call(MARKETS, hostname) ? MARKETS[hostname] : null;
}
const ASIN = '([A-Z0-9]{10})';
const PATH_FORMS = [
  new RegExp(`^/(?:[^/]+/)?dp/${ASIN}(?:/|$)`),
  new RegExp(`^/(?:[^/]+/)?product/${ASIN}(?:/|$)`),
  new RegExp(`^/gp/product/${ASIN}(?:/|$)`),
  new RegExp(`^/gp/aw/d/${ASIN}(?:/|$)`),
  new RegExp(`^/gp/aw/dp/${ASIN}(?:/|$)`),
  new RegExp(`^/exec/obidos/ASIN/${ASIN}(?:/|$)`),
  new RegExp(`^/o/${ASIN}(?:/|$)`)
];
const QUERY_PATHS = ['/dp', '/gp/product', '/product', '/gp/aw/d'];
// Leading path prefixes that are never product pages. A prefix matches the whole path or a path below it.
const BLOCKED_PREFIXES = [
  '/gp/cart', '/cart', '/gp/buy', '/checkout', '/ap', '/gp/css', '/gp/your-account', '/your-account',
  '/gp/registry/wishlist', '/hz/wishlist', '/wishlist', '/s', '/gp/goldbox', '/deals', '/gp/bestsellers',
  '/product-reviews', '/gp/aw/c', '/gp/aw/ya', '/gp/aw/o'
];
const underPrefix = (path, prefix) => path === prefix || path.startsWith(prefix + '/');
function blocked(pathname) {
  if (BLOCKED_PREFIXES.some((p) => underPrefix(pathname, p))) return true;
  return /^\/.+\/checkout\//.test(pathname);
}
/** Returns the 10-character ASIN of a product URL, or null when the URL is not a product page. */
function asinFromUrl(hostname, pathname, search) {
  if (!marketOf(hostname) || typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
  if (blocked(pathname)) return null;
  for (const rx of PATH_FORMS) {
    const m = rx.exec(pathname);
    if (m) return m[1];
  }
  if (QUERY_PATHS.some((p) => underPrefix(pathname, p))) {
    const q = new URLSearchParams(search || '');
    for (const [k, v] of q) if (k.toLowerCase() === 'asin' && /^[A-Z0-9]{10}$/.test(v)) return v;
  }
  return null;
}
function isProductPage(hostname, pathname, search) {
  return asinFromUrl(hostname, pathname, search) !== null;
}

// ---- image-allow ----
// Allowlist for the one image the extension may download: the main product photo on Amazon's image server.
// Used by the page reader, the content script and the service worker.
const IMAGE_URL_RE = /^https:\/\/m\.media-amazon\.com\/images\/I\/[A-Za-z0-9%._+,\-]+\.(?:jpg|jpeg|png|webp)$/;
function isAllowedImageUrl(u) {
  return typeof u === 'string' && u.length <= 300 && IMAGE_URL_RE.test(u);
}
const SIZE_TOKEN_RE = /\._([A-Za-z0-9_,]+)_\.(jpg|jpeg|png|webp)$/;
/** Rewrites a size token (._SL1000_., ._SX679_., ._AC_SY300_SX300_.) to ._SL<px>_.; a URL with no size token is left unchanged. */
function sizedImageUrl(u, px) {
  if (typeof u !== 'string') return u;
  const m = SIZE_TOKEN_RE.exec(u);
  if (!m) return u;
  return u.slice(0, m.index) + '._SL' + Math.round(px) + '_.' + m[2];
}
/** The file name before the first dot: the image id. */
function imageIdOf(u) {
  return (String(u).split('/').pop() || '').split('.')[0];
}

// ---- units ----
// Whole-unit parsing (0.3.2). Before a check accepts a match it asks whether the matched text is a fragment of a larger unit; if it is,
// the fragment is not a claim. Rule-based and local: there is no language model in ListingCheck.
// Units: waist x inseam sizes, size + system, ranges, numbers with units, modifier compounds (non-stretch, sugar-free, leather-look),
// possessives (women's), model numbers and SKUs, and brand or line names that contain attribute words.
const BRAND_GUARD = ['Gold Label', 'Red Tape', 'Blue Star', 'Black Diamond', 'Green Tea', 'Silver Jeans', 'White Stag'];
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
function unitsIn(text) {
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
function fragmentOf(text, start, end, kinds = null) {
  for (const u of unitsIn(text)) {
    if (kinds && !kinds.includes(u.kind)) continue;
    if (u.start <= start && end <= u.end && (u.start < start || end < u.end)) return u;
  }
  return null;
}
/** The span widened to the end of a unit it runs into, so the phrase shown is the whole unit ("women's workwear", not "women's w"). */
function wholeSpan(text, start, end) {
  let e = end;
  for (const u of unitsIn(text)) if (u.start < e && u.end > e && u.start >= start) e = u.end;
  const t = String(text || '');
  while (e < t.length && /[a-z0-9]/i.test(t[e]) && e > 0 && /[a-z0-9]/i.test(t[e - 1])) e++;
  return [start, e];
}

// ---- clauses ----
// Clause filters: negation, comparison, disclaimer, question. Adapted from ClaimCheck 0.3.2 (clause logic only).
// Free text is split into clauses; extractors call usable(clause) first, then blockedBefore(text before a match).
/** Splits text after . ; ! ? newline | and bullet marks, keeping decimal points. Curly apostrophes become straight ones. */
function clauses(text) {
  return String(text || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'")
    .split(/(?<=[.;!?\n|\u2022])(?!\d)/).map((c) => c.trim()).filter(Boolean);
}
const NEGATION_RE = /\b(?:not|isn't|aren't|never|doesn't|does not|don't|do not|without|no)\b/i;
const PREFIX_NEGATION_RE = /\b(?:non|un|anti)[\s-]*$/i;
const COMPARISON_RE = /\b(?:unlike|compared\s+(?:to|with)|than|versus|vs\.?|instead\s+of|as\s+opposed\s+to|other\s+brands?|ordinary\s+brands?|similar\s+to|looks?\s+like|feels?\s+like|resembles?|alternative\s+to|replaces?|better\s+than|just\s+like)\b/i;
const DISCLAIMER_RE = /\b(?:disclaimer|may\s+contain|actual\s+product|images?\s+(?:shown|for\s+illustration)|we\s+strive|also\s+available|available\s+in|variants?|colou?r\s+may\s+vary|slight(?:ly)?\s+(?:variation|differ)|shade\s+may|model\s+(?:is|wears|wearing|height)|wearing\s+size|gift(?:s|ing)?\s+for|perfect\s+gift|ideal\s+gift|size\s+chart|measurements?\s+(?:may|are)|(?:\d+\s?(?:cm|in)\s+)?tolerance)\b/i;
const NEGATION_WINDOW = 20;
/** False for questions and disclaimer wording. */
function usable(clause) {
  const c = String(clause || '');
  return !c.trim().endsWith('?') && !DISCLAIMER_RE.test(c);
}
/** True when the text before a match negates or compares it. prefixNeg also tests non-/un-/anti- directly before the match. */
function blockedBefore(before, prefixNeg = false) {
  const b = String(before || '');
  if (NEGATION_RE.test(b.slice(-NEGATION_WINDOW)) || COMPARISON_RE.test(b)) return true;
  return prefixNeg && PREFIX_NEGATION_RE.test(b);
}
/** All matches of rx in a clause that are not negated or compared. Returns [{ m, raw, index, before }]. */
function hits(clause, rx, opts = {}) {
  const g = new RegExp(rx.source, rx.flags.replace('g', '') + 'g');
  const out = [];
  for (const m of String(clause).matchAll(g)) {
    if (m[0].length === 0) continue;
    // Whole-unit parsing (0.3.2): a match inside a larger unit ('29' in '29W x 30L', 'stretch' in 'non-stretch') is not a claim.
    if (fragmentOf(clause, m.index, m.index + m[0].length)) continue;
    const before = clause.slice(0, m.index);
    if (!opts.ownNegator && blockedBefore(before, opts.prefixNeg)) continue;
    if (opts.ownNegator && (COMPARISON_RE.test(before) || (opts.prefixNeg && PREFIX_NEGATION_RE.test(before)))) continue;
    const [s, e] = wholeSpan(clause, m.index, m.index + m[0].length);
    out.push({ m, raw: clause.slice(s, e).slice(0, 60), index: m.index, before });
  }
  return out;
}

// ---- numbers ----
// Numbers, words and units. Pure functions.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, dozen: 12, single: 1, twin: 2, triple: 3, quad: 4 };
const NUM_WORD_RE = '(?:\\d+(?:\\.\\d+)?|half dozen|' + Object.keys(WORDS).join('|') + ')';
/** Digits or a number word to a number; null when it is neither. */
function wordToNumber(w) {
  const s = String(w || '').trim().toLowerCase();
  if (s === 'half dozen') return 6;
  if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
  return Object.prototype.hasOwnProperty.call(WORDS, s) ? WORDS[s] : null;
}
/** Digits with an optional decimal point; commas are thousands separators when followed by exactly 3 digits. */
function parseNumber(str) {
  const s = String(str || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const m = /\d+(?:\.\d+)?/.exec(s);
  return m ? parseFloat(m[0]) : null;
}
const LEN_CM = { mm: 0.1, cm: 1, m: 100, metre: 100, meter: 100, metres: 100, meters: 100, in: 2.54, inch: 2.54, inches: 2.54, '"': 2.54, '\u201d': 2.54, ft: 30.48, feet: 30.48, foot: 30.48, "'": 30.48 };
const LEN_UNIT_RE = '(?:mm|cm|metres?|meters?|m|inches|inch|in|ft|feet|foot|"|\u201d)';
function toCm(value, unit) {
  const f = LEN_CM[String(unit || '').toLowerCase()];
  return f == null ? null : value * f;
}
const WEIGHT_G = { mg: 0.001, g: 1, gm: 1, gram: 1, grams: 1, kg: 1000, kilogram: 1000, kilograms: 1000, oz: 28.3495, ounce: 28.3495, ounces: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592 };
const WEIGHT_UNIT_RE = '(?:kilograms?|kg|grams?|gm|g|pounds?|lbs?|ounces?|oz)';
/** A weight in grams; null for an unknown unit. */
function toGrams(value, unit) {
  const f = WEIGHT_G[String(unit || '').toLowerCase()];
  return f == null ? null : value * f;
}
/** Warranty length in months; lifetime is Infinity. */
function toMonths(value, unit) {
  const u = String(unit || '').toLowerCase();
  if (u === 'lifetime') return Infinity;
  if (/^(?:year|yr|y)s?$/.test(u)) return value * 12;
  if (/^(?:month|mo)s?$/.test(u)) return value;
  return null;
}
function withinPct(a, b, pct) {
  return Math.abs(a - b) <= (pct / 100) * Math.max(Math.abs(a), Math.abs(b));
}

// ---- category ----
// Category scoping. The first matching row wins; furniture comes before kitchen and home because "Home & Kitchen" is the root of furniture paths.
const CATEGORY_ROWS = [
  ['footwear', /\b(?:shoes?|sandals?|slippers?|sneakers?|boots?|loafers?|flip[- ]?flops?|floaters?|footwear|heels|sliders?)\b/i],
  ['apparel', /\b(?:clothing|apparel|t-?shirts?|shirts?|jeans|trousers|kurtas?|kurtis?|sarees?|dress(?:es)?|tops?|jackets?|hoodies?|sweaters?|sweatshirts?|shorts|leggings|innerwear|socks|ethnic wear|lehengas?|suits?|track ?pants|joggers?)\b/i],
  ['furniture', /\bfurniture\b|\b(?:sofas?|couch(?:es)?|chairs?|tables?|beds?|wardrobes?|desks?|bookcases?|shelves|cabinets?|recliners?|stools?|ottomans?|mattress(?:es)?)\b/i],
  ['electronics', /\b(?:electronics|mobiles?|phones?|headphones?|earphones?|chargers?|cables?|laptops?|tablets?|power banks?|adapters?|appliances|speakers?|smart ?watch(?:es)?)\b/i],
  ['kitchen', /\b(?:kitchen|cookware|cutlery|dinnerware|tableware|bottles?|lunch ?box(?:es)?)\b/i],
  ['home', /\b(?:home|d[e\u00e9]cor|bedding|bed ?sheets?|curtains?|cushions?|lighting|lamps?|rugs?|carpets?|towels?)\b/i]
];
const CATEGORIES = ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'];
/** breadcrumb: array of link texts, root first. Falls back to the title head noun's department when the breadcrumb is empty or unmatched. */
function categoryOf(breadcrumb, titleText) {
  const joined = (breadcrumb || []).join(' > ');
  // A path under Furniture is furniture even when a leaf reads like footwear (Shoe Racks).
  if (/\bfurniture\b/i.test(joined)) return 'furniture';
  // The root "Home & Kitchen" would match the kitchen row for every home path, so it is dropped before the kitchen and home rows.
  const rest = joined.replace(/^\s*Home\s*(?:&|and)\s*Kitchen\s*(?:>|$)/i, '');
  // The Amazon.com root "Clothing, Shoes & Jewelry" names shoes for every apparel path, so it is dropped before the footwear row.
  const body = joined.replace(/^\s*Clothing,\s*Shoes\s*(?:&|and)\s*Jewelry\s*(?:>|$)/i, '');
  for (const [cat, rx] of CATEGORY_ROWS) {
    if (rx.test(cat === 'kitchen' || cat === 'home' ? rest : body)) return cat;
  }
  if (joined && rest !== joined) return 'home';
  const fromTitle = classesIn(String(titleText || ''), { head: true }).depts;
  if (fromTitle.length) return fromTitle[0];
  return 'other';
}

// ---- colour-families ----
// Colour families, name map and adjacency. Families, prototypes, near sets and names come from the owner's sibling listing project (src/families.json there), extended.
const FAMILIES = ['black', 'white', 'grey', 'brown', 'beige', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
const PROTOTYPES = {
  black: [25, 25, 25], white: [245, 245, 245], grey: [128, 128, 128], brown: [110, 70, 40], beige: [225, 205, 170], red: [200, 30, 40],
  orange: [240, 130, 30], yellow: [240, 215, 50], green: [40, 140, 60], blue: [35, 65, 160], purple: [130, 60, 150], pink: [240, 130, 170]
};
const NEAR = {
  black: ['grey', 'brown', 'blue'], white: ['beige', 'grey'], grey: ['black', 'white', 'blue'], brown: ['black', 'beige', 'orange', 'red'],
  beige: ['white', 'brown', 'yellow'], red: ['pink', 'orange', 'brown', 'purple'], orange: ['red', 'yellow', 'brown'], yellow: ['orange', 'beige', 'green'],
  green: ['blue', 'yellow'], blue: ['purple', 'green', 'black', 'grey'], purple: ['blue', 'pink', 'red'], pink: ['red', 'purple']
};
/** Symmetric closure of the near sets: used to decide whether a photo family agrees with a stated family. */
const PHOTO_ADJ = (() => {
  const m = {};
  for (const f of FAMILIES) m[f] = new Set(NEAR[f]);
  for (const f of FAMILIES) for (const g of NEAR[f]) m[g].add(f);
  return m;
})();
/** Name pairs that read as neighbouring colours in a listing text (a note, not an inconsistency). */
const NAME_ADJ_PAIRS = [['white', 'beige'], ['beige', 'brown'], ['grey', 'black'], ['red', 'pink'], ['red', 'orange'], ['orange', 'yellow'], ['yellow', 'beige'], ['purple', 'pink'], ['blue', 'green'], ['blue', 'purple']];
const NAME_ADJ = new Set(NAME_ADJ_PAIRS.flatMap(([a, b]) => [a + '~' + b, b + '~' + a]));
const NAME_MAP = {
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
const MULTI_WORDS = ['multicolor', 'multicolour', 'multi-color', 'multi-colour', 'multicolored', 'multicoloured', 'multi color', 'multi colour', 'multi', 'assorted', 'mixed', 'rainbow', 'multiple', 'combo of colours', 'combo of colors'];
// Structured sources only: these read as colours in a swatch or a Colour row, never in running text.
const STRUCTURED_ONLY = new Set(['natural', 'nude']);
const NOT_COLOUR_NEXT = new Set(['table', 'tables', 'mug', 'cup', 'maker', 'machine', 'glass', 'glasses', 'rack', 'bottle', 'cooler', 'oil', 'juice', 'paper', 'water', 'tea', 'flavour', 'flavor', 'scent', 'fragrance', 'essence', 'mala', 'standard', 'cake', 'beans', 'powder', 'cream', 'lamp', 'stand', 'holder']);
const WOOD_NAMES = new Set(['cherry', 'rose', 'walnut', 'teak']);
const escCol = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME_KEYS = [...Object.keys(NAME_MAP), ...MULTI_WORDS].sort((a, b) => b.length - a.length);
const NAME_RX = new RegExp('(?<![a-z])(?:' + NAME_KEYS.map(escCol).join('|') + ')(?![a-z])', 'gi');
const MULTI_SET = new Set(MULTI_WORDS);
/** Colour mentions in a text: [{ family, raw, index }], family 'multi' for assorted words. structured: swatch or Colour row text. */
function colourMentions(text, structured = false) {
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

// ---- colour-math ----
// Colour maths in CIELAB (D65). Used by the photo analysis.
const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
/** sRGB 0..255 to [L, a, b]. */
function rgbToLab(r, g, b) {
  const R = lin(r); const G = lin(g); const B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const fx = f(X); const fy = f(Y); const fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function labDist(p, q) {
  const dl = p[0] - q[0]; const da = p[1] - q[1]; const db = p[2] - q[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}
const labChroma = (lab) => Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);

// ---- lexicon-class ----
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
const ACCESSORY_HEADS = ['cover', 'covers', 'cushion', 'lamp', 'rack', 'stand', 'holder', 'organiser', 'organizer', 'mat', 'pad', 'polish', 'cleaner', 'brush', 'spray', 'cream', 'laces', 'insole', 'insoles', 'horn', 'bag', 'box', 'tree', 'hanger', 'protector', 'leg', 'legs', 'wheel', 'wheels', 'caster', 'casters', 'slider', 'sliders', 'cap', 'caps'];
const LEAF_INFO = Object.fromEntries(LEAVES.map(([id, group, dept]) => [id, { group, dept }]));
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
function headPhrase(title) {
  const t = String(title || '').normalize('NFKC');
  const cut = /\s(?:for|with|in|by)\s|\s[-\u2013\u2014]\s|,|\||\(|\s\+\s/i.exec(t);
  return cut ? t.slice(0, cut.index) : t;
}
/**
 * Reads a phrase into { classes: [leaf ids], accessory: { head, modifier } | null, depts: [] }.
 * The head noun is the rightmost match not preceded by a number ("4 chairs"). Nouns joined by cum, and, & or + (or sitting side by side) are all kept.
 */
function classify(phrase) {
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
function titleClasses(title) { return classify(headPhrase(title)); }
/** For category.mjs: { depts } of a title's head phrase. */
function classesIn(text, opts = {}) {
  return classify(opts.head ? headPhrase(text) : text);
}
/** Relation between two readings from classify(): same, adjacent (note), conflict, or null when either is empty. */
function classRelation(a, b) {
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

// ---- lexicon-material ----
// Material classes, families and the exclusivity tables behind the material check.
// q: the phrase carries a strong qualifier (genuine, solid, stainless, pure, 100%).
const FIBRES = ['cotton', 'polyester', 'nylon', 'viscose', 'rayon', 'wool', 'acrylic', 'elastane', 'spandex', 'lycra', 'linen', 'silk', 'modal', 'bamboo', 'jute'];
const MAT = [
  { cls: 'leather_synthetic', family: 'leather', q: true, rx: String.raw`pu leather|p\.u\.? leather|polyurethane leather|faux leather|faux suede|synthetic leather|vegan leather|artificial leather|leatherette|pleather|pvc leather|rexine|imitation leather|leather[- ]look|man[- ]made leather|microfib(?:re|er) leather` },
  { cls: 'leather_genuine', family: 'leather', q: true, rx: String.raw`genuine leather|real leather|full[- ]grain(?: leather)?|top[- ]grain(?: leather)?|pure leather|cow ?leather|cowhide|buffalo leather|genuine suede|nubuck|suede` },
  { cls: 'leather_bare', family: 'leather', q: false, rx: 'leather' },
  { cls: 'wood_engineered', family: 'wood', q: true, rx: String.raw`engineered wood|mdf|particle ?board|hdhmr|mdp|pre[- ]laminated(?: board)?|laminated board|composite wood|processed wood|manufactured wood|plywood` },
  { cls: 'wood_solid', family: 'wood', q: true, rx: String.raw`solid wood|solid sheesham|sheesham|teak ?wood|mango ?wood|acacia ?wood|solid oak|rubber ?wood|rosewood` },
  { cls: 'wood_bare', family: 'wood', q: false, rx: 'wooden|wood' },
  { cls: 'steel_stainless', family: 'metal', q: true, rx: String.raw`stainless steel|ss ?304|ss ?202|inox` },
  { cls: 'steel_mild', family: 'metal', q: false, rx: String.raw`mild steel|carbon steel|powder[- ]coated steel` },
  { cls: 'steel_bare', family: 'metal', q: false, rx: 'steel' },
  { cls: 'aluminium', family: 'metal', q: false, rx: 'aluminium|aluminum' },
  { cls: 'iron', family: 'metal', q: false, rx: String.raw`cast iron|wrought iron|iron` },
  { cls: 'brass', family: 'metal', q: false, rx: 'brass' },
  { cls: 'copper', family: 'metal', q: false, rx: 'copper' },
  { cls: 'zinc', family: 'metal', q: false, rx: String.raw`zinc alloy|zinc` },
  { cls: 'metal_bare', family: 'metal', q: false, rx: 'metal' },
  { cls: 'abs', family: 'polymer', q: false, rx: 'abs' },
  { cls: 'polypropylene', family: 'polymer', q: false, rx: String.raw`polypropylene|pp` },
  { cls: 'polycarbonate', family: 'polymer', q: false, rx: 'polycarbonate' },
  { cls: 'pvc', family: 'polymer', q: false, rx: 'pvc' },
  { cls: 'pu', family: 'polymer', q: false, rx: String.raw`polyurethane|pu` },
  { cls: 'eva', family: 'polymer', q: false, rx: 'eva' },
  { cls: 'tpr', family: 'polymer', q: false, rx: 'tpr' },
  { cls: 'rubber', family: 'polymer', q: false, rx: 'rubber' },
  { cls: 'plastic_bare', family: 'polymer', q: false, rx: 'plastic' },
  { cls: 'glass', family: 'glass', q: false, rx: 'glass' },
  { cls: 'ceramic', family: 'ceramic', q: false, rx: 'ceramic|porcelain' },
  { cls: 'stone', family: 'stone', q: false, rx: 'marble|granite' },
  { cls: 'foam', family: 'foam', q: false, rx: String.raw`memory foam|foam` },
  ...FIBRES.map((f) => ({ cls: f, family: 'fibre', q: false, rx: f })),
  { cls: 'cotton', family: 'fibre', q: false, rx: 'denim' }
];
const BLEND_RX = new RegExp(String.raw`(?<![a-z])(?:poly[ -]?cotton|polycot|(?:${FIBRES.join('|')})[ -]blend|blended(?: fabric)?|blend of)(?![a-z])`, 'gi');
const RX = MAT.map((m) => ({ ...m, rx: new RegExp('(?<![a-z])(?:' + m.rx + ')(?![a-z])', 'gi') }));
const MAT_FAMILY = Object.fromEntries(MAT.map((m) => [m.cls, m.family]));
const MAT_STRONG = Object.fromEntries(MAT.map((m) => [m.cls, m.q]));
const POLYMER_SOLE = new Set(['rubber', 'tpr', 'eva', 'pu', 'pvc', 'plastic_bare']);
const METALS_STRICT = new Set(['steel_stainless', 'steel_mild', 'aluminium', 'iron', 'brass', 'copper', 'zinc']);
const PART_NOUNS = [
  ['sole', /\b(?:out)?soles?\b/i], ['lining', /\b(?:lining|insole|inner)\b/i], ['upper', /\b(?:uppers?|outer)\b/i], ['frame', /\bframe\b/i],
  ['seat', /\b(?:seat|seating)\b/i], ['top', /\b(?:table ?top|tabletop|top)\b/i], ['base', /\b(?:base|legs?)\b/i], ['cover', /\b(?:cover|upholstery)\b/i],
  ['filling', /\b(?:filling|fill|padding)\b/i], ['body', /\bbody\b/i], ['handle', /\bhandles?\b/i], ['lid', /\blid\b/i], ['strap', /\bstraps?\b/i], ['blade', /\bblades?\b/i]
];
/** Material mentions in text: [{ cls, family, q, raw, index, end }] with the longest phrase winning an overlap. */
function findMaterials(text) {
  const s = String(text || '').normalize('NFKC');
  const all = [];
  for (const m of RX) {
    m.rx.lastIndex = 0;
    for (const x of s.matchAll(m.rx)) all.push({ cls: m.cls, family: m.family, q: m.q, raw: x[0].slice(0, 60), index: x.index, end: x.index + x[0].length });
  }
  all.sort((a, b) => (b.end - b.index) - (a.end - a.index) || a.index - b.index);
  const kept = [];
  for (const r of all) if (!kept.some((k) => r.index < k.end && k.index < r.end)) kept.push(r);
  return kept.sort((a, b) => a.index - b.index);
}
/** True when the text names a blend without percentages ("cotton blend", "poly cotton"). */
function blendMentions(text) {
  const s = String(text || '').normalize('NFKC');
  return [...s.matchAll(BLEND_RX)].map((m) => ({ raw: m[0], index: m.index }));
}
const FIBRE_NAMES = FIBRES;

// ---- risk ----
// The only place that assigns Return risk. docs/CHECKS.md carries the same table; a test compares the two.
const RISK = {
  'fit-class': 'high', 'size-type': 'high', 'size-system': 'high', 'size-title': 'high', 'size-advice': 'high', 'size-chart': 'high', 'chart-coverage': 'medium', 'chart-system': 'high', 'chart-special': 'medium', 'chart-units': 'low', 'fit-feedback': 'high', 'gender-age': 'high',
  dimensions: 'high', 'product-class': 'high', electrical: 'high',
  colour: 'medium', material: 'medium', pack: 'medium', compat: 'medium',
  care: 'low', warranty: 'low', pattern: 'low', sleeve: 'low', closure: 'low', assembly: 'low'
};
const ATTR_TITLE = {
  'fit-class': 'Fit', 'size-type': 'Size type', 'size-system': 'Size system', 'size-title': 'Selected size and item title', 'size-advice': 'Size advice', 'size-chart': 'Size chart', 'chart-coverage': 'Size chart sizes', 'chart-system': 'Size chart system', 'chart-special': 'Size chart size type', 'chart-units': 'Size chart units', 'fit-feedback': 'Customer fit feedback', 'gender-age': 'Gender / age group',
  dimensions: 'Dimensions and seating', 'product-class': 'Product class', electrical: 'Electrical specs',
  colour: 'Colour', material: 'Material', pack: 'Pack size', compat: 'Compatibility',
  care: 'Care instructions', warranty: 'Warranty', pattern: 'Pattern', sleeve: 'Sleeve', closure: 'Closure', assembly: 'Assembly'
};
const RISK_RANK = { high: 0, medium: 1, low: 2 };
const RISK_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };

// ---- title-zones ----
// Splits an Amazon title into zones. Apparel titles follow Brand + Department + Style name + Colour + Size + Special size type,
// so a colour word before the department belongs to the brand or line name and is never read as the product colour.
const tzNorm = (s) => String(s || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
const tzEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DEPT_RX = /(?<![a-z])(?:(?:big|little)\s+kids?'?|men'?s|women'?s|boys?'?s?|girls?'?s?|unisex|kids?'?|toddlers?'?|baby|babies|juniors?'?|maternity|men|women)(?![a-z])/i;
const SIZE_TOKEN_RX = /(?<![a-z0-9])(?:\d{2}\s?w\b|\d{2}\s?x\s?\d{2}\b|size\s+[a-z0-9]+|(?:x{1,3}-?\s?)?(?:small|medium|large)\b|x{1,3}[sl]\b|\d+(?:\.\d+)?\s?(?:uk|us|eu)\b|(?:uk|us|eu)\s?\d)/i;
// Brand or line names that contain a colour word (src/units.mjs). A safety net on top of the zone rules.
const GUARD_RX = new RegExp('(?<![a-z])(?:' + BRAND_GUARD.map((g) => tzEsc(g).replace(/\\? /g, '\\s+')).join('|') + ')(?![a-z])', 'gi');
const DEPT_FRACTION = 0.6;
const LATE_FRACTION = 0.5;

function brandMatchLength(title, brand) {
  const tokens = String(brand || '').normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g);
  if (!tokens || !tokens.length) return 0;
  const rx = new RegExp('^[^a-z0-9]*' + tokens.map(tzEsc).join('[^a-z0-9]+') + '(?![a-z0-9])', 'i');
  const m = rx.exec(title);
  return m ? m[0].length : 0;
}
/** Replaces guard phrases by spaces of the same length, so offsets stay valid. */
const maskGuard = (text) => String(text || '').replace(GUARD_RX, (m) => ' '.repeat(m.length));
const tzWordStart = (s, i) => { let k = Math.max(0, Math.min(i, s.length)); while (k > 0 && /\S/.test(s[k - 1])) k--; return k; };

/**
 * title: the product title. brands: brand names from the byline, Brand row and Manufacturer row (the longest one that starts the title is stripped).
 * Returns { text, brandZone, end, colour, hasDept, dept }.
 *   end: the title from the department token (or from the brand end) to the end; size and special size type are read here.
 *   colour: the only text in which a title colour is read.
 */
function titleZones(title, brands = []) {
  const t = tzNorm(title);
  let start = 0;
  for (const b of [].concat(brands || [])) start = Math.max(start, brandMatchLength(t, tzNorm(b)));
  const rest = t.slice(start);
  const m = DEPT_RX.exec(rest);
  const deptAt = m ? start + m.index : -1;
  if (m && deptAt <= t.length * DEPT_FRACTION) {
    return { text: t, brandZone: t.slice(0, deptAt), end: t.slice(deptAt), colour: t.slice(deptAt + m[0].length), hasDept: true, dept: m[0] };
  }
  let from = Math.max(0, Math.floor(rest.length * LATE_FRACTION));
  const size = SIZE_TOKEN_RX.exec(rest);
  if (size) from = Math.min(from, Math.max(0, size.index - 30));
  return { text: t, brandZone: t.slice(0, start), end: rest, colour: rest.slice(tzWordStart(rest, from)), hasDept: false, dept: '' };
}
/** The part of the colour zone that names the colour: the first comma, dash or pipe segment holding a colour word, cut at "for"/"with" and without brackets. */
function colourSegments(colourZone) {
  const z = maskGuard(colourZone).replace(/\([^)]*\)/g, ' ');
  return z.split(/\s*(?:,|;|\||\s[-\u2013\u2014]\s)\s*/).map((s) => {
    const cut = /\s(?:for|with)\s/i.exec(s);
    return (cut ? s.slice(0, cut.index) : s).trim();
  }).filter(Boolean);
}

// ---- finding ----
// Sources, readings, findings and the one generic comparison rule (decide). Checks supply readings and a relation; this module decides the tier.

const TIER_RANK = { inconsistent: 3, note: 2, consistent: 1, unchecked: 0 };
const CAUTIONS = {
  'variant-description': 'Descriptions sometimes cover other variants; check the product details.',
  'photo-variant': 'The main photo can show another colour variant than the one selected; check the photo.',
  'size-chart-partial': 'The chart may list sizes that are out of stock or sold separately.'
};
const SRC = {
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
function rowSource(label) {
  return { id: 'row:' + String(label).toLowerCase(), label: 'Product details: ' + label, level: PRODUCT_ROW_RE.test(label) ? 'product' : 'variant', kind: 'details', weak: false };
}
const DIM_LABEL = { color_name: 'Selected colour', size_name: 'Selected size', style_name: 'Selected style', pattern_name: 'Selected pattern', item_package_quantity: 'Selected pack', number_of_items: 'Selected pack' };
function variantSource(dim) {
  return { id: 'variant:' + dim, label: DIM_LABEL[dim] || 'Selected ' + String(dim).replace(/_name$/, '').replace(/_/g, ' '), level: 'variant', kind: 'selector', weak: false };
}
/** A reading: one attribute value taken from one source. */
function rd(attr, value, raw, source, q = {}, part = null) {
  return { attr, part, value, raw: String(raw == null ? value : raw).slice(0, 60), source, q };
}
const evidenceOf = (r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.raw).slice(0, 80), value: typeof r.value === 'object' ? String(r.raw) : String(r.value) });

/** Context shared by all checks: sources with their clauses, rows and selectors. */
// The page title comes from the parent ASIN, so variant attributes in it describe the family and are not compared (0.3.2). Which attributes are variant
// attributes follows the variation dimensions on the page: colour (color_name), size and size system (size_name), pack (item_package_quantity,
// number_of_items), special size type (a dimension whose values name Plus, Petite, Tall and similar) and fit where it is a dimension.
const VARIANT_TYPE_RX = /(?<![a-z])(?:plus|petite|tall|big\s*(?:&|and)\s*tall|maternity|extended)(?![a-z])/i;
const VARIANT_FIT_RX = /(?<![a-z])(?:slim|skinny|relaxed|loose|oversized|tailored|regular|straight|athletic|bootcut|taper(?:ed)?)(?![a-z])/i;
function variantAttrsOf(facts) {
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
function makeCtx(facts) {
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
function spreadHead(clause) {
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
function freeReadings(ctx, rx, make, opts = {}) {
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
function dropRangeMentions(readings) {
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
function decide(readings, relate) {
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
function toFinding(attr, out, rule, opts = {}) {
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
function directFinding(attr, tier, headline, evidence, rule, extra = {}) {
  return { attr, check: extra.check || attr, tier, headline, details: extra.details || [], evidence: (evidence || []).slice(0, 6), rule, cautions: extra.cautions || [], reason: null, say: extra.say || null, ...(extra.risk ? { risk: extra.risk } : {}) };
}
const uncheckedFinding = (attr, reason, rule) => ({ attr, check: attr, tier: 'unchecked', headline: '', details: [], evidence: [], rule, cautions: [], reason });
const evidenceFromReading = evidenceOf;
/** Photo colour can never be an inconsistency. */
function clampPhoto(f) {
  if (f && f.check === 'photo-colour' && f.tier === 'inconsistent') return { ...f, tier: 'note', headline: f.headline.replace(/^Apparent inconsistency:/, 'Note:') };
  return f;
}

// ---- reader ----
// Reads the product sections of an Amazon.in or Amazon.com page into PageFacts. Pure function over a Document.
// Adapted from ClaimCheck 0.3.2 (details rows, image reading, safe()). Text only. Questions, answers and reviews are never read.

const MAX_SECTION_READ = 20000;
const MAX_TITLE = 300;
const MAX_BULLET = 600;
const MAX_BULLETS = 15;
const MAX_DETAIL_ROWS = 60;
const MAX_SCRIPT_READ = 400000;
const MAX_CRUMBS = 8;
const MAX_OPTIONS = 40;
const DESCRIPTION_SELECTORS = ['#productDescription', '#productDescription_feature_div'];
const APLUS_SELECTORS = ['#aplus', '#aplus_feature_div', '#aplusBatch', '[data-feature-name="aplus"]'];
// Brand-level A+ modules ("From the brand", brand story, category tiles) describe the brand, not this product, and are not read (0.3.2).
const APLUS_BRAND_SELECTORS = '#aplusBrandStory_feature_div, [id*="brandStory" i], [class*="brand-story" i], [class*="brandStory" i], [class*="carousel" i]';
const APLUS_BRAND_HEAD_RX = /^(?:from the brand|brand story|our story|explore more(?: from [^]*)?|shop the collection|shop (?:by|other) categor(?:y|ies)|our categories|more from [^]*|visit the store)$/i;
const APLUS_MODULE = '.aplus-module, [class*="aplus-module"], [class*="apm-"], [data-module-id], section';
/** A+ text without the brand-level modules. */
function aplusText(el) {
  const c = el.cloneNode(true);
  for (const x of c.querySelectorAll(APLUS_BRAND_SELECTORS)) x.remove();
  for (const h of c.querySelectorAll('h1, h2, h3, h4, h5, h6, .a-text-bold, strong')) {
    if (!h.isConnected) continue;
    const t = tidy(textOf(h, 200));
    if (t.length > 60 || !APLUS_BRAND_HEAD_RX.test(t)) continue;
    const mod = h.closest(APLUS_MODULE);
    (mod && mod !== c ? mod : h.parentElement && h.parentElement !== c ? h.parentElement : h).remove();
  }
  return textOf(c, MAX_SECTION_READ * 2);
}

function safe(name, fn, fallback) {
  try { return fn(); } catch (e) {
    console.debug('[ListingCheck] source skipped', name);
    return fallback;
  }
}
function firstElement(doc, selectors) {
  for (const s of selectors) {
    const el = doc.querySelector(s);
    if (el) return el;
  }
  return null;
}
// Amazon.com details rows carry invisible left-to-right and right-to-left marks around the label and value.
const tidy = (s) => String(s || '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').replace(/^[\s:\-]+|[\s:]+$/g, '').trim();
const PLACEHOLDER_RE = /^(?:select|choose|please select|-+|)$/i;
/** Rows of the product-details areas as [{label, value}] (ClaimCheck selectors, unchanged). */
function readDetailRows(doc) {
  const rows = [];
  const add = (label, value) => {
    const l = tidy(label); const v = tidy(value);
    if (l && v && rows.length < MAX_DETAIL_ROWS) rows.push({ label: clip(l, 80), value: clip(v, 2000) });
  };
  for (const li of doc.querySelectorAll('#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li, #productFactsDesktopExpander li')) {
    const t = textOf(li, 2000).replace(/\s+/g, ' ');
    const i = t.indexOf(':');
    if (i > 0) add(t.slice(0, i), t.slice(i + 1));
  }
  const tableSelectors = ['#productDetails_techSpec_section_1', '#productDetails_techSpec_section_2', '#productDetails_detailBullets_sections1', '#productDetails_db_sections',
    '#technicalSpecifications_section_1', '#item_details', '#prodDetails', '#productOverview_feature_div', '#productFactsDesktopExpander', '#poExpander'].map((s) => s + ' tr').join(', ') + ', tr[class*="po-"], table.voyager-ns-desktop-table tr, table.prodDetTable tr';
  for (const tr of doc.querySelectorAll(tableSelectors)) {
    const cells = tr.querySelectorAll('th, td');
    if (cells.length >= 2) add(textOf(cells[0], 200), textOf(cells[1], 2000));
  }
  for (const f of doc.querySelectorAll('.product-facts-detail')) {
    const l = f.querySelector('.a-col-left'); const r = f.querySelector('.a-col-right');
    if (l && r) add(textOf(l, 200), textOf(r, 2000));
  }
  const seen = new Set();
  return rows.filter((r) => { const k = r.label.toLowerCase() + '|' + r.value.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
/** Removes a trailing "Legal Disclaimer" block. */
function stripLegal(text) {
  const t = String(text || '');
  const legal = /\blegal\s+disclaimer\s*:?/i.exec(t);
  return legal ? t.slice(0, legal.index) : t;
}
function readBreadcrumb(doc) {
  let links = doc.querySelectorAll('#wayfinding-breadcrumbs_feature_div li a');
  if (!links.length) links = doc.querySelectorAll('#wayfinding-breadcrumbs_container li a');
  return [...links].map((a) => clip(tidy(textOf(a, 300)), 80)).filter(Boolean).slice(0, MAX_CRUMBS);
}
const dimOf = (id, prefix) => id.slice(prefix.length).replace(/[^a-z0-9_]/gi, '');
// On Amazon.com the size selector reads "Large" or "X-Large"; those become the letter sizes the size checks understand.
const sizeText = (dim, t, market) => (market === 'com' && dim === 'size_name' ? usSizeWord(t) || t : t);
// Live inline twisters (checked in 0.3.0 on both hosts) label their swatches with .swatch-title-text-display; older pages use .swatch-title-text.
const SWATCH_TEXT = '.swatch-title-text, .swatch-title-text-display';
function readVariants(doc, market) {
  const selected = {};
  const options = {};
  const pick = (dim, text) => { const t = sizeText(dim, clip(tidy(text), 80), market); if (dim && !PLACEHOLDER_RE.test(t) && !selected[dim]) selected[dim] = t; };
  const addOpt = (dim, text) => {
    const t = sizeText(dim, clip(tidy(text), 40), market);
    if (!dim || PLACEHOLDER_RE.test(t)) return;
    const list = options[dim] || (options[dim] = []);
    if (list.length < MAX_OPTIONS && !list.includes(t)) list.push(t);
  };
  for (const box of doc.querySelectorAll('[id^="variation_"]')) {
    const dim = dimOf(box.id, 'variation_');
    const s = box.querySelector('.selection');
    if (s) pick(dim, textOf(s, 200));
    const swatches = box.querySelectorAll(SWATCH_TEXT);
    if (swatches.length) for (const x of swatches) addOpt(dim, textOf(x, 200));
    else {
      for (const x of box.querySelectorAll('option')) addOpt(dim, textOf(x, 200));
      for (const x of box.querySelectorAll('li')) addOpt(dim, textOf(x, 200));
    }
  }
  for (const el of doc.querySelectorAll('[id^="inline-twister-expanded-dimension-text-"]')) pick(dimOf(el.id, 'inline-twister-expanded-dimension-text-'), textOf(el, 200));
  for (const row of doc.querySelectorAll('[id^="inline-twister-row-"]')) {
    const dim = dimOf(row.id, 'inline-twister-row-');
    for (const x of row.querySelectorAll(SWATCH_TEXT)) addOpt(dim, textOf(x, 200));
  }
  const dd = doc.querySelector('#native_dropdown_selected_size_name');
  if (dd) {
    const sel = dd.querySelector('option[selected]');
    if (sel) pick('size_name', textOf(sel, 200));
    for (const x of dd.querySelectorAll('option')) addOpt('size_name', textOf(x, 200));
  }
  if (!selected.color_name) {
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const t = clip(s.textContent || '', MAX_SCRIPT_READ);
      if (!/twister|dimensionValuesDisplayData/.test(t)) continue;
      const m = /"color_name"\s*:\s*"([^"\\]{1,60})"/.exec(t);
      if (m) { pick('color_name', m[1]); break; }
    }
  }
  return { selected, options };
}
function readBrands(doc, rows) {
  const out = [];
  const by = doc.querySelector('#bylineInfo');
  if (by) {
    const t = tidy(textOf(by, 300));
    const m = /^visit the (.+?) store$/i.exec(t) || /^brand\s*:\s*(.+)$/i.exec(t);
    if (m) out.push(clip(m[1].trim(), 80));
  }
  for (const label of ['brand', 'manufacturer']) {
    const r = rows.find((x) => x.label.toLowerCase() === label);
    if (r) out.push(clip(r.value, 80));
  }
  return [...new Set(out.filter(Boolean))];
}
/**
 * The item title of the selected child ASIN, as it reads in the cart, without touching the cart: the page's embedded variation data
 * for this ASIN, an Item name row, or the document title when it differs from the product title. Null when none is present.
 */
function readChildTitle(doc, asin, rows, productTitle) {
  if (asin) {
    const rx = new RegExp('"' + asin + '"\\s*:\\s*\\{[^{}]{0,2000}?"(?:title|itemTitle|productTitle|itemName)"\\s*:\\s*"([^"\\\\]{5,300})"');
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const t = clip(s.textContent || '', MAX_SCRIPT_READ);
      if (!t.includes(asin)) continue;
      const m = rx.exec(t);
      if (m) return clip(tidy(m[1]), MAX_TITLE);
    }
  }
  const row = rows.find((r) => /^item (?:model )?name$/i.test(r.label));
  if (row) return clip(row.value, MAX_TITLE);
  // Amazon document titles read "Amazon.com: <title>: <store>", "<title> at Amazon Men's Clothing store" or "<title> | Amazon.com".
  const dt = tidy(String(doc.title || '').replace(/^amazon\.(?:com|in)\s*:\s*/i, '').replace(/\s+(?:at\s+amazon\b.*|\|\s*amazon\.(?:com|in).*)$/i, '').replace(/\s*:\s+[^:]*$/, ''));
  // The document title counts only when it names the same product (the first two words agree) and differs from the product title.
  const firstWords = (s) => s.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
  if (dt && productTitle && firstWords(dt) === firstWords(productTitle) && dt.toLowerCase() !== productTitle.toLowerCase() && !productTitle.toLowerCase().startsWith(dt.toLowerCase())) return clip(dt, MAX_TITLE);
  return null;
}
function readSizeChart(doc, market) {
  const selectors = '#sizeChartFlyoutTable, #size-chart-table, [id*="size-chart" i] table, .size-chart table';
  let table = doc.querySelector(selectors);
  if (table && table.tagName !== 'TABLE') table = table.querySelector('table') || table;
  if (!table) {
    for (const t of doc.querySelectorAll('#aplus table, #productDescription table, #aplus_feature_div table')) {
      const first = t.querySelector('th, td');
      if (first && /^size/i.test(tidy(textOf(first, 100)))) { table = t; break; }
    }
  }
  if (!table) return null;
  const sizes = [];
  const trs = [...table.querySelectorAll('tr')];
  for (const tr of trs.slice(1)) {
    const cell = tr.querySelector('th, td');
    const t = cell ? sizeText('size_name', clip(tidy(textOf(cell, 100)), 20), market) : '';
    if (t && sizes.length < 30) sizes.push(t);
  }
  return sizes.length ? { sizes, text: clip(textOf(table, 4000), 1500) } : null;
}
/** The main product image: the first image that matches the allowlist. */
function readMainImage(doc) {
  const found = [];
  safe('image-main', () => {
    const img = doc.querySelector('#landingImage') || doc.querySelector('#imgTagWrapperId img');
    if (!img) return;
    const hi = img.getAttribute('data-old-hires');
    if (hi) found.push(hi);
    const raw = img.getAttribute('data-a-dynamic-image');
    if (raw && raw.length < 20000) {
      const best = Object.entries(JSON.parse(raw)).filter(([, d]) => Array.isArray(d)).sort((a, b) => b[1][0] * b[1][1] - a[1][0] * a[1][1])[0];
      if (best) found.push(best[0]);
    }
  }, null);
  safe('image-scripts', () => {
    for (const s of doc.querySelectorAll('script:not([src])')) {
      const t = clip(s.textContent || '', MAX_SCRIPT_READ);
      if (!t.includes('colorImages')) continue;
      const m = /"(?:hiRes|large)"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"\\]+)"/.exec(t);
      if (m) found.push(m[1]);
    }
  }, null);
  safe('image-thumbs', () => {
    const img = doc.querySelector('#altImages img');
    if (img && img.getAttribute('src')) found.push(img.getAttribute('src'));
  }, null);
  const url = found.find((u) => IMAGE_URL_RE.test(u));
  return url ? { url, id: imageIdOf(url) } : null;
}
/** Never throws for missing nodes. Returns PageFacts. */
function readPage(doc, pathname, search, hostname = 'www.amazon.in') {
  const facts = {
    brands: [], childTitle: null, asin: asinFromUrl(hostname, pathname || '', search || ''), market: marketOf(hostname) || 'in',
    hasTitle: false, titleText: '', bullets: [], rows: [], description: '', aplus: '', breadcrumb: [],
    variants: { selected: {}, options: {} }, sizeChart: null, chartRead: null, fitFeedback: null, category: 'other', mainImage: null, photo: null
  };
  facts.hasTitle = safe('title', () => {
    const t = doc.querySelector('#productTitle');
    if (t) facts.titleText = clip(textOf(t, 2000), MAX_TITLE);
    return Boolean(t);
  }, false);
  safe('bullets', () => {
    let items = doc.querySelectorAll('#feature-bullets li');
    if (!items.length) items = doc.querySelectorAll('#featurebullets_feature_div li');
    if (!items.length) items = doc.querySelectorAll('[data-feature-name="featurebullets"] li');
    facts.bullets = [...items].slice(0, MAX_BULLETS).map((li) => clip(textOf(li, 3000), MAX_BULLET)).filter(Boolean);
  }, null);
  facts.rows = safe('details', () => readDetailRows(doc), []);
  facts.brands = safe('brand', () => readBrands(doc, facts.rows), []);
  facts.childTitle = safe('child-title', () => readChildTitle(doc, facts.asin, facts.rows, facts.titleText), null);
  facts.description = safe('description', () => {
    const el = firstElement(doc, DESCRIPTION_SELECTORS);
    return el ? stripLegal(clip(textOf(el, MAX_SECTION_READ * 2), MAX_SECTION_READ)) : '';
  }, '');
  facts.aplus = safe('aplus', () => {
    const el = firstElement(doc, APLUS_SELECTORS);
    return el ? stripLegal(clip(aplusText(el), MAX_SECTION_READ)) : '';
  }, '');
  facts.breadcrumb = safe('breadcrumb', () => readBreadcrumb(doc), []);
  facts.variants = safe('variants', () => readVariants(doc, facts.market), { selected: {}, options: {} });
  facts.sizeChart = safe('sizechart', () => readSizeChart(doc, facts.market), null);
  facts.fitFeedback = safe('fit-feedback', () => readFitFeedback(doc), null);
  facts.mainImage = safe('image', () => readMainImage(doc), null);
  facts.category = categoryOf(facts.breadcrumb, facts.titleText);
  return facts;
}

// ---- size-common ----
// Size parsing shared by the size checks. Pure functions.
const ALPHA_RX = /^(?:(xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl)|(free size|one size|freesize|onesize))(?![a-z0-9])/i;
const SYS = String.raw`(uk(?:[ /-]*(?:india|ind))?|us|eu|eur|ind|india)`;
const NUM = String.raw`(\d{1,2}(?:\.\d)?)`;
// US shoe sizes read "US Men's 10.5", "10.5 M US" (width letter) and "Big Kid 5.5"; the group word and the width letter sit between the system and the number.
const GROUP = String.raw`(?:(?:big|little)[ ]+)?(?:mens?|womens?|boys?|girls?|kids?|toddlers?|youth)(?:'s)?`;
const WIDTH = String.raw`(?:ee?|[mwdb]|[2-4]e)(?![a-z])`;
const SYS_FIRST = new RegExp(String.raw`(?<![a-z])${SYS}[ /:-]*(?:${GROUP}[ ]*)?${NUM}(?![\d])`, 'i');
const NUM_FIRST = new RegExp(String.raw`(?<![\d.])${NUM}[ ]*(?:${WIDTH}[ ]*)?${SYS}(?![a-z])`, 'i');
const LEAD_GROUP_RX = new RegExp(String.raw`^${GROUP}[ :-]*(?=\d)`, 'i');
// "3X-Large" and "4X-Large" (seen on live Amazon.com selectors in 0.3.0) are 3XL and 4XL.
const WORD_SIZE_RX = /^(?:([2-5])x[ -]?|(x{1,3}|extra)[ -]?)?(small|medium|large)(?![a-z])/i;
/** US size words ("Large", "X-Large", "XX-Small") to the letter code ("L", "XL", "XXS"); null when the text is not one. */
function usSizeWord(text) {
  const m = WORD_SIZE_RX.exec(String(text || '').trim());
  if (!m) return null;
  const w = m[3].toLowerCase();
  if (m[1]) return w === 'large' ? m[1] + 'XL' : w === 'small' && m[1] === '2' ? 'XXS' : null;
  const n = m[2] ? (m[2].toLowerCase() === 'extra' ? 1 : m[2].length) : 0;
  if (w === 'medium') return n ? null : 'M';
  if (w === 'small') return ['S', 'XS', 'XXS'][n] || null;
  return ['L', 'XL', '2XL', '3XL'][n];
}
const SIZE_SYSTEMS = ['uk', 'us', 'eu', 'ind'];
const sysName = (s) => {
  const t = String(s).toLowerCase();
  if (t.startsWith('uk')) return 'uk';
  if (t === 'eur' || t === 'eu') return 'eu';
  return t === 'us' ? 'us' : 'ind';
};
const normAlpha = (a) => {
  const t = String(a).toUpperCase().replace(/\s+/g, ' ');
  if (t === 'XXL') return '2XL';
  if (t === 'XXXL') return '3XL';
  if (t === 'FREESIZE') return 'FREE SIZE';
  if (t === 'ONESIZE') return 'ONE SIZE';
  return t;
};
/** { system, number, alpha, raw } or null. system is null for a bare number or an alpha size. */
function parseSize(text) {
  const t = String(text || '').trim().replace(/^size\s*[:\-]?\s*/i, '').replace(LEAD_GROUP_RX, '');
  if (!t) return null;
  let m = SYS_FIRST.exec(t);
  if (m) return { system: sysName(m[1]), number: parseFloat(m[2]), alpha: null, raw: m[0].trim() };
  m = NUM_FIRST.exec(t);
  if (m) return { system: sysName(m[2]), number: parseFloat(m[1]), alpha: null, raw: m[0].trim() };
  m = ALPHA_RX.exec(t);
  if (m) return { system: null, number: null, alpha: normAlpha(m[1] || m[2]), raw: m[0] };
  m = /^(\d{1,2}(?:\.\d)?)(?![\d])/.exec(t);
  if (m) return { system: null, number: parseFloat(m[1]), alpha: null, raw: m[0] };
  return null;
}
// Waist x inseam sizes ("29W x 30L", "29 x 30", "29Wx30L") are one composite label and are never split into a bare waist (0.3.2).
// Label styles that differ only cosmetically: '38W x 34L' = '38 x 34' = '38/34' = 'W38 L34' = 'W38/L34'.
const COMPOSITE_RX = /^\s*(\d{2})\s*w?\s*[x\u00d7/]\s*(\d{2})\s*l?\s*$/i;
const COMPOSITE_WL_RX = /^\s*w\s*(\d{2})\s*[x\u00d7/,]?\s*l\s*(\d{2})\s*$/i;
/** { waist, inseam, key } for a waist x inseam label, or null. */
function compositeOf(text) {
  const t = String(text || '');
  const m = COMPOSITE_RX.exec(t) || COMPOSITE_WL_RX.exec(t);
  return m ? { waist: Number(m[1]), inseam: Number(m[2]), key: m[1] + 'x' + m[2] } : null;
}
const INSEAM_AXIS_RX = /\b(?:inseam|inside\s+leg|leg\s+length)\b/i;
const WAIST_RANGE = (n) => n >= 22 && n <= 60;
/**
 * Offered waist x inseam sizes that the chart does not cover: { layout, missing: [{ label, waist, inseam, why }] }.
 * Layouts the check understands: 'labels' (most chart labels are W x L labels: matched exactly, cosmetic spelling only),
 * 'waist' (the labels are waist numbers: the waist must be listed; an inseam axis, when the chart has one, must list the inseam;
 * a waist-only chart ignores the length) and 'grid' (sizes across the top: waist and inseam must both appear on the chart's axes).
 * Any other layout is 'unknown' and nothing is reported as missing: a failed parse never flags offered sizes.
 */
function compositeMissing(offered, chartLabels, chartText, orientation = 'rows', inseamValues = []) {
  const labels = (chartLabels || []).filter(Boolean);
  const comps = labels.map(compositeOf);
  const nComp = comps.filter(Boolean).length;
  const waistNums = labels.map((l) => { const p = parseSize(l); return p && p.number != null && !p.system && !p.alpha && /^\s*\d{2}\s*(?:w|")?\s*$/i.test(l) ? p.number : null; });
  const nWaist = waistNums.filter((n) => n != null && WAIST_RANGE(n)).length;
  const text = String(chartText || '');
  const nums = new Set([...(text.match(/(?<![\d.])\d{2}(?![\d.])/g) || []).map(Number), ...inseamValues]);
  let layout = 'unknown';
  // W x L labels that all carry one inseam ("24W X 30L" ... "38W X 30L") are waist rows with a nominal length: matched by waist.
  const compInseams = new Set(comps.filter(Boolean).map((c) => c.inseam));
  if (labels.length && nComp * 2 > labels.length) layout = compInseams.size > 1 ? 'labels' : 'waist';
  else if (orientation === 'columns' && labels.length && nWaist * 2 > labels.length) layout = 'grid';
  else if (labels.length && nWaist * 2 > labels.length && nComp === 0) layout = 'waist';
  const missing = [];
  if (layout === 'unknown') return { layout, missing };
  const chartComp = new Set(comps.filter(Boolean).map((c) => c.key));
  const waists = new Set([...waistNums.filter((n) => n != null), ...comps.filter(Boolean).map((c) => c.waist)]);
  // The inseam is checked only when the chart has an inseam axis whose values were read.
  const inseamAxis = new Set(inseamValues).size >= 2;
  for (const label of offered) {
    const c = compositeOf(label);
    if (!c) continue;
    const miss = (why) => missing.push({ label, waist: c.waist, inseam: c.inseam, why });
    // W x L labels: an exact label match covers the size. A waist the chart lists under another length is not flagged, because the
    // other lengths may sit in a second table or another label style; only a waist missing from every label is reported.
    if (layout === 'labels') { if (!chartComp.has(c.key) && !waists.has(c.waist)) miss('waist'); continue; }
    if (!waists.has(c.waist)) miss('waist');
    else if (layout === 'grid' ? !nums.has(c.inseam) : inseamAxis && !nums.has(c.inseam)) miss('inseam');
  }
  return { layout, missing };
}
/** "the size chart has no waist 40, 42" for the missing list (W x L labels read "no size 38W x 34L"). */
function compositeWhy(missing) {
  const parts = [];
  const w = [...new Set(missing.filter((m) => m.why === 'waist').map((m) => m.waist))];
  const i = [...new Set(missing.filter((m) => m.why === 'inseam').map((m) => m.inseam))];
  const s = missing.filter((m) => m.why === 'size').map((m) => m.waist + 'W x ' + m.inseam + 'L');
  if (w.length) parts.push('waist ' + w.join(', '));
  if (i.length) parts.push('inseam ' + i.join(', '));
  if (s.length) parts.push('size ' + (s.length > 3 ? s.slice(0, 3).join(', ') + ' (+' + (s.length - 3) + ' more)' : s.join(', ')));
  return parts.join(' and ');
}
/** At most 3 quoted labels, then "(+N more)". */
function quoteFew(labels) {
  const q = labels.slice(0, 3).map((l) => "'" + l + "'").join(', ');
  return labels.length > 3 ? q + ' (+' + (labels.length - 3) + ' more)' : q;
}
/** True when most offered sizes are waist x inseam labels. */
const mostlyComposite = (offered) => offered.length > 0 && offered.filter((o) => compositeOf(o)).length * 2 >= offered.length;
/** Comparable key of a size label ("XXL" and "2XL" are the same key). */
function sizeKey(text) {
  const s = parseSize(text);
  if (!s) return null;
  if (s.alpha) return s.alpha;
  return (s.system ? s.system + ' ' : '') + s.number;
}
const ALPHA_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
const alphaIndex = (a) => ALPHA_ORDER.indexOf(a);
/** Apparel sizes beyond the usual range: alpha 3XL and above, or a bare number of 40 and above. */
function isLarge(size) {
  if (!size) return false;
  if (size.alpha) return alphaIndex(size.alpha) >= alphaIndex('3XL');
  return size.system === null && size.number != null && size.number >= 40;
}
/** All system-tagged sizes named in a text: [{ system, number, raw }]. */
function systemSizesIn(text) {
  const out = [];
  const s = String(text || '');
  for (const rx of [SYS_FIRST, NUM_FIRST]) {
    const g = new RegExp(rx.source, 'gi');
    for (const m of s.matchAll(g)) {
      const first = rx === SYS_FIRST;
      out.push({ system: sysName(first ? m[1] : m[2]), number: parseFloat(first ? m[2] : m[1]), raw: m[0].trim() });
    }
  }
  return out;
}
/** True when one clause names two different size systems ("UK 8 / US 9"): a stated conversion. */
function conversionPairs(allClauses) {
  const pairs = new Set();
  for (const c of allClauses) {
    const systems = [...new Set(systemSizesIn(c).map((x) => x.system))];
    for (const a of systems) for (const b of systems) if (a < b) pairs.add(a + '|' + b);
  }
  return pairs;
}

// ---- chart-read ----
// Reads the product's size chart on apparel and footwear pages (0.3.0). Design rule: never show the user UI they did not ask for just so the tool can validate.
//   A  reads what the page already holds: a table in the DOM (also in a hidden preload popover, a template or a data attribute), or the one
//      same-origin URL the page's own size-chart trigger uses (a single read-only GET, only to the page's origin, at most once per page).
//   B  opens the page's own popover while everything it adds is kept hidden (visibility:hidden), reads the table, closes it and restores styles, focus and scroll.
//   C  last resort: a normal open and immediate close (a brief flash, under 500 ms), then the same restoring.
// The only network request in a content script is the sameOriginGet function below. The build allows the one network call in this module only, and only with location.origin.

const CHART_TIMING = { bWaitMs: 800, cWaitMs: 280, closeWaitMs: 250, cCloseWaitMs: 100, cVisibleMaxMs: 440, pollMs: 40, fetchMs: 1200, budgetMs: 1500 };
const CHART_MAX_HTML = 600000;
const CHART_MAX_ROWS = 60;
const chartFetched = new Set();
/** Test hook: forgets the URLs already requested in this page. */
function resetChartFetchGuard() { chartFetched.clear(); }

const chartTidy = (s) => String(s == null ? '' : s).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const chartCellText = (el) => chartTidy(el.textContent || '');
const CHART_UNIT_NAMES = { in: 'in', inch: 'in', inches: 'in', cm: 'cm', mm: 'mm' };
/** 'in', 'cm' or 'mm' named in a header or caption; null when none. */
function chartUnitOf(text) {
  const t = String(text || '');
  let m = /\(\s*(in|inch|inches|cm|mm)\s*\)/i.exec(t);
  if (m) return CHART_UNIT_NAMES[m[1].toLowerCase()];
  if (/\b(?:cm|centimet(?:er|re)s?)\b/i.test(t)) return 'cm';
  if (/\binch(?:es)?\b/i.test(t)) return 'in';
  m = /(?:^|[\s/,-])(in|cm)\.?$/i.exec(t.trim());
  return m ? CHART_UNIT_NAMES[m[1].toLowerCase()] : null;
}
const CHART_MEASURES = [
  ['foot length', /\b(?:foot|heel[ -]to[ -]toe|feet)\b/i],
  ['inseam', /\b(?:inseam|inside\s+leg|leg\s+length|leg\s+opening)\b/i],
  ['chest', /\b(?:chest|bust)\b/i],
  ['waist', /\bwaist\b/i],
  ['hip', /\bhips?\b/i],
  ['shoulder', /\bshoulders?\b/i],
  ['sleeve', /\bsleeves?\b/i],
  ['neck', /\bneck\b/i],
  ['thigh', /\bthighs?\b/i],
  ['rise', /\brise\b/i],
  ['length', /\blength\b/i],
  ['width', /\bwidth\b/i]
];
function chartMeasureOf(text) {
  const t = String(text || '');
  for (const [name, rx] of CHART_MEASURES) if (rx.test(t)) return name;
  return null;
}
const CHART_SYS_MAP = { US: 'us', UK: 'uk', EU: 'eu', EUR: 'eu', IND: 'ind', INDIA: 'ind', INDIAN: 'ind' };
const CHART_IN_FOLLOW = /^\s+(?:size|regular|men|mens|women|womens|kids?|boys?|girls?|plus|petite|tall|shoe|shoes|unisex|youth|junior|apparel)(?![a-z])/i;
/** Size systems named in a caption or header: US, UK, EU/EUR, IN/IND/India (IN counts only before a size word, never as the unit "in"). */
function chartSystemsIn(text) {
  const t = String(text || '');
  const out = [];
  for (const m of t.matchAll(/(?<![A-Za-z])(US|UK|EUR|EU|IND|India|INDIA|Indian)(?![A-Za-z])/g)) out.push(CHART_SYS_MAP[m[1].toUpperCase()]);
  for (const m of t.matchAll(/(?<![A-Za-z])IN(?![A-Za-z])/g)) if (CHART_IN_FOLLOW.test(t.slice(m.index + 2))) out.push('ind');
  return [...new Set(out)];
}
/** Special size types and the Regular label named in a text: subset of plus, petite, tall, big_tall, regular. */
function chartSpecialIn(text) {
  const t = String(text || '');
  const out = [];
  if (/big\s*(?:&|and)?\s*tall/i.test(t)) out.push('big_tall');
  if (/(?<![a-z])(?:plus|extended|curvy)(?![a-z])|xl\+/i.test(t)) out.push('plus');
  if (/(?<![a-z])petite(?![a-z])/i.test(t)) out.push('petite');
  if (/(?<![a-z])tall(?![a-z])/i.test(t) && !out.includes('big_tall')) out.push('tall');
  if (/(?<![a-z])(?:regular|standard)(?![a-z])/i.test(t)) out.push('regular');
  return out;
}
const chartLooksSize = (t) => Boolean(parseSize(t)) || Boolean(usSizeWord(t)) || Boolean(compositeOf(t));
const chartLabel = (t) => usSizeWord(t) || t;
function chartCaption(table) {
  const own = table.querySelector('caption');
  if (own && chartCellText(own)) return clip(chartCellText(own), 80);
  const aria = table.getAttribute('aria-label');
  if (aria) return clip(chartTidy(aria), 80);
  let node = table;
  for (let i = 0; i < 4 && node && node.parentElement; i++) {
    node = node.parentElement;
    for (const h of node.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      if (h.compareDocumentPosition(table) & 4 /* table follows heading */ && chartCellText(h)) return clip(chartCellText(h), 80);
    }
  }
  return '';
}
/**
 * A parsed chart or null when the table is not a size chart.
 * { caption, labels, orientation, measures, units, systems, special, systemColumns: [{ system, values }], rows, text }
 */
function parseChartTable(table) {
  const rows = [...table.querySelectorAll('tr')].slice(0, CHART_MAX_ROWS + 1)
    .map((tr) => [...tr.children].filter((c) => /^(?:TH|TD)$/i.test(c.tagName)).map(chartCellText)).filter((r) => r.some(Boolean));
  if (rows.length < 2) return null;
  const caption = chartCaption(table);
  const head = rows[0];
  const body = rows.slice(1);
  const across = head.slice(1).filter(chartLooksSize).length;
  const down = body.filter((r) => chartMeasureOf(r[0])).length;
  const transposed = head.length >= 3 && across >= Math.ceil((head.length - 1) * 0.6) && down >= Math.ceil(body.length * 0.6) && !chartLooksSize(body[0][0]);
  // inseamValues (0.3.2): the inseam or length axis of a jeans chart: the numbers across the top of a waist x inseam grid, or an Inseam column.
  const chart = { caption, labels: [], orientation: transposed ? 'columns' : 'rows', measures: [], units: [], systems: [], special: [], systemColumns: [], inseamValues: [], rows: transposed ? head.length - 1 : body.length, text: '' };
  const units = new Set();
  const systems = new Set(chartSystemsIn(caption));
  const unitCap = chartUnitOf(caption);
  if (unitCap) units.add(unitCap);
  if (transposed) {
    chart.labels = head.slice(1).map(chartLabel).filter(Boolean);
    for (const r of body) {
      const m = chartMeasureOf(r[0]);
      if (m && !chart.measures.includes(m)) chart.measures.push(m);
      const u = chartUnitOf(r[0]);
      if (u) units.add(u);
    }
  } else {
    chart.labels = body.map((r) => chartLabel(r[0] || '')).filter(Boolean);
    for (const s of chartSystemsIn(head[0])) systems.add(s);
    const u0 = chartUnitOf(head[0]);
    if (u0) units.add(u0);
    for (let j = 1; j < head.length; j++) {
      const h = head[j];
      const sys = chartSystemsIn(h);
      const measure = chartMeasureOf(h);
      const u = chartUnitOf(h);
      if (u) units.add(u);
      if (sys.length && /size|^\s*(?:US|UK|EU|EUR|IN|IND)\s*$/i.test(h) && !measure) {
        for (const s of sys) systems.add(s);
        chart.systemColumns.push({ system: sys[0], values: body.map((r) => chartTidy(r[j] || '')).filter(Boolean) });
      } else if (measure) {
        if (!chart.measures.includes(measure)) chart.measures.push(measure);
        if (measure === 'inseam') for (const r of body) { const m = /(?<![\d.])(\d{2})(?![\d])/.exec(r[j] || ''); if (m) chart.inseamValues.push(Number(m[1])); }
      }
    }
    // A waist x inseam grid: the corner cell names waist or inseam and the header row holds the inseam numbers.
    if (/waist|inseam|length/i.test(head[0] || '')) for (const h of head.slice(1)) { const m = /^\s*(\d{2})\s*(?:l|")?\s*$/i.exec(h); if (m) chart.inseamValues.push(Number(m[1])); }
    if (!units.size) {
      for (const r of body.slice(0, 6)) for (const c of r.slice(1)) { const m = /\d\s*(cm|in)\b/i.exec(c); if (m) units.add(CHART_UNIT_NAMES[m[1].toLowerCase()]); }
    }
    // Labels that name their own system ("UK 8", "EU 42") also count.
    const named = chart.labels.map(parseSize).filter((p) => p && p.system);
    if (chart.labels.length && named.length >= Math.ceil(chart.labels.length * 0.6)) for (const p of named) systems.add(p.system);
  }
  chart.units = [...units];
  chart.systems = [...systems];
  const rawLabels = transposed ? head.slice(1) : body.map((r) => r[0] || '');
  const specials = new Set(chartSpecialIn([caption, head.join(' '), ...rawLabels].join(' | ')));
  chart.special = [...specials];
  chart.text = clip([caption, ...chart.labels].join(' '), 200);
  // A size chart has at least two recognisable sizes and either measurements, a second system or a header that says size.
  const sizes = chart.labels.filter(chartLooksSize).length;
  const sizeHead = /size|waist/i.test(head[0] || '') || transposed || chart.systemColumns.length > 0 || chart.measures.length > 0;
  return sizes >= 2 && sizeHead ? chart : null;
}
/** Merges the charts of one page (a size chart popover often holds several tables). */
function mergeCharts(list) {
  if (!list.length) return null;
  const uniq = (xs) => [...new Set(xs)];
  return {
    caption: uniq(list.map((c) => c.caption).filter(Boolean)).join(' / ').slice(0, 120),
    labels: uniq(list.flatMap((c) => c.labels)),
    orientation: list[0].orientation,
    measures: uniq(list.flatMap((c) => c.measures)),
    units: uniq(list.flatMap((c) => c.units)),
    systems: uniq(list.flatMap((c) => c.systems)),
    special: uniq(list.flatMap((c) => c.special)),
    systemColumns: list.flatMap((c) => c.systemColumns),
    inseamValues: uniq(list.flatMap((c) => c.inseamValues || [])),
    rows: list.reduce((n, c) => n + c.rows, 0),
    text: clip(list.map((c) => c.text).join(' | '), 300)
  };
}
const CHART_TABLE_SELECTORS = ['[id^="fit-sizechartv2-"] table', '#sizeChartFlyoutTable', '#size-chart-table', '[id*="size-chart" i] table', '[id*="sizechart" i] table', '.size-chart table',
  '[id^="a-popover-"][id*="size" i] table', '.a-popover-preload table'];
const CHART_PAGE_TABLE_SELECTORS = ['#aplus table', '#productDescription table', '#aplus_feature_div table'];
const CHART_ROOT_SELECTORS = '[id^="fit-sizechartv2-"], .fit-sizechartv2-popover-content, [id^="a-popover-"][id*="size" i], [id*="size-chart" i], [id*="sizechart" i], .size-chart';
function chartTablesFromHtml(html, deps) {
  const Parser = deps.DOMParser || globalThis.DOMParser;
  if (!Parser || typeof html !== 'string' || html.length > CHART_MAX_HTML) return { tables: [], image: false };
  const d = new Parser().parseFromString(html, 'text/html');
  const tables = [...d.querySelectorAll('table')];
  return { tables, image: !tables.length && Boolean(d.querySelector('img')) };
}
function chartAttrJson(el, name) {
  const raw = el.getAttribute(name);
  if (!raw || raw.length > CHART_MAX_HTML) return null;
  try { const o = JSON.parse(raw); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}
/** Strategy A, no network: the chart the page already holds. Returns { chart, image }. */
function readFromDocument(doc, deps = {}) {
  const found = new Set();
  const add = (t) => { if (t && !found.has(t)) found.add(t); };
  for (const sel of CHART_TABLE_SELECTORS) {
    for (const el of doc.querySelectorAll(sel)) add(el);
  }
  for (const el of doc.querySelectorAll('#sizeChartFlyoutTable, #size-chart-table')) if (el.tagName !== 'TABLE') { const t = el.querySelector('table'); if (t) add(t); }
  for (const sel of CHART_PAGE_TABLE_SELECTORS) {
    for (const t of doc.querySelectorAll(sel)) { const first = t.querySelector('th, td'); if (first && /^size/i.test(chartCellText(first))) add(t); }
  }
  for (const tpl of doc.querySelectorAll('template')) { if (tpl.content) for (const t of tpl.content.querySelectorAll('table')) add(t); }
  let image = false;
  for (const el of doc.querySelectorAll('[data-a-popover], [data-a-modal], [data-popover]')) {
    for (const name of ['data-a-popover', 'data-a-modal', 'data-popover']) {
      const o = chartAttrJson(el, name);
      const html = o && (o.content || o.html || o.inlineContent);
      if (typeof html === 'string' && /size/i.test(html)) {
        const r = chartTablesFromHtml(html, deps);
        for (const t of r.tables) add(t);
        if (r.image) image = true;
      }
    }
  }
  const charts = [];
  for (const t of found) {
    let c = null;
    try { c = parseChartTable(t); } catch (e) { c = null; }
    if (c) charts.push(c);
  }
  const merged = mergeCharts(charts);
  if (merged) return { chart: merged, image: false };
  if (!image) {
    for (const root of doc.querySelectorAll(CHART_ROOT_SELECTORS)) { if (root.querySelector('img') && !root.querySelector('table')) { image = true; break; } }
  }
  return { chart: null, image };
}
const CHART_TRIGGER_TEXT = /^(?:view |see |open )?(?:the )?size (?:chart|guide)(?: (?:&|and) fit)?$/i;
const CHART_POPOVER_ACTION = /a-popover|a-modal/;
/** True when clicking the element cannot navigate or submit. */
function isSafeTrigger(el) {
  if (!el || el.disabled) return false;
  const tag = String(el.tagName).toLowerCase();
  const action = (el.closest('[data-action]') || el).getAttribute('data-action') || '';
  if (tag === 'a') {
    const href = (el.getAttribute('href') || '').trim();
    if (!href || href.startsWith('#') || /^javascript:/i.test(href)) return true;
    return CHART_POPOVER_ACTION.test(action);
  }
  if (tag === 'button') return (el.getAttribute('type') || 'submit').toLowerCase() === 'button' || !el.closest('form');
  return el.getAttribute('role') === 'button' || CHART_POPOVER_ACTION.test(action);
}
/** The page's own size-chart link or button that opens the popover, or null. */
function findTrigger(doc) {
  const sels = ['a[data-csa-c-slot-id="sizeguide-desktop-popover"]', '[data-csa-c-slot-id*="sizeguide" i] a', '#size-chart-url', '#sizeChartFlyoutTrigger'];
  for (const sel of sels) {
    for (const el of doc.querySelectorAll(sel)) if (isSafeTrigger(el)) return el;
  }
  for (const el of doc.querySelectorAll('a, button, [role="button"]')) {
    if (el.getAttribute('role') === 'tab') continue;
    if (el.children.length > 3) continue;
    if (CHART_TRIGGER_TEXT.test(chartCellText(el)) && isSafeTrigger(el)) return el;
  }
  return null;
}
/** The URL the trigger's own popover loads, as an absolute URL on origin, or null. Cross-origin and non-http(s) URLs return null. */
function triggerUrl(trigger, origin) {
  const holders = [trigger, trigger.closest('[data-action]'), trigger.parentElement].filter(Boolean);
  let raw = null;
  for (const h of holders) {
    for (const name of ['data-a-popover', 'data-a-modal']) {
      const o = chartAttrJson(h, name);
      if (o && typeof o.url === 'string' && o.url) { raw = o.url; break; }
    }
    if (!raw && h.getAttribute('data-url')) raw = h.getAttribute('data-url');
    if (raw) break;
  }
  if (!raw) {
    const href = (trigger.getAttribute('href') || '').trim();
    if (href && !href.startsWith('#') && !/^javascript:/i.test(href)) raw = href;
  }
  if (!raw) return null;
  try {
    const u = new URL(raw, origin + '/');
    return u.origin === origin && (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : null;
  } catch (e) { return null; }
}
/** The one network request: a read-only GET of the page's own size-chart URL, only to the page's origin, at most once per URL. Returns the response text or null. */
async function sameOriginGet(rawUrl, deps = {}) {
  const origin = deps.origin || location.origin;
  let u;
  try { u = new URL(rawUrl, origin + '/'); } catch (e) { return null; }
  if (u.origin !== origin) return null;
  const guard = deps.fetched || chartFetched;
  if (guard.has(u.href)) return null;
  guard.add(u.href);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), CHART_TIMING.fetchMs) : null;
  try {
    const res = await fetch(u.href, { method: 'GET', credentials: 'same-origin', redirect: 'error', signal: ctl ? ctl.signal : undefined });
    if (!res || !res.ok) return null;
    const text = await res.text();
    return text.length > CHART_MAX_HTML ? null : text;
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
const CHART_POPOVER_RX = /popover|modal|lightbox|flyout|overlay|a-sheet|a-dialog/i;
const CHART_CLOSE_SEL = '.a-popover-header .a-button-close, button.a-button-close, [data-action="a-popover-close"], button[aria-label="Close" i], [aria-label="Close" i], .a-popover-close, [data-action="a-modal-close"]';
const chartDelay = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Strategies B (hide = true) and C (hide = false). Clicks the page's own trigger, reads the chart, closes the popover and restores styles, focus and scroll.
 * Returns { chart, image, sawPopover, forced, ms }.
 */
async function openAndRead(doc, trigger, hide, deps = {}) {
  const win = doc.defaultView;
  const t0 = Date.now();
  const wait = hide ? CHART_TIMING.bWaitMs : CHART_TIMING.cWaitMs;
  const html = doc.documentElement;
  const body = doc.body;
  const before = {
    active: doc.activeElement, x: win.scrollX, y: win.scrollY,
    bodyClass: body.getAttribute('class'), bodyStyle: body.getAttribute('style'), htmlClass: html.getAttribute('class'), htmlStyle: html.getAttribute('style')
  };
  const touched = [];
  const added = [];
  const hideEl = (el) => {
    if (!el.style || touched.some((t) => t.el === el || t.el.contains(el))) return;
    touched.push({ el, style: el.getAttribute('style') });
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
  };
  const MO = win.MutationObserver;
  const obs = new MO((records) => {
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          added.push(n);
          if (hide) hideEl(n);
        }
      } else if (hide && r.type === 'attributes' && r.target !== body && r.target !== html && CHART_POPOVER_RX.test(String(r.target.className) + ' ' + r.target.id)) {
        hideEl(r.target);
      }
    }
  });
  obs.observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-hidden', 'style'] });
  const out = { chart: null, image: false, sawPopover: false, forced: false, ms: 0, visibleMs: 0 };
  let tClick = Date.now();
  try {
    tClick = Date.now();
    trigger.click();
    const deadline = tClick + wait;
    for (;;) {
      await chartDelay(CHART_TIMING.pollMs);
      if (added.length || touched.length) out.sawPopover = true;
      const r = readFromDocument(doc, deps);
      if (r.chart || r.image) { out.chart = r.chart; out.image = r.image; break; }
      if (Date.now() >= deadline || (deps.isCancelled && deps.isCancelled())) break;
    }
  } finally {
    // Close: the popover's own close control first, then Escape. Nothing may stay open.
    const attached = () => added.filter((n) => n.isConnected && CHART_POPOVER_RX.test(String(n.className) + ' ' + n.id));
    const roots = [...added, ...touched.map((t) => t.el)].filter((n) => n.isConnected);
    if (attached().length || touched.length) {
      let btn = null;
      for (const n of roots) { btn = n.querySelector(CHART_CLOSE_SEL); if (btn) break; }
      if (btn) btn.click();
      else {
        const target = doc.activeElement || body;
        for (const t of [target, doc]) t.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      }
      // Strategy C is visible: the whole open-to-close window is capped (cVisibleMaxMs), so a stuck popover is removed instead of waited for.
      const until = hide ? Date.now() + CHART_TIMING.closeWaitMs : Math.min(Date.now() + CHART_TIMING.cCloseWaitMs, tClick + CHART_TIMING.cVisibleMaxMs);
      while (attached().length && Date.now() < until) await chartDelay(CHART_TIMING.pollMs);
      const still = attached();
      if (still.length) { for (const n of still) n.remove(); out.forced = true; }
    }
    obs.disconnect();
    for (const t of touched) {
      if (!t.el.isConnected) continue;
      if (t.style == null) t.el.removeAttribute('style'); else t.el.setAttribute('style', t.style);
    }
    for (const [el, cls, sty] of [[body, before.bodyClass, before.bodyStyle], [html, before.htmlClass, before.htmlStyle]]) {
      if (el.getAttribute('class') !== cls) { if (cls == null) el.removeAttribute('class'); else el.setAttribute('class', cls); }
      if (el.getAttribute('style') !== sty) { if (sty == null) el.removeAttribute('style'); else el.setAttribute('style', sty); }
    }
    const a = before.active;
    if (a && a !== body && a.isConnected) { if (doc.activeElement !== a && typeof a.focus === 'function') a.focus({ preventScroll: true }); }
    else if (doc.activeElement && doc.activeElement !== body && typeof doc.activeElement.blur === 'function') doc.activeElement.blur();
    if (win.scrollX !== before.x || win.scrollY !== before.y) win.scrollTo({ left: before.x, top: before.y, behavior: 'instant' });
    out.ms = Date.now() - t0;
    out.visibleMs = Date.now() - tClick;
  }
  return out;
}
/**
 * The whole ladder. deps: { origin, isCancelled, DOMParser, fetched, strategies: ['A','B','C'] }.
 * Returns { status: 'read' | 'image' | 'none' | 'unread', strategy, flash, ms, ...chart }.
 */
async function readChart(doc, deps = {}) {
  const t0 = Date.now();
  const allowed = deps.strategies || ['A', 'B', 'C'];
  const done = (o) => ({ ...o, ms: Date.now() - t0 });
  const a = readFromDocument(doc, deps);
  if (a.chart) return done({ ...a.chart, status: 'read', strategy: 'A', flash: false });
  if (a.image) return done({ status: 'image', strategy: 'A', flash: false });
  const trigger = findTrigger(doc);
  if (!trigger) return done({ status: 'none', strategy: null, flash: false });
  if (deps.isCancelled && deps.isCancelled()) return done({ status: 'unread', strategy: null, flash: false });
  const origin = deps.origin || location.origin;
  const url = allowed.includes('A') ? triggerUrl(trigger, origin) : null;
  if (url) {
    const text = await sameOriginGet(url, { ...deps, origin });
    if (text) {
      const r = chartTablesFromHtml(text, deps);
      const charts = r.tables.map((t) => { try { return parseChartTable(t); } catch (e) { return null; } }).filter(Boolean);
      const m = mergeCharts(charts);
      if (m) return done({ ...m, status: 'read', strategy: 'A', flash: false, fetched: true });
      if (r.image) return done({ status: 'image', strategy: 'A', flash: false, fetched: true });
    }
  }
  if (deps.isCancelled && deps.isCancelled()) return done({ status: 'unread', strategy: null, flash: false });
  let sawPopover = false;
  if (allowed.includes('B')) {
    const b = await openAndRead(doc, trigger, true, deps);
    sawPopover = b.sawPopover;
    if (b.chart) return done({ ...b.chart, status: 'read', strategy: 'B', flash: false, forced: b.forced });
    if (b.image) return done({ status: 'image', strategy: 'B', flash: false });
  }
  if (allowed.includes('C') && sawPopover && Date.now() - t0 < CHART_TIMING.budgetMs && !(deps.isCancelled && deps.isCancelled())) {
    const c = await openAndRead(doc, trigger, false, deps);
    if (c.chart) return done({ ...c.chart, status: 'read', strategy: 'C', flash: true, forced: c.forced, visibleMs: c.visibleMs });
    if (c.image) return done({ status: 'image', strategy: 'C', flash: true, visibleMs: c.visibleMs });
    return done({ status: 'unread', strategy: 'C', flash: true, visibleMs: c.visibleMs });
  }
  return done({ status: 'unread', strategy: null, flash: false });
}

// ---- fit-feedback ----
// Reads Amazon's own customer fit summary (0.3.0). Individual reviews, questions and answers are never read.
// Three places, in this order: the fit histogram ("Runs small 62%"), the "Fit to Size Sentiment" details row, and the fit sentence of the "Customers say" summary.
// The result is customer feedback, not a statement by the listing.

const FB_REVIEW_SEL = '[data-hook="review"], [data-hook="review-body"], [data-hook="review-collapsed"], .review, [id^="customer_review"], #cm_cr-review_list, #cm-cr-dp-review-list';
const FB_DEG = String.raw`(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|somewhat\s+|very\s+|quite\s+|too\s+)?`;
const FB_SMALL = new RegExp(String.raw`(?<![a-z])(?:runs?|ran|running|fits?|fitting|sizes?\s+run)\s+${FB_DEG}(?:small|smaller|tight|snug|narrow)(?![a-z])`, 'i');
const FB_LARGE = new RegExp(String.raw`(?<![a-z])(?:runs?|ran|running|fits?|fitting|sizes?\s+run)\s+${FB_DEG}(?:large|larger|big|bigger|loose|roomy|wide)(?![a-z])`, 'i');
const FB_TRUE = /(?<![a-z])(?:true\s+to\s+size|fits?\s+(?:as\s+expected|true|perfectly)|as\s+expected)(?![a-z])/i;
const FB_NOT_TRUE = /(?<![a-z])(?:not|isn't|aren't|doesn't|don't|never)\s+(?:\w+\s+){0,2}true\s+to\s+size/i;
const FB_HEDGE = /(?<![a-z])(?:some|others|mixed|while|however|although|but)(?![a-z])/i;
/** 'small', 'large' or 'true' when the text states exactly one direction, else null. */
function fitDirectionOf(text) {
  const t = String(text || '');
  if (FB_NOT_TRUE.test(t)) return null;
  const hits = [];
  if (FB_SMALL.test(t)) hits.push('small');
  if (FB_LARGE.test(t)) hits.push('large');
  if (FB_TRUE.test(t)) hits.push('true');
  return hits.length === 1 ? hits[0] : null;
}
const fbPercent = (text) => { const m = /(\d{1,3})\s?%/.exec(String(text || '')); return m && Number(m[1]) <= 100 ? Number(m[1]) : null; };
const FB_LABEL = String.raw`runs?\s+${FB_DEG}(?:small|large|big)|true\s+to\s+size|fits?\s+as\s+expected`;
const FB_SHARE_AFTER = new RegExp(String.raw`(${FB_LABEL})[^0-9%a-z]{0,12}(\d{1,3})\s?%`, 'gi');
const FB_SHARE_BEFORE = new RegExp(String.raw`(\d{1,3})\s?%[^0-9a-z]{0,8}(?:of\s+customers\s+)?(?:say\s+)?(?:it\s+)?(${FB_LABEL})`, 'gi');
const fbClass = (label) => { const l = label.toLowerCase(); return /small/.test(l) ? 'small' : /large|big/.test(l) ? 'large' : 'true'; };
function readHistogram(doc) {
  const all = doc.body ? doc.body.textContent || '' : '';
  if (!all.includes('%') || !(new RegExp(FB_SHARE_AFTER.source, 'i').test(all) || new RegExp(FB_SHARE_BEFORE.source, 'i').test(all))) return null;
  const shares = {};
  let text = '';
  const rx = /runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+)?(?:small|large|big)|true\s+to\s+size|fits?\s+as\s+expected/i;
  for (const el of doc.querySelectorAll('div, span, li, tr, td, p')) {
    if (el.children.length > 14 || el.closest(FB_REVIEW_SEL)) continue;
    const t = textOf(el, 300).replace(/\s+/g, ' ');
    if (t.length > 220 || !t.includes('%') || !rx.test(t)) continue;
    const local = {};
    for (const m of t.matchAll(FB_SHARE_AFTER)) local[fbClass(m[1])] = Number(m[2]);
    // "62% say it runs small" (number first) is read only when no label is followed by its number, so "Runs small 62% True to size 30%" is not misread.
    if (!Object.keys(local).length) for (const m of t.matchAll(FB_SHARE_BEFORE)) local[fbClass(m[2])] = Number(m[1]);
    for (const [k, v] of Object.entries(local)) if (v <= 100 && !(k in shares)) { shares[k] = v; text = text || t; }
  }
  if (!Object.keys(shares).length) return null;
  const top = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
  const total = Object.values(shares).reduce((n, v) => n + v, 0);
  // With every outcome listed the top one must carry at least 40 %; a lone stated share is taken as stated.
  if (Object.keys(shares).length > 1 && (top[1] < 40 || top[1] * 2 < total * 0.8)) return { direction: 'mixed', percent: top[1], shares, source: 'histogram', text: clip(text, 160) };
  return { direction: top[0], percent: top[1], shares, source: 'histogram', text: clip(text, 160) };
}
const FB_ROW_LABEL = /^\s*(?:fit\s+to\s+size(?:\s+sentiment)?|fit\s+sentiment|customer\s+fit(?:\s+feedback)?)\s*:?\s*$/i;
function readSentimentRow(doc) {
  for (const tr of doc.querySelectorAll('tr')) {
    const cells = tr.querySelectorAll('th, td');
    if (cells.length < 2 || !FB_ROW_LABEL.test(textOf(cells[0], 100))) continue;
    const value = textOf(cells[1], 200).replace(/\s+/g, ' ').trim();
    const dir = fitDirectionOf(value);
    if (dir) return { direction: dir, percent: fbPercent(value), shares: null, source: 'row', text: clip(value, 160) };
    if (value) return { direction: 'mixed', percent: null, shares: null, source: 'row', text: clip(value, 160) };
  }
  for (const li of doc.querySelectorAll('#detailBullets_feature_div li, #productFactsDesktopExpander li')) {
    const t = textOf(li, 300).replace(/\s+/g, ' ');
    const i = t.indexOf(':');
    if (i > 0 && FB_ROW_LABEL.test(t.slice(0, i))) {
      const dir = fitDirectionOf(t.slice(i + 1));
      if (dir) return { direction: dir, percent: fbPercent(t), shares: null, source: 'row', text: clip(t.slice(i + 1).trim(), 160) };
    }
  }
  return null;
}
const FB_ASPECT_HEAD = /customers?\s+mention\s+(?:fit|sizing|size)(?![a-z])/i;
function readSummarySentence(doc) {
  for (const panel of doc.querySelectorAll('[id^="rh_controls_aspect_"]')) {
    if (!FB_ASPECT_HEAD.test(textOf(panel, 400).slice(0, 400))) continue;
    for (const span of panel.querySelectorAll('span')) {
      if (span.children.length > 3) continue;
      const t = textOf(span, 600).replace(/\s+/g, ' ');
      if (t.length < 30 || t.length > 500 || !/^customers?\b/i.test(t) || FB_ASPECT_HEAD.test(t)) continue;
      const hedged = FB_HEDGE.test(t);
      const dir = fitDirectionOf(t);
      if (dir && !hedged) return { direction: dir, percent: fbPercent(t), shares: null, source: 'summary', text: clip(t, 160) };
      return { direction: hedged ? 'mixed' : 'unclear', percent: null, shares: null, source: 'summary', text: clip(t, 160) };
    }
  }
  return null;
}
/** null when the page shows no customer fit feedback; otherwise { direction: 'small' | 'large' | 'true' | 'mixed' | 'unclear', percent, shares, source, text }. */
function readFitFeedback(doc) {
  return readHistogram(doc) || readSentimentRow(doc) || readSummarySentence(doc);
}

// ---- checks/fit ----
// Fit class and special size type. Variant selectors and rows are compared with title, bullets, description and A+.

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
const FIT_ORDER = ['skinny', 'slim', 'regular', 'relaxed', 'oversized'];
/** Fit class named by a structured value (a selector option or a Fit row), bare words allowed. */
function fitClassOf(text) {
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
function dimKinds(ctx) {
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
const CHECK_FIT = {
  id: 'fit-class', attr: 'fit-class', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    return toFinding('fit-class', decide(fitReadings(ctx), fitRelation), FIT_RULE);
  }
};

const TYPE_FREE_RX = /(?<![a-z])(plus[ -]sizes?|extended[ -]sizes?|curvy|xl\+|petite|big\s*(?:&|and)\s*tall|tall[ -](?:sizes?|fit)|maternity|pregnancy)(?![a-z])/i;
/** Size type named by a structured value (selector option or row); bare words allowed. */
function sizeTypeOf(text, structured = true) {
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
function sizeTypeReadings(ctx) {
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
const CHECK_SIZE_TYPE = {
  id: 'size-type', attr: 'size-type', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const readings = sizeTypeReadings(ctx);
    const f = toFinding('size-type', decide(readings, typeRelation), SIZE_TYPE_RULE);
    if (f.tier === 'inconsistent') return f;
    const n = extendedNote(ctx, readings);
    return n || f;
  }
};

// ---- checks/size ----
// Size system, size advice and size chart against size options.

const SYSTEM_RULE = { id: 'size-system', title: 'Size system', text: 'Reads sizes that name a system (UK, US, EU, India) from the selected size, size rows, title, bullets and description. On Amazon.com a bare number in the selected size or a Size row is read as a US size (US shoe sizes may carry a group word such as Men\'s or Big Kid and a width letter M or W). The same number under two systems is an apparent inconsistency unless the page states a conversion (for example "UK 8 / US 9"). Different numbers that fit the usual adult conversion offsets (US = UK + 1 or 2, EU = UK + 33 or 34, within 1) are compatible; other differing numbers are a note.' };
const ADVICE_RULE = { id: 'size-advice', title: 'Size advice', text: 'Looks for seller wording that the item runs small or large ("runs small", "size up", "order a size down"). Any such wording is a note because it says the size label does not match the fit. "True to size" against "runs small" from another source is an apparent inconsistency. Conditional advice ("if you are between sizes, size up") and negated wording are ignored.' };
const CHART_RULE = { id: 'size-chart', title: 'Size chart against size options', text: 'Compares the sizes in a size-chart table on the page with the sizes offered in the size selector (XXL = 2XL). An offered size missing from the chart is an apparent inconsistency. Chart sizes that are not offered give no finding: the chart lists the full range of the brand. Charts that exist only as an image are not read.' };

const SIZE_ROW_RX = /^(?:size|size system|size standard|size map)$/i;
const toUk = (system, n, women) => {
  if (system === 'uk' || system === 'ind') return n;
  if (system === 'us') return n - (women ? 2 : 1);
  return n - (women ? 33 : 34);
};
const canon = (s) => (s === 'ind' ? 'uk' : s);
function sizeSystemReadings(ctx) {
  const out = [];
  const selected = ctx.selected('size_name');
  const sel = selected && parseSize(selected);
  // On Amazon.com a bare number with no system named is a US size; on Amazon.in it is left unread, as before.
  const us = ctx.facts.market === 'com';
  if (sel && sel.system) out.push(rd('size-system', { system: sel.system, number: sel.number }, selected, variantSource('size_name')));
  else if (us && sel && sel.number != null && !sel.alpha) out.push(rd('size-system', { system: 'us', number: sel.number }, selected, variantSource('size_name')));
  else if (!selected) {
    const parsed = ctx.options('size_name').map(parseSize).filter((p) => p && p.system);
    const systems = new Set(parsed.map((p) => canon(p.system)));
    if (parsed.length >= 2 && systems.size === 1) out.push(rd('size-system', { system: parsed[0].system, number: null }, ctx.options('size_name').slice(0, 3).join(', '), variantSource('size_name')));
  }
  for (const row of ctx.rowsLike(SIZE_ROW_RX)) {
    const p = parseSize(row.value);
    if (p && p.system) out.push(rd('size-system', { system: p.system, number: p.number }, row.value, row.source));
    else if (us && p && p.number != null && !p.alpha) out.push(rd('size-system', { system: 'us', number: p.number }, row.value, row.source));
  }
  for (const f of ctx.cart ? [...ctx.free, ctx.cart] : ctx.free) {
    // In the title, sizes are read from the end zone only (after the brand and department); the same for the item title (cart).
    for (const clause of (f.source.id === 'title' ? ctx.titleEndOk : f.source.id === 'cart' ? f.endOk : f.ok)) {
      for (const s of systemSizesIn(clause)) out.push(rd('size-system', { system: s.system, number: s.number }, s.raw, f.source));
    }
  }
  return out;
}
const CHECK_SIZE_SYSTEM = {
  id: 'size-system', attr: 'size-system', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const conv = conversionPairs(ctx.free.flatMap((f) => f.all));
    const rel = (a, b) => {
      const x = a.value; const y = b.value;
      const sx = canon(x.system); const sy = canon(y.system);
      if (sx === sy) return 'same';
      if (conv.has([sx, sy].sort().join('|')) || conv.has([x.system, y.system].sort().join('|'))) return 'compatible';
      if (x.number == null || y.number == null) return 'adjacent';
      if (x.number === y.number) return 'conflict';
      for (const women of [false, true]) if (Math.abs(toUk(sx, x.number, women) - toUk(sy, y.number, women)) <= 1) return 'compatible';
      return 'adjacent';
    };
    const f = toFinding('size-system', decide(sizeSystemReadings(ctx), rel), SYSTEM_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; the two size systems differ.` });
    if (f.tier === 'inconsistent') f.headline = `Apparent inconsistency: ${f.evidence[0].sourceLabel} says '${f.evidence[0].text}', ${f.evidence[1].sourceLabel} says '${f.evidence[1].text}' (the same number under two size systems).`;
    return f;
  }
};

const SMALL_RX = /(?<![a-z])(?:runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|very\s+)?small|fits?\s+(?:small|snug|tight|smaller)|(?:sizes?\s+)?runs?\s+(?:small|smaller)|(?:size|order)\s+(?:one\s+|1\s+|a\s+)?(?:size\s+)?(?:up|bigger|larger)|go\s+(?:a\s+size\s+)?(?:up|bigger|larger)|size\s+up|take\s+(?:a\s+size|one\s+size)\s+(?:up|larger|bigger))(?![a-z])/i;
const LARGE_RX = /(?<![a-z])(?:runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|very\s+)?(?:large|big)|fits?\s+(?:large|loose|bigger|big)|(?:size|order)\s+(?:one\s+|1\s+|a\s+)?(?:size\s+)?(?:down|smaller)|size\s+down|go\s+(?:a\s+size\s+)?(?:down|smaller))(?![a-z])/i;
const TRUE_RX = /(?<![a-z])(?:true\s+to\s+size|fits?\s+(?:as\s+expected|perfectly|true))(?![a-z])/i;
const CONDITIONAL_RX = /\bif\s+(?:you\s+are\s+|you're\s+)?(?:in\s+between|between|unsure|in\s+doubt|not\s+sure)|\bfor\s+a\s+(?:looser|relaxed|loose|snug|tighter)\s+fit|\bif\s+you\s+prefer\b/i;
/** The listing's own size advice: readings valued runs-small, runs-large or true. Used by the size advice check and the customer fit feedback check. */
function sizeAdviceReadings(ctx) {
  const readings = [];
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      if (CONDITIONAL_RX.test(clause)) continue;
      for (const [cls, rx] of [['runs-small', SMALL_RX], ['runs-large', LARGE_RX], ['true', TRUE_RX]]) {
        for (const h of hits(clause, rx)) {
          if (/^\s*(?:than|compared|vs|versus)\b/i.test(clause.slice(h.index + h.m[0].length))) continue;
          readings.push(rd('size-advice', cls, h.raw, f.source, { sentence: clause.slice(0, 120) }));
        }
      }
    }
  }
  return readings;
}
const CHECK_SIZE_ADVICE = {
  id: 'size-advice', attr: 'size-advice', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const readings = sizeAdviceReadings(ctx);
    const off = readings.filter((r) => r.value !== 'true');
    if (!off.length) return uncheckedFinding('size-advice', readings.length ? 'one-source' : 'no-data', ADVICE_RULE);
    const trueR = readings.find((r) => r.value === 'true' && !off.some((o) => o.source.id === r.source.id));
    const first = off[0];
    const ev = [first, ...(trueR ? [trueR] : [])].map((r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.q.sentence || r.raw).slice(0, 80), value: r.value }));
    if (trueR) return directFinding('size-advice', 'inconsistent', `Apparent inconsistency: ${trueR.source.label} says '${trueR.raw}', ${first.source.label} says '${first.raw}'.`, ev, ADVICE_RULE, { cautions: first.source.weak || trueR.source.weak ? ['variant-description'] : [], say: { a: { v: trueR.raw, src: trueR.source.label }, b: { v: first.raw, src: first.source.label } } });
    const dir = first.value === 'runs-small' ? 'runs small' : 'runs large';
    return directFinding('size-advice', 'note', `Note: ${first.source.label} says '${first.raw}' (the item ${dir}); check reviews and the size chart.`, ev, ADVICE_RULE, { cautions: first.source.weak ? ['variant-description'] : [], say: { a: { v: first.raw, src: first.source.label }, but: `that means the item ${dir}, so its size label may not match the fit` } });
  }
};

const ALPHA_KEY_RX = /^(?:XXS|XS|S|M|L|XL|[2-5]XL)$/;
const IGNORED_SIZES = /^(?:FREE SIZE|ONE SIZE|CUSTOM)$/i;
const CHECK_SIZE_CHART = {
  id: 'size-chart', attr: 'size-chart', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    // The automatic size-chart reading (0.3.0) replaces this check on a page whose chart it read; the chart-* checks cover that page.
    if (facts.chartRead && facts.chartRead.status === 'read') return null;
    const chart = facts.sizeChart;
    const offered = ctx.options('size_name');
    if (chart && mostlyComposite(offered)) {
      const { layout, missing: miss } = compositeMissing(offered, chart.sizes, chart.text);
      if (layout === 'unknown') return uncheckedFinding('size-chart', 'chart-layout', CHART_RULE);
      const ev = [{ sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: offered.join(',') }, { sourceLabel: SRC.sizechart.label, level: 'variant', kind: 'sizechart', text: chart.sizes.join(', ').slice(0, 80), value: chart.sizes.join(',') }];
      if (miss.length) {
        const labels = miss.map((m) => m.label); const why = compositeWhy(miss);
        return directFinding('size-chart', 'inconsistent', `Apparent inconsistency: Size options offer ${labels.join(', ')}, but the size chart has no ${why}.`, ev, CHART_RULE, { details: [`Offered sizes the chart does not cover: ${labels.join(', ')}.`], say: { text: `Size options offer ${quoteFew(labels)} \u2014 but the size chart has no ${why}.` } });
      }
      return directFinding('size-chart', 'consistent', 'Consistent: every offered size is in the size chart.', ev, CHART_RULE, { say: { ok: 'every offered size is in the size chart' } });
    }
    const ck = chart ? [...new Set(chart.sizes.map(sizeKey).filter(Boolean))] : [];
    const ok = [...new Set(offered.filter((o) => !IGNORED_SIZES.test(o.trim())).map(sizeKey).filter(Boolean))];
    if (!chart) return uncheckedFinding('size-chart', 'no-chart', CHART_RULE);
    if (ck.length < 3 || ok.length < 3) return uncheckedFinding('size-chart', 'no-data', CHART_RULE);
    const alphaC = ck.every((k) => ALPHA_KEY_RX.test(k)); const alphaO = ok.every((k) => ALPHA_KEY_RX.test(k));
    const stripSys = (k) => k.replace(/^(?:uk|us|eu|ind) /, '');
    const ck2 = alphaC ? ck : ck.map(stripSys); const ok2 = alphaO ? ok : ok.map(stripSys);
    if (alphaC !== alphaO) return uncheckedFinding('size-chart', 'system-differs', CHART_RULE);
    const missing = ok2.filter((k) => !ck2.includes(k));
    const evOffered = { sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: ok2.join(',') };
    const evChart = { sourceLabel: SRC.sizechart.label, level: 'variant', kind: 'sizechart', text: chart.sizes.join(', ').slice(0, 80), value: ck2.join(',') };
    if (missing.length) return directFinding('size-chart', 'inconsistent', `Apparent inconsistency: Size options offer ${missing.join(', ')}, which the size chart does not list.`, [evOffered, evChart], CHART_RULE, { say: { lead: 'Size options offer', a: { v: missing.join(', ') }, but: `the size chart does not list ${missing.length > 1 ? 'them' : 'it'}` } });
    // The chart is the brand's full size list: chart sizes that are not offered are normal (0.3.2) and give no finding.
    return directFinding('size-chart', 'consistent', 'Consistent: every offered size is in the size chart.', [evOffered, evChart], CHART_RULE, { say: { ok: 'every offered size is in the size chart' } });
  }
};

// ---- checks/size-title ----
// Selected size against the item's own title (0.3.2). The size in the selector must be the size named by the item title of the selected
// child ASIN (as it reads in the cart) and by a Size row. The page title comes from the parent ASIN and describes the whole family, so it is not used.
// Labels are normalised cosmetically only (XL = X-Large, XXL = 2XL, 32W x 30L); sizes are never converted between systems.

const SIZE_TITLE_RULE = { id: 'size-title', title: 'Selected size against the title', text: 'Reads the size in the size selector and compares it with the item title of the selected child ASIN (as it reads in the cart: from the variation data of the page, an Item name row or the per-variant document title) and with a Size row. The page title comes from the parent ASIN and is not used, because it describes the whole family; without an item title or Size row there is no finding. A different size in the same system, or a size in another system, is an apparent inconsistency: sizes are not converted, because buyers cannot see that equivalence. Labels match when they differ only in spelling (XL = X-Large, XXL = 2XL). A title that names a range or several sizes ("Sizes 6-12", "S-XXL", "US 8 or 9") lists the range and gives no finding. A title with no size gives no finding.' };
const ST_SYS = String.raw`(?:uk|us|eu|eur|ind|india)`;
const ST_NUM = String.raw`\d{1,2}(?:\.\d)?`;
const ST_ALPHA = String.raw`(?:[2-5]x[ -]?large|x{1,3}[ -]?(?:small|large)|extra[ -](?:small|large)|small|medium|large|xxs|xs|xxxl|xxl|[2-5]xl|xl)`;
const ST_WAIST_RX = /(?<![\d])(\d{2})\s?w\s?x\s?(\d{2})\s?l(?![a-z])/gi;
const ST_TOKEN_RX = new RegExp(String.raw`(?<![a-z\d])(?:${ST_SYS}[ :-]*${ST_NUM}(?![\d])|${ST_NUM}[ ]?${ST_SYS}(?![a-z])|size[ :]+${ST_NUM}(?![\d]))(?![a-z])`, 'gi');
// A letter size counts only as a whole comma or dash segment ("..., Indigo, Medium" or "Size M"), so "Large Logo Tee" is not a size.
const ST_ALPHA_SEG_RX = new RegExp(String.raw`^(?:size[ :]+)?(?:${ST_ALPHA}|[sml])(?:\s+(?:regular|tall|petite|plus|short|long|big\s*(?:&|and)\s*tall))?$`, 'i');
// "Sizes 6-12", "S-XXL", "Small to Large", "US 8 or 9", "8/9": a range of sizes.
const ST_RANGE_RX = new RegExp(String.raw`\bsizes\b|(?<![a-z\d])(?:${ST_NUM}|${ST_ALPHA}|[sml])\s*(?:-|\u2013|to|or|/|&)\s*(?:${ST_SYS}\s*)?(?:${ST_NUM}|${ST_ALPHA}|[sml])(?![a-z\d])`, 'i');
const ST_LABEL = { selector: 'Size selector', cart: 'Item title (cart)' };
const ST_ROW_RX = /^size$/i;

/** One size as a comparable value: { kind: 'waist'|'alpha'|'num', key, system, raw }, or null. */
function sizeValueOf(text, market) {
  const raw = String(text || '').trim();
  const w = /(\d{2})\s?w\s?x\s?(\d{2})\s?l/i.exec(raw);
  if (w) return { kind: 'waist', key: `${w[1]}Wx${w[2]}L`, system: null, raw };
  const word = usSizeWord(raw.replace(/^size\s*[:\-]?\s*/i, ''));
  if (word) return { kind: 'alpha', key: word, system: null, raw };
  const p = parseSize(raw);
  if (!p) return null;
  if (p.alpha) return { kind: 'alpha', key: normAlpha(p.alpha), system: null, raw };
  const system = p.system ? (p.system === 'ind' ? 'uk' : p.system) : (market === 'com' ? 'us' : null);
  return { kind: 'num', key: String(p.number), system, raw };
}
/** Sizes named in a title zone: { sizes: [value], range: boolean }. */
function titleSizes(text, market) {
  const t = String(text || '').normalize('NFKC');
  const out = [];
  for (const m of t.matchAll(ST_WAIST_RX)) out.push(sizeValueOf(m[0], market));
  const rest = t.replace(ST_WAIST_RX, ' ');
  for (const m of rest.matchAll(ST_TOKEN_RX)) { const v = sizeValueOf(m[0], market); if (v) out.push(v); }
  for (const seg of rest.split(/\s*(?:,|;|\||\s[-\u2013\u2014]\s)\s*/)) {
    const s = seg.trim().replace(/\s+(?:regular|tall|petite|plus|short|long|big\s*(?:&|and)\s*tall)$/i, '');
    if (ST_ALPHA_SEG_RX.test(seg.trim())) { const v = sizeValueOf(s.replace(/^size[ :]+/i, ''), market); if (v) out.push(v); }
  }
  const sizes = out.filter(Boolean);
  const distinct = new Set(sizes.map((s) => s.kind + ':' + (s.system || '') + ':' + s.key));
  return { sizes, range: ST_RANGE_RX.test(rest) || distinct.size > 1 };
}
function relate(sel, t) {
  if (sel.kind !== t.kind) return 'conflict';
  if (sel.kind === 'num' && sel.system && t.system && sel.system !== t.system) return 'conflict';
  return sel.key === t.key ? 'same' : 'conflict';
}
const CHECK_SIZE_TITLE = {
  id: 'size-title', attr: 'size-title', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const selText = ctx.selected('size_name');
    const sel = selText ? sizeValueOf(selText, facts.market) : null;
    if (!sel) return uncheckedFinding('size-title', selText ? 'no-data' : 'one-source', SIZE_TITLE_RULE);
    const sources = [];
    if (facts.childTitle) sources.push({ label: ST_LABEL.cart, text: titleZones(facts.childTitle, facts.brands).end });
    for (const row of ctx.rowsLike(ST_ROW_RX)) sources.push({ label: row.source.label, text: row.value, row: true });
    const evSel = { sourceLabel: ST_LABEL.selector, level: 'variant', kind: 'selector', text: selText, value: sel.key };
    let agree = null;
    for (const s of sources) {
      const found = s.row ? { sizes: [sizeValueOf(s.text, facts.market)].filter(Boolean), range: ST_RANGE_RX.test(s.text) } : titleSizes(s.text, facts.market);
      if (!found.sizes.length || found.range) continue;
      const t = found.sizes[0];
      const ev = [evSel, { sourceLabel: s.label, level: 'variant', kind: s.row ? 'details' : 'title', text: t.raw, value: t.key }];
      if (relate(sel, t) === 'conflict') {
        return directFinding('size-title', 'inconsistent', `Apparent inconsistency: ${ST_LABEL.selector} says '${selText}', ${s.label} says '${t.raw}'.`, ev, SIZE_TITLE_RULE, { say: { a: { v: selText, src: ST_LABEL.selector }, b: { v: t.raw, src: s.label } } });
      }
      agree = agree || { s, ev };
    }
    if (agree) return directFinding('size-title', 'consistent', `Consistent: ${ST_LABEL.selector} and ${agree.s.label} agree on size.`, agree.ev, SIZE_TITLE_RULE);
    return uncheckedFinding('size-title', 'one-source', SIZE_TITLE_RULE);
  }
};

// ---- checks/chart ----
// Checks on the size chart read automatically from the page (0.3.0): sizes, size system, special size type and units.
// facts.chartRead is set by the content script after the panel first renders; until then (and when reading is off or finds nothing) these checks are not checkable.

const CHART_SIZES_RULE = { id: 'chart-coverage', title: 'Size chart sizes against size options', text: 'Compares the size labels of the size chart the extension read from the page with the sizes offered in the size selector (XXL = 2XL; labels such as Large or X-Large read as L and XL; a shoe chart also lists its US, UK or EU size columns). An offered size the chart does not list is a note; chart sizes that are not offered give no finding, because the chart lists the full range of the brand and the selector only the sizes of this listing. The chart is read only when the page has a size-chart link or table (apparel and footwear). A chart that is only an image is not read. Switch the reading off in the options page.' };
const CHART_SYSTEM_RULE = { id: 'chart-system', title: 'Size chart system against the listing', text: 'Reads the size system of the chart (US, UK, EU or India) from its title, its header and its labels, and compares it with the size system the listing states in the selected size, size rows, title and bullets (a bare number on Amazon.com is a US size). A chart that names none of the listing\'s systems is an apparent inconsistency unless the chart lists the listing\'s system in another column. Sizes are not converted between systems, because buyers cannot see that equivalence.' };
const CHART_SPECIAL_RULE = { id: 'chart-special', title: 'Size chart against the special size type', text: 'When the listing states a special size type (Petite, Plus, Tall, Big and Tall), looks for it in the chart title and labels. A chart labelled Regular or another special type is a note. A chart that names no size type cannot be compared.' };
const CHART_UNITS_RULE = { id: 'chart-units', title: 'Size chart units against the listing', text: 'Reads the units of the chart (cm or inches) from its headers and the units of the measurements the listing states (chest, waist, hip, length, inseam, foot). A chart that gives only inches while the listing states only centimetres, or the reverse, is a note: the two are not converted for the reader. A chart that gives both is consistent.' };
const CH_ALPHA = /^(?:XXS|XS|S|M|L|XL|[2-5]XL)$/;
const CH_IGNORED = /^(?:FREE SIZE|ONE SIZE|CUSTOM)$/i;
const CH_SYSTEM_NAME = { us: 'US', uk: 'UK', eu: 'EU', ind: 'India' };
const chCanon = (s) => (s === 'ind' ? 'uk' : s);
const chStrip = (k) => k.replace(/^(?:uk|us|eu|ind) /, '');
const chartOf = (facts) => (facts.chartRead && facts.chartRead.status === 'read' ? facts.chartRead : null);
const chartEvidence = (chart, value) => ({ sourceLabel: 'Size chart', level: 'variant', kind: 'sizechart', text: String(chart.caption || chart.text || '').slice(0, 80), value: String(value).slice(0, 60) });
/** Why there is no chart to check; used by the coverage check, the only chart check that reports it. */
function noChartReason(facts) {
  const st = facts.chartRead && facts.chartRead.status;
  if (st === 'off') return 'chart-off';
  if (st === 'image') return 'chart-image';
  if (st === 'unread') return 'chart-unread';
  return 'no-chart';
}
const CHECK_CHART_COVERAGE = {
  id: 'chart-coverage', attr: 'chart-coverage', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) {
      if (!facts.chartRead) return null; // not read yet
      // Without the automatic reading, a table already on the page is still compared by the size chart check (0.2.0), so nothing is reported twice.
      if (facts.sizeChart && (!facts.chartRead || facts.chartRead.status === 'off' || facts.chartRead.status === 'unread')) return null;
      return uncheckedFinding('chart-coverage', noChartReason(facts), CHART_SIZES_RULE);
    }
    const offered = ctx.options('size_name');
    if (mostlyComposite(offered)) {
      const { layout, missing: miss } = compositeMissing(offered, chart.labels, chart.text, chart.orientation, chart.inseamValues || []);
      // A chart layout the check does not understand gives no finding (0.3.2): a failed parse never flags offered sizes.
      if (layout === 'unknown') return uncheckedFinding('chart-coverage', 'chart-layout', CHART_SIZES_RULE);
      const ev = [{ sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: offered.join(',') }, chartEvidence(chart, chart.labels.join(','))];
      if (miss.length) {
        const labels = miss.map((m) => m.label); const why = compositeWhy(miss);
        return directFinding('chart-coverage', 'note', `Note: Size options offer ${labels.join(', ')}, but the size chart has no ${why}.`, ev, CHART_SIZES_RULE, { details: [`Offered sizes the chart does not cover: ${labels.join(', ')}.`], say: { text: `Size options offer ${quoteFew(labels)} \u2014 but the size chart has no ${why}.` } });
      }
      return directFinding('chart-coverage', 'consistent', 'Consistent: every offered size is in the size chart.', ev, CHART_SIZES_RULE, { say: { ok: 'every offered size is in the size chart' } });
    }
    const keys = (list) => [...new Set(list.map(sizeKey).filter(Boolean))];
    const ck = keys(chart.labels);
    const ok = keys(offered.filter((o) => !CH_IGNORED.test(o.trim())));
    if (ck.length < 2 || ok.length < 2) return uncheckedFinding('chart-coverage', 'no-data', CHART_SIZES_RULE);
    // Compare within one label class: letter sizes with letter sizes, numbers with numbers. A stray label of the other class (a "One Size" row, a numeric extra table) does not block the check.
    const alphaO = ok.filter((k) => CH_ALPHA.test(k)).length * 2 >= ok.length;
    const pickClass = (ks) => ks.filter((k) => CH_ALPHA.test(k) === alphaO);
    const ckC = pickClass(ck); const okC = pickClass(ok);
    if (okC.length < 2) return uncheckedFinding('chart-coverage', 'system-differs', CHART_SIZES_RULE);
    // Sizes are matched as the customer sees them (0.3.2): no conversion between letter and number sizes, or between size systems.
    // An offered size in a system the chart does not show at all is reported once, by the size chart system check.
    const sysOf = (k) => { const m = /^(uk|us|eu|ind) /.exec(k); return m ? chCanon(m[1]) : null; };
    const colSystems = new Set(chart.systemColumns.map((c) => chCanon(c.system)));
    const labelSystems = new Set(chart.systems.map(chCanon).filter((s) => !colSystems.has(s)));
    const offeredSys = [...new Set(okC.map(sysOf).filter(Boolean))];
    if (!alphaO && chart.systems.length && offeredSys.length && !offeredSys.some((s) => chart.systems.map(chCanon).includes(s))) return uncheckedFinding('chart-coverage', 'system-differs', CHART_SIZES_RULE);
    const ck2 = alphaO ? ckC : ckC.map(chStrip);
    const ok2 = alphaO ? okC : okC.map(chStrip);
    const covered = (k, i) => {
      if (alphaO) return ck2.includes(k);
      const s = sysOf(okC[i]);
      if (ck2.includes(k) && (!s || !labelSystems.size || labelSystems.has(s))) return true;
      // A chart column in the same system as the offered size (a UK column next to EU) covers it; other systems do not.
      return chart.systemColumns.some((c) => (!s || chCanon(c.system) === s) && c.values.some((v) => chStrip(sizeKey(v) || '') === k));
    };
    const missing = ok2.filter((k, i) => !covered(k, i));
    const evOffered = { sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: ok2.join(',') };
    const evChart = chartEvidence(chart, ck2.join(','));
    if (missing.length) return directFinding('chart-coverage', 'note', `Note: Size options offer ${missing.join(', ')}, which the size chart does not list.`, [evOffered, evChart], CHART_SIZES_RULE, { say: { lead: 'Size options offer', a: { v: missing.join(', ') }, but: `the size chart does not list ${missing.length > 1 ? 'them' : 'it'}` } });
    // Forward matching only (0.3.2): the chart is the brand's full size list, so chart sizes that are not offered give no finding.
    return directFinding('chart-coverage', 'consistent', 'Consistent: every offered size is in the size chart.', [evOffered, evChart], CHART_SIZES_RULE, { say: { ok: 'every offered size is in the size chart' } });
  }
};
const CHECK_CHART_SYSTEM = {
  id: 'chart-system', attr: 'chart-system', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    if (!chart.systems.length) return uncheckedFinding('chart-system', 'chart-no-system', CHART_SYSTEM_RULE);
    const readings = sizeSystemReadings(ctx);
    if (!readings.length) return uncheckedFinding('chart-system', 'one-source', CHART_SYSTEM_RULE);
    const chartSet = new Set(chart.systems.map(chCanon));
    const listingSet = new Set(readings.map((r) => chCanon(r.value.system)));
    const common = [...chartSet].some((s) => listingSet.has(s));
    const names = chart.systems.map((s) => CH_SYSTEM_NAME[s] || s).join(' and ');
    if (common) return directFinding('chart-system', 'consistent', `Consistent: the size chart (${names}) and the listing name the same size system.`, [chartEvidence(chart, names), evidenceFromReading(readings[0])], CHART_SYSTEM_RULE);
    // No conversion between systems (0.3.2): buyers cannot see that UK 8 is EU 42, so a chart without the listing's system is flagged.
    const r = readings[0];
    return directFinding('chart-system', 'inconsistent', `Apparent inconsistency: ${r.source.label} says '${r.raw}', but the size chart lists only ${names} sizes.`, [chartEvidence(chart, names), evidenceFromReading(r)], CHART_SYSTEM_RULE, { say: { a: { v: r.raw, src: r.source.label }, but: `the size chart lists only ${names} sizes` } });
  }
};
const CH_TYPE_NAME = { plus: 'Plus', petite: 'Petite', tall: 'Tall', big_tall: 'Big and Tall' };
const CHECK_CHART_SPECIAL = {
  id: 'chart-special', attr: 'chart-special', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    const stated = sizeTypeReadings(ctx).filter((r) => CH_TYPE_NAME[r.value]);
    if (!stated.length) return uncheckedFinding('chart-special', 'one-source', CHART_SPECIAL_RULE);
    const labelled = chart.special.filter((s) => s !== 'regular');
    const compatible = (a, b) => a === b || (a === 'big_tall' && (b === 'tall' || b === 'plus')) || (b === 'big_tall' && (a === 'tall' || a === 'plus'));
    const hit = stated.find((r) => labelled.some((s) => compatible(r.value, s)));
    if (hit) return directFinding('chart-special', 'consistent', `Consistent: the listing says '${hit.raw}' and the size chart names the same size type.`, [chartEvidence(chart, labelled.join(',')), evidenceFromReading(hit)], CHART_SPECIAL_RULE);
    if (!labelled.length && !chart.special.includes('regular')) return uncheckedFinding('chart-special', 'chart-unlabelled', CHART_SPECIAL_RULE);
    const r = stated[0];
    const chartName = labelled.length ? labelled.map((s) => CH_TYPE_NAME[s] || s).join(' and ') : 'Regular';
    return directFinding('chart-special', 'note', `Note: ${r.source.label} says '${r.raw}', but the size chart is labelled ${chartName}.`, [chartEvidence(chart, chartName), evidenceFromReading(r)], CHART_SPECIAL_RULE, { say: { a: { v: r.raw, src: r.source.label }, but: `the size chart is labelled ${chartName}` } });
  }
};
const CH_MEASURE_UNIT_RX = /(chest|bust|waist|hips?|inseam|shoulders?|sleeves?|length|foot|heel)[^0-9]{0,18}(\d+(?:[.,]\d+)?(?:\s*[-\u2013]\s*\d+(?:[.,]\d+)?)?)\s*(cm|centimet(?:er|re)s?|inch(?:es)?|in\b|")/gi;
const CH_NOT_BODY_ROW = /package|item dimensions|product dimensions|dimensions|weight/i;
/** Units of the body or foot measurements the listing states: { units: Set, raw, source }. */
function listingUnits(ctx) {
  const units = new Set();
  let first = null;
  const scan = (text, source) => {
    for (const m of String(text || '').matchAll(CH_MEASURE_UNIT_RX)) {
      const u = /^c/i.test(m[3]) ? 'cm' : 'in';
      units.add(u);
      if (!first) first = { raw: m[0].replace(/\s+/g, ' ').trim().slice(0, 60), source };
    }
  };
  for (const f of ctx.free) for (const c of f.ok) scan(c, f.source);
  for (const row of ctx.rows) if (!CH_NOT_BODY_ROW.test(row.label)) scan(row.label + ' ' + row.value, row.source);
  return { units, first };
}
const CHECK_CHART_UNITS = {
  id: 'chart-units', attr: 'chart-units', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    const cu = chart.units.filter((u) => u === 'cm' || u === 'in');
    if (!cu.length) return uncheckedFinding('chart-units', 'chart-no-units', CHART_UNITS_RULE);
    const { units, first } = listingUnits(ctx);
    if (!units.size) return uncheckedFinding('chart-units', 'one-source', CHART_UNITS_RULE);
    const name = (u) => (u === 'cm' ? 'centimetres' : 'inches');
    const ev = [chartEvidence(chart, cu.join(',')), { sourceLabel: first.source.label, level: first.source.level, kind: first.source.kind, text: first.raw, value: [...units].join(',') }];
    if (cu.some((u) => units.has(u))) return directFinding('chart-units', 'consistent', 'Consistent: the size chart and the listing use the same measurement units.', ev, CHART_UNITS_RULE);
    return directFinding('chart-units', 'note', `Note: the size chart is in ${cu.map(name).join(' and ')}, but ${first.source.label} states measurements in ${[...units].map(name).join(' and ')} ('${first.raw}'); the units are not converted.`, ev, CHART_UNITS_RULE, { say: { a: { v: first.raw, src: first.source.label }, but: `the size chart is in ${cu.map(name).join(' and ')} only, with no conversion` } });
  }
};

// ---- checks/customer-fit ----
// Customer fit feedback (0.3.0): Amazon's own fit summary ("Runs small 62%", "Fit to Size Sentiment", the "Customers say" fit sentence) against the listing's size advice.
// This is customer feedback, not a statement by the listing, so it can only ever be a note or consistent, never an apparent inconsistency.

const CUSTOMER_FIT_RULE = { id: 'fit-feedback', title: 'Customer fit feedback', text: 'Reads what customers say about the fit from Amazon\'s own summary on the page: the fit histogram ("Runs small 62%"), the "Fit to Size Sentiment" row, or the fit sentence of "Customers say". Individual reviews are never read. "Runs small" or "Runs large" while the listing gives no sizing advice, or advice that differs, is a note. The same direction as the listing\'s own advice (for example "size up") is consistent. "True to size" is consistent, unless the listing advises sizing up or down: that contradiction is a Medium-risk note. Mixed feedback and a fit sentence with no size direction are not compared. This is customer feedback, not a listing statement.' };
const CF_WORD = { small: 'runs small', large: 'runs large', true: 'fits true to size' };
const CF_ADVICE = { small: 'runs-small', large: 'runs-large' };
const CF_SOURCE = { histogram: "Amazon's fit histogram", row: "Amazon's Fit to Size Sentiment", summary: "Amazon's \"Customers say\" summary" };
const CF_ADVICE_DIR = { 'runs-small': 'sizing up', 'runs-large': 'sizing down' };
const CF_UP = { small: 'sizing up', large: 'sizing down' };
const cfSay = (r) => `${r.source.label} ${r.source.label === 'Bullets' ? 'say' : 'says'} '${r.raw}'`;
const CHECK_FIT_FEEDBACK = {
  id: 'fit-feedback', attr: 'fit-feedback', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const fb = facts.fitFeedback;
    if (!fb) return uncheckedFinding('fit-feedback', 'no-feedback', CUSTOMER_FIT_RULE);
    if (fb.direction === 'mixed') return uncheckedFinding('fit-feedback', 'mixed-feedback', CUSTOMER_FIT_RULE);
    if (!CF_WORD[fb.direction]) return uncheckedFinding('fit-feedback', 'unclear-feedback', CUSTOMER_FIT_RULE);
    const pct = fb.percent != null ? ` (${fb.percent}%)` : '';
    const said = `customers say it ${CF_WORD[fb.direction]}${pct}`;
    const evCust = { sourceLabel: 'Customer feedback', level: 'product', kind: 'customers', text: String(fb.text || said).slice(0, 80), value: fb.direction + (fb.percent != null ? ' ' + fb.percent + '%' : '') };
    const advice = sizeAdviceReadings(ctx);
    const off = advice.filter((r) => r.value !== 'true');
    const evListing = (r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.q.sentence || r.raw).slice(0, 80), value: r.value });
    const tail = ' This is customer feedback, not a listing statement.';
    // Display wording (src/message.mjs): "Customers say it runs small (62%) — but the listing gives no sizing advice."
    const Said = `Customers say it ${CF_WORD[fb.direction]}${pct}`;
    const butSays = (r) => ({ text: `${Said} \u2014 but the listing says '${String(r.raw).slice(0, 60)}' (${r.source.label})` });
    if (fb.direction === 'true') {
      // Owner ruling: true to size against a listing that advises sizing up or down is a genuine contradiction, a Medium-risk note (not High).
      const r = off.find((x) => CF_ADVICE_DIR[x.value]);
      if (!r) return directFinding('fit-feedback', 'consistent', `Consistent: ${said}, and the listing gives no different sizing advice.`, [evCust], CUSTOMER_FIT_RULE, { say: { ok: `customers say it fits true to size${pct}, and the listing gives no different sizing advice` } });
      const adv = `Listing advises ${CF_ADVICE_DIR[r.value]} (${r.source.label})`;
      return directFinding('fit-feedback', 'note', `Note: ${adv}, but ${said}.${tail}`, [evCust, evListing(r)], CUSTOMER_FIT_RULE, { risk: 'medium', cautions: r.source.weak ? ['variant-description'] : [], say: { text: `Listing advises ${CF_ADVICE_DIR[r.value]} (${r.source.label}) \u2014 but customers say it fits true to size${pct}` } });
    }
    const same = off.find((r) => r.value === CF_ADVICE[fb.direction]);
    if (same) return directFinding('fit-feedback', 'consistent', `Consistent: the listing advises ${CF_UP[fb.direction]} (${cfSay(same)}), matching customer feedback that it ${CF_WORD[fb.direction]}${pct}.`, [evCust, evListing(same)], CUSTOMER_FIT_RULE, { say: { ok: `listing advises ${CF_UP[fb.direction]} ('${String(same.raw).slice(0, 60)}', ${same.source.label}), matching customer feedback that it ${CF_WORD[fb.direction]}${pct}` } });
    if (off.length) {
      const r = off[0];
      return directFinding('fit-feedback', 'note', `Note: ${said}, but ${cfSay(r)}.${tail}`, [evCust, evListing(r)], CUSTOMER_FIT_RULE, { cautions: r.source.weak ? ['variant-description'] : [], say: butSays(r) });
    }
    const t = advice.find((r) => r.value === 'true');
    const against = t ? `, but ${cfSay(t)}` : '; the listing gives no sizing advice';
    return directFinding('fit-feedback', 'note', `Note: ${said}${against}.${tail}`, t ? [evCust, evListing(t)] : [evCust], CUSTOMER_FIT_RULE, { say: t ? butSays(t) : { text: `${Said} \u2014 but the listing gives no sizing advice` } });
  }
};

// ---- checks/gender-age ----
// Gender and age group: Department and gender rows, breadcrumb, title and bullets.

const GENDER_RULE = { id: 'gender-age', title: 'Gender and age group', text: 'Reads the group (men, women, unisex, boys, girls, kids, baby) from the Department and gender rows, the breadcrumb, the title and the bullets. Men against women, or an adult group against a child group, is an apparent inconsistency. Unisex against a single group is a note, and so is baby against kids. "Gift for her" style wording is ignored. In bullets and descriptions only "for <group>" and "<group>\'s <noun>" count.' };

const WORD_CLASS = {
  men: 'men', mens: 'men', man: 'men', male: 'men', gent: 'men', gents: 'men', gentleman: 'men', gentlemen: 'men',
  women: 'women', womens: 'women', woman: 'women', ladies: 'women', lady: 'women', female: 'women',
  unisex: 'unisex', boy: 'boys', boys: 'boys', girl: 'girls', girls: 'girls',
  kid: 'kids', kids: 'kids', children: 'kids', child: 'kids', toddler: 'kids', toddlers: 'kids',
  baby: 'baby', babies: 'baby', infant: 'baby', infants: 'baby', newborn: 'baby'
};
const GW = String.raw`men|mens|man|male|gents?|gentlemen|women|womens|woman|ladies|lady|female|unisex|boys?|girls?|kids?|children|child|toddlers?|babies|baby|infants?|newborn`;
const ANY_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})(?:'s)?(?![a-z])`, 'gi');
const GENDER_PHRASE_RX = new RegExp(String.raw`(?<![a-z'])gender[ -]neutral(?![a-z])`, 'gi');
const FOR_RX = new RegExp(String.raw`(?<![a-z])for\s+(?:all\s+|the\s+)?((?:${GW})(?:'s)?(?:\s*(?:,|and|&)\s*(?:${GW})(?:'s)?)*)(?![a-z])`, 'i');
// The whole next word is part of the match, so the phrase shown reads "women's workwear", not "women's w".
const POSS_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})'s?\s+[a-z][a-z-]*(?![a-z])`, 'i');
const BOTH_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})(?:'s)?(?![a-z])`, 'gi');
const classOfWord = (w) => WORD_CLASS[String(w).toLowerCase().replace(/'s$/, '').replace(/'$/, '')] || null;
/** The group named by a text, or null. Both men and women, or both boys and girls, merge. */
function genderOf(text) {
  const set = new Set();
  const t = String(text || '');
  for (const m of t.matchAll(BOTH_RX)) { const c = classOfWord(m[0]); if (c) set.add(c); }
  if (GENDER_PHRASE_RX.test(t)) set.add('unisex');
  GENDER_PHRASE_RX.lastIndex = 0;
  if (!set.size) return null;
  if (set.has('men') && set.has('women')) { set.delete('men'); set.delete('women'); set.add('unisex'); }
  if (set.has('boys') && set.has('girls')) { set.delete('boys'); set.delete('girls'); set.add('kids'); }
  if (set.has('unisex') && set.has('kids')) set.delete('unisex');
  return [...set][0];
}
const GENDER_ROW_RX = /^(?:department|target gender|gender|target audience|age group|age range(?: \(description\))?)$/i;
const CRUMB_RX = new RegExp(String.raw`^(?:${GW})(?:'s?)?(?:\s|$|&)`, 'i');
function genderReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(GENDER_ROW_RX)) {
    const g = genderOf(row.value);
    if (g) out.push(rd('gender-age', g, row.value, row.source, { explicit: true }));
  }
  for (const seg of ctx.facts.breadcrumb || []) {
    if (!CRUMB_RX.test(seg.trim())) continue;
    const g = genderOf(seg);
    if (g) { out.push(rd('gender-age', g, seg, SRC.breadcrumb, { explicit: true })); break; }
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      if (f.source.id === 'title') {
        const g = genderOf(clause);
        const m = g && /[\s\S]*/.exec(clause);
        if (g && m) {
          const first = [...clause.matchAll(ANY_RX)][0];
          out.push(rd('gender-age', g, first ? first[0] : g, f.source, { explicit: true }));
        }
        continue;
      }
      for (const rx of [FOR_RX, POSS_RX]) {
        for (const h of hits(clause, rx)) {
          const g = genderOf(h.m[0]);
          if (g) { const r = rd('gender-age', g, h.raw, f.source, { explicit: true }); r.clause = clause; out.push(r); }
        }
      }
    }
  }
  return out;
}
function genderRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  const k = [x, y].sort().join('~');
  if (k === 'boys~kids' || k === 'girls~kids') return 'compatible';
  if (x === 'unisex' || y === 'unisex') return 'adjacent';
  if (k === 'baby~kids' || k === 'baby~boys' || k === 'baby~girls') return 'adjacent';
  return 'conflict';
}
const CHECK_GENDER = {
  id: 'gender-age', attr: 'gender-age', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    return toFinding('gender-age', decide(genderReadings(ctx), genderRelation), GENDER_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; unisex wording sits alongside a single group.` });
  }
};

// ---- checks/colour ----
// Colour: the stated colour name across swatch, row, title and bullets, plus the local main-photo colour. One finding for the attribute.

const COLOUR_RULE = { id: 'colour', title: 'Colour name and main photo', text: 'Maps colour names to families (navy, blue and cobalt are blue; maroon, wine and burgundy are red). Compares the selected swatch, the Colour row, the title and bullets that say "colour:". Different families are an apparent inconsistency between structured sources and the title; neighbouring families, multi-colour against one colour, and bullet-only mentions are notes. The main photo is analysed on the device: near-white background and skin tones are removed, the rest is clustered, and a note appears only when the stated family and its neighbours are all absent from the top clusters (each above 15%). The photo never produces an inconsistency on its own.' };

const COLOUR_ROW_RX = /^colou?r(?:\s*name)?$/i;
const COLOUR_CLAUSE_RX = /\b(?:colou?rs?|shades?|hue|dyed)\b/i;
// Brackets such as '(No Stretch)' qualify a colour name; they are ignored unless nothing else names a colour.
function familiesOf(text, structured) {
  let ms = colourMentions(String(text || '').replace(/\([^)]*\)/g, ' '), structured);
  if (!ms.length) ms = colourMentions(text, structured);
  return { set: [...new Set(ms.map((m) => m.family))], raw: ms.map((m) => m.raw).join('/') };
}
function nameReadings(ctx) {
  const out = [];
  const sw = ctx.selected('color_name');
  if (sw) { const f = familiesOf(sw, true); if (f.set.length) out.push(rd('colour', f.set, sw, variantSource('color_name'), { structured: true })); }
  for (const row of ctx.rowsLike(COLOUR_ROW_RX)) {
    const f = familiesOf(row.value, true);
    if (f.set.length) out.push(rd('colour', f.set, row.value, row.source, { structured: true }));
  }
  // The title colour is read only in the colour zone: after the department and style words, never in the brand or line name.
  const titleZoneSources = [];
  if (ctx.facts.titleText && ctx.zones) titleZoneSources.push([ctx.zones, SRC.title]);
  // The item title of the selected child ASIN (as in the cart) is read the same way; it is the source for the selected colour (0.3.2).
  if (ctx.cart) titleZoneSources.push([ctx.cart.zones, SRC.cart]);
  for (const [zones, source] of titleZoneSources) {
    for (const seg of colourSegments(zones.colour)) {
      const f = familiesOf(seg, false);
      if (f.set.length) {
        const r = rd('colour', f.set, f.raw, source, { structured: false });
        // 'Black/Navy' in the title is a collective mention: it supports either colour and is not a claim of one.
        if (f.set.length > 1 && !f.set.includes('multi')) r.collective = f.set;
        out.push(r); break;
      }
    }
  }
  const bullets = ctx.freeSource('bullets');
  if (bullets) {
    for (const clause of bullets.ok) {
      // The value runs to the end of the clause so that 'Colour: red, green or white' is read as one range mention.
      const strong = /colou?r\s*[:\-]\s*([^.;|]{1,60})/i.exec(clause);
      if (strong) {
        const f = familiesOf(strong[1], false);
        if (f.set.length) { out.push(rd('colour', f.set, strong[1].trim(), SRC.bullets, { structured: false })); continue; }
      }
      if (!COLOUR_CLAUSE_RX.test(clause)) continue;
      const m = colourMentions(clause, false)[0];
      if (m && !blockedBefore(clause.slice(0, m.index))) {
        const f = familiesOf(clause, false);
        out.push(rd('colour', f.set, f.raw, SRC.bullets, { weak: true }));
      }
    }
  }  return out;
}
function nameRelation(a, b) {
  const A = a.value; const B = b.value;
  if (A.some((x) => B.includes(x))) return 'same';
  const multi = (s) => s.length === 1 && s[0] === 'multi';
  if (multi(A) || multi(B)) return 'adjacent';
  for (const x of A) for (const y of B) if (NAME_ADJ.has(x + '~' + y)) return 'adjacent';
  return a.q.weak || b.q.weak ? 'adjacent' : 'conflict';
}
const pct = (x) => Math.round(x * 100);
/** Pure photo decision. stated is a list of families (empty when unknown). Returns { tier, reason, dominant, headline }. */
function decidePhoto(stated, photo) {
  if (!photo || photo.status !== 'ok') return { tier: 'unchecked', reason: photo && photo.status ? photo.status : 'no-image' };
  if (!stated.length || stated.length > 1 || stated[0] === 'multi') return { tier: 'unchecked', reason: 'multi-colour' };
  const s = stated[0];
  if (s === 'white') return { tier: 'unchecked', reason: 'white-on-white' };
  if (['beige', 'brown', 'orange', 'pink'].includes(s) && photo.skinShare >= 0.10) return { tier: 'unchecked', reason: 'skin-ambiguous' };
  const dominant = (photo.families || []).filter((f) => f.share >= 0.15).slice(0, 3);
  if (!dominant.length) return { tier: 'unchecked', reason: 'diffuse' };
  const agree = dominant.some((d) => d.family === s || PHOTO_ADJ[s].has(d.family));
  if (agree) return { tier: 'consistent', reason: null, dominant };
  const looks = dominant.map((d, i) => (i === 0 ? `${d.family} (${pct(d.share)}%)` : d.family)).join(' and ');
  return { tier: 'note', reason: null, dominant, headline: `Note: Main photo looks ${looks}; the listing says ${s}.` };
}
function statedFamily(readings) {
  const first = readings.find((r) => r.q.structured) || readings.find((r) => r.source.id === 'title');
  return first || null;
}
const PHOTO_REASON_TEXT = {
  off: 'photo colour check is off in options', 'no-image': 'no main photo found', pending: 'the main photo is still being analysed', 'multi-colour': 'the stated colour is multi-colour or unclear',
  'white-on-white': 'a white product cannot be told from a white background', 'skin-ambiguous': 'skin tones in the photo overlap the stated colour', diffuse: 'no single colour is dominant in the photo',
  'busy-background': 'the main photo has a busy background', 'tiny-foreground': 'the product is too small or too pale against the background', 'skin-dominated': 'the photo is mostly skin tones',
  'too-small': 'the main photo is too small', timeout: 'the photo check timed out', unavailable: 'the photo could not be analysed', 'url-not-allowed': 'the image address is not allowed', unsupported: 'this browser cannot decode the photo here'
};
const CHECK_COLOUR = {
  id: 'colour', attr: 'colour', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const readings = nameReadings(ctx);
    const name = toFinding('colour', decide(readings, nameRelation), COLOUR_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; these may describe the same or a neighbouring colour.` });
    const stated = statedFamily(readings);
    const p = decidePhoto(stated ? stated.value : [], facts.photo);
    let photoF = null;
    const evStated = stated ? { sourceLabel: stated.source.label, level: stated.source.level, kind: stated.source.kind, text: stated.raw, value: stated.value.join('/') } : null;
    if (p.tier === 'note') {
      photoF = directFinding('colour', 'note', p.headline, [{ sourceLabel: SRC.photo.label, level: 'variant', kind: 'photo', text: p.dominant.map((d) => `${d.family} ${pct(d.share)}%`).join(', '), value: p.dominant[0].family }, evStated].filter(Boolean), COLOUR_RULE, { check: 'photo-colour', cautions: ['photo-variant'], say: stated ? { a: { v: stated.raw, src: stated.source.label }, but: `the main photo looks mostly ${p.dominant[0].family} (${pct(p.dominant[0].share)}%)` } : null });
    } else if (p.tier === 'consistent') {
      photoF = directFinding('colour', 'consistent', `Consistent: Main photo and ${stated.source.label} agree on colour.`, [{ sourceLabel: SRC.photo.label, level: 'variant', kind: 'photo', text: p.dominant.map((d) => `${d.family} ${pct(d.share)}%`).join(', '), value: p.dominant[0].family }, evStated].filter(Boolean), COLOUR_RULE, { check: 'photo-colour' });
    }
    if (photoF) photoF = clampPhoto(photoF);
    let result = name;
    if (photoF) {
      if (name.tier === 'unchecked' && photoF.tier === 'consistent') result = { ...photoF };
      else if (photoF.tier === 'note' && TIER_RANK[name.tier] < TIER_RANK.note) result = { ...photoF, details: [name.headline].filter(Boolean) };
      else if (photoF.tier === 'note') result = { ...name, details: [...name.details, photoF.headline], cautions: [...new Set([...name.cautions, 'photo-variant'])] };
    } else if (p.reason && name.tier !== 'unchecked' && p.reason !== 'no-image') {
      result = { ...name, details: [...name.details, `Photo colour not compared: ${PHOTO_REASON_TEXT[p.reason] || p.reason}.`] };
    }
    result = { ...result, check: 'colour' };
    if (result.tier === 'unchecked') result.reason = result.reason || 'no-data';
    return result;
  }
};

// ---- checks/material ----
// Material and composition. Parts-aware: an upper is never compared with a sole, a frame never with a seat.

const MATERIAL_RULE = { id: 'material', title: 'Material and composition', text: 'Reads materials from the Material, Fabric, Outer/Upper/Sole/Lining and other material rows, the title, bullets and description, together with the part they describe (upper, sole, frame, seat, legs and so on). Only the same part is compared. Genuine leather against PU or faux leather, solid wood against engineered wood or MDF, stainless steel against aluminium, and 100% cotton against any blend are apparent inconsistencies. Composition shares for one part that do not add up to 100% (within 1) are a note; the same fibre with two different shares is an apparent inconsistency. "Leather" alone may be shorthand and is a note against synthetic leather.' };

const ROW_PARTS = [
  [/^(?:material|material type|material composition|fabric|fabric type|fabric composition)$/i, 'main'],
  [/^(?:outer material|upper material)$/i, 'upper'], [/^(?:inner material|lining material)$/i, 'lining'], [/^sole material$/i, 'sole'],
  [/^frame material$/i, 'frame'], [/^seat material$/i, 'seat'], [/^top material$/i, 'top'], [/^(?:base material|leg material)$/i, 'base'],
  [/^cover material$/i, 'cover'], [/^filling material$/i, 'filling']
];
const PART_WORD = { upper: 'upper', outer: 'upper', sole: 'sole', outsole: 'sole', lining: 'lining', insole: 'lining', inner: 'lining', frame: 'frame', seat: 'seat', seating: 'seat', tabletop: 'top', 'table top': 'top', top: 'top', base: 'base', leg: 'base', legs: 'base', cover: 'cover', upholstery: 'cover', filling: 'filling', fill: 'filling', padding: 'filling', body: 'body', handle: 'handle', lid: 'lid', strap: 'strap', blade: 'blade' };
const PART_AFTER_RX = /^[\s-]*(?:fabric\s+)?(upper|outer|outsole|sole|lining|insole|frame|seating|seat|table ?top|top|base|legs?|cover|upholstery|filling|padding|body|handle|lid|strap|blade)s?(?![a-z])/i;
const PART_BEFORE_RX = /(upper|outer|outsole|sole|lining|insole|frame|seating|seat|table ?top|top|base|legs?|cover|upholstery|filling|padding|body|handle|lid|strap|blade)s?\s*(?:is|are)?\s*(?:made\s*)?(?:of|from|in|with)\s+(?:\w+\s+){0,2}$/i;
const FINISH_AFTER_RX = /^\s+(?:finish|finished|look|looks|print|printed|texture|textured|effect|coating|coated|polish|polished|inspired|like|style)\b/i;
const LABEL_SPLIT_RX = /(outer|shell|body|lining|filling)\s*[:\-]\s*/gi;
const labelPart = (w) => ({ outer: 'upper', shell: 'upper', body: 'body', lining: 'lining', filling: 'filling' })[w.toLowerCase()];
const PCT_FIRST = /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s+)?([a-z]+(?:\s[a-z]+)?)/gi;
const NAME_FIRST = /([a-z]+(?:\s[a-z]+)?)\s*[:\-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi;
const normPart = (p, category) => (['apparel', 'footwear'].includes(category) && ['main', 'upper', 'shell', 'outer'].includes(p) ? 'main' : p);

/** Reads one text. Returns { readings, comps } where comps lists compositions per part (for the sum and duplicate rules). */
function readText(text, source, defaultPart, ctx, opts) {
  const readings = [];
  const comps = [];
  const category = ctx.facts.category;
  const segments = [];
  const t = String(text || '');
  let last = 0; let part = defaultPart; let m;
  LABEL_SPLIT_RX.lastIndex = 0;
  while ((m = LABEL_SPLIT_RX.exec(t))) {
    segments.push({ text: t.slice(last, m.index), part });
    part = labelPart(m[1]) || defaultPart;
    last = m.index + m[0].length;
  }
  segments.push({ text: t.slice(last), part });
  for (const seg of segments) {
    if (!seg.text.trim()) continue;
    const segPart = normPart(seg.part, category);
    let work = seg.text;
    const items = [];
    const mask = (a, b) => { work = work.slice(0, a) + ' '.repeat(b - a) + work.slice(b); };
    for (const x of seg.text.matchAll(PCT_FIRST)) {
      const mat = findMaterials(x[2])[0];
      const pct = parseFloat(x[1]);
      if (!mat || pct > 100) continue;
      items.push({ cls: mat.cls, family: mat.family, pct, raw: `${x[1]}% ${mat.raw}`, at: x.index });
      mask(x.index, x.index + x[0].length);
    }
    for (const x of work.matchAll(NAME_FIRST)) {
      const mat = findMaterials(x[1])[0];
      const pct = parseFloat(x[2]);
      if (!mat || pct > 100) continue;
      items.push({ cls: mat.cls, family: mat.family, pct, raw: `${mat.raw} ${x[2]}%`, at: x.index });
      mask(x.index, x.index + x[0].length);
    }
    if (items.length) {
      comps.push({ source, part: segPart, items });
      const fibres = new Set(items.map((i) => i.cls)); const fams = new Set(items.map((i) => i.family));
      for (const i of items) readings.push(rd('material', { kind: 'pct', cls: i.cls, family: i.family, pct: i.pct, q: i.pct === 100 }, i.raw, source, { fibres, fams, structured: opts.structured }, segPart));
    }
    for (const b of blendMentions(work)) {
      if (!opts.structured && blockedBefore(work.slice(0, b.index))) continue;
      readings.push(rd('material', { kind: 'blend', cls: 'blend', family: 'fibre', q: false }, b.raw, source, { fibres: new Set(['blend']), fams: new Set(['fibre']), structured: opts.structured }, segPart));
    }
    const mats = findMaterials(work).filter((x) => !FINISH_AFTER_RX.test(work.slice(x.end, x.end + 12)));
    const fibresHere = new Set(mats.map((x) => x.cls)); const famsHere = new Set(mats.map((x) => x.family));
    for (const x of mats) {
      const before = work.slice(0, x.index);
      if (PREFIX_NEGATION_RE.test(before)) continue;
      if (x.cls === 'modal' && !opts.structured) continue; // "modal" in running text is usually not the fibre
      if (!opts.structured && blockedBefore(before.slice(-60))) continue;
      let p = segPart;
      const after = PART_AFTER_RX.exec(work.slice(x.end, x.end + 25));
      const bef = PART_BEFORE_RX.exec(work.slice(Math.max(0, x.index - 45), x.index));
      if (after) p = normPart(PART_WORD[after[1].toLowerCase().replace(/\s+/g, ' ')] || segPart, category);
      else if (bef) p = normPart(PART_WORD[bef[1].toLowerCase().replace(/\s+/g, ' ')] || segPart, category);
      readings.push(rd('material', { kind: 'bare', cls: x.cls, family: x.family, q: x.q }, x.raw, source, { fibres: fibresHere, fams: famsHere, structured: opts.structured }, p));
    }
  }
  return { readings, comps };
}
function gatherAll(ctx) {
  const readings = []; const comps = [];
  const push = (r) => { readings.push(...r.readings); comps.push(...r.comps); };
  for (const row of ctx.rows) {
    const hit = ROW_PARTS.find(([rx]) => rx.test(row.key));
    if (hit) push(readText(row.value, row.source, hit[1], ctx, { structured: true }));
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) push(readText(clause, f.source, 'main', ctx, { structured: false }));
  }
  return { readings, comps };
}
// Per source and part, the classes that source names together; used so "cotton and polyester" does not conflict with "polyester".
function mergeSets(readings) {
  const fibres = new Map(); const fams = new Map();
  for (const r of readings) {
    const k = r.source.id + '|' + r.part;
    if (!fibres.has(k)) { fibres.set(k, new Set()); fams.set(k, new Set()); }
    fibres.get(k).add(r.value.cls); fams.get(k).add(r.value.family);
  }
  for (const r of readings) { const k = r.source.id + '|' + r.part; r.q.fibres = fibres.get(k); r.q.fams = fams.get(k); }
}
const LEATHER_OK = new Set(['leather_bare~leather_genuine']);
function materialRelation(a, b) {
  const x = a.value; const y = b.value;
  const strongSrc = (r) => r.source.kind === 'details' || r.source.kind === 'selector' || r.source.kind === 'title';
  if (x.kind === 'blend' || y.kind === 'blend') {
    if (x.kind === 'blend' && y.kind === 'blend') return 'same';
    const other = x.kind === 'blend' ? y : x;
    return other.kind === 'pct' && other.pct >= 99 && other.q ? 'conflict' : 'compatible';
  }
  if (x.family === 'fibre' && y.family === 'fibre') {
    if (x.cls === y.cls) return x.kind === 'pct' && y.kind === 'pct' && Math.abs(x.pct - y.pct) > 1 ? 'conflict' : 'same';
    return a.q.fibres.has(y.cls) || b.q.fibres.has(x.cls) ? 'compatible' : 'conflict';
  }
  if (x.family !== y.family) {
    if (a.q.fams.has(y.family) || b.q.fams.has(x.family)) return 'compatible';
    const synthLeather = (m) => m.cls === 'leather_synthetic';
    if ((synthLeather(x) && ['pu', 'pvc'].includes(y.cls)) || (synthLeather(y) && ['pu', 'pvc'].includes(x.cls))) return 'compatible';
    if ((x.q || y.q) && strongSrc(a) && strongSrc(b)) return 'conflict';
    return 'adjacent';
  }
  if (x.cls === y.cls) return 'same';
  const key = [x.cls, y.cls].sort().join('~');
  switch (x.family) {
    case 'leather':
      if (LEATHER_OK.has(key)) return 'compatible';
      return key === 'leather_genuine~leather_synthetic' ? 'conflict' : 'adjacent';
    case 'wood':
      if (x.cls === 'wood_bare' || y.cls === 'wood_bare') return 'compatible';
      return 'conflict';
    case 'metal':
      if (x.cls === 'metal_bare' || y.cls === 'metal_bare') return 'compatible';
      if (x.cls === 'steel_bare' || y.cls === 'steel_bare') {
        const o = x.cls === 'steel_bare' ? y.cls : x.cls;
        return o === 'steel_stainless' || o === 'steel_mild' ? 'compatible' : METALS_STRICT.has(o) ? 'conflict' : 'adjacent';
      }
      return 'conflict';
    case 'polymer':
      if (x.cls === 'plastic_bare' || y.cls === 'plastic_bare') return 'compatible';
      if (a.part === 'sole' && POLYMER_SOLE.has(x.cls) && POLYMER_SOLE.has(y.cls)) return 'compatible';
      return 'adjacent';
    default:
      return 'conflict';
  }
}
const CHECK_MATERIAL = {
  id: 'material', attr: 'material', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const { readings, comps } = gatherAll(ctx);
    mergeSets(readings);
    const out = decide(readings, materialRelation);
    const f = toFinding('material', out, MATERIAL_RULE);
    const extra = [];
    for (const c of comps) {
      const sum = c.items.reduce((s, i) => s + i.pct, 0);
      const seen = new Map();
      let dup = null;
      for (const i of c.items) {
        if (seen.has(i.cls) && Math.abs(seen.get(i.cls).pct - i.pct) > 1) dup = [seen.get(i.cls), i];
        else seen.set(i.cls, i);
      }
      const ev = c.items.slice(0, 4).map((i) => ({ sourceLabel: c.source.label, level: c.source.level, kind: c.source.kind, text: i.raw, value: String(i.pct) }));
      if (dup) {
        extra.push(directFinding('material', 'inconsistent', `Apparent inconsistency: ${c.source.label} lists ${dup[0].cls} twice with different shares ('${dup[0].raw}', '${dup[1].raw}').`, ev, MATERIAL_RULE, { say: { a: { v: dup[0].raw, src: c.source.label }, b: { v: dup[1].raw, src: c.source.label } } }));
      } else if ((c.items.length >= 2 || c.items[0].pct < 100) && Math.abs(sum - 100) > 1) {
        extra.push(directFinding('material', 'note', `Note: the shares in ${c.source.label} add up to ${Math.round(sum * 10) / 10}%, not 100%.`, ev, MATERIAL_RULE, { say: { a: { v: c.items.map((i) => i.raw).join(', '), src: c.source.label }, but: `the shares add up to ${Math.round(sum * 10) / 10}%, not 100%` } }));
      }
    }
    let best = f;
    for (const e of extra) if (TIER_RANK[e.tier] > TIER_RANK[best.tier]) best = e;
    if (best !== f) {
      best = { ...best, details: [f.tier !== 'unchecked' ? f.headline : '', ...f.details].filter(Boolean).slice(0, 4), evidence: best.evidence.length ? best.evidence : f.evidence, cautions: f.cautions };
    } else if (extra.length) {
      best = { ...f, details: [...f.details, ...extra.map((e) => e.headline)].slice(0, 4) };
    }
    return best;
  }
};

// ---- checks/pack ----
// Pack size and quantity: title, bullets, quantity rows and the selected variant.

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
const CHECK_PACK = {
  id: 'pack', attr: 'pack', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const out = decide(packReadings(ctx), packRelation);
    const f = toFinding('pack', out, PACK_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; ${a.value.kind === 'unitcount' || b.value.kind === 'unitcount' ? 'Unit Count often counts the pieces in a set rather than the number of products sold.' : 'a count of pieces and a count of packs may both be right.'}` });
    if (f.tier === 'note' && out.head && (out.head.a.value.kind === 'unitcount' || out.head.b.value.kind === 'unitcount')) f.cautions = [...f.cautions, 'unit-count'];
    return f;
  }
};

// ---- checks/dimensions ----
// Dimensions and seating capacity (furniture, home, kitchen).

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
const CHECK_DIMENSIONS = {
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

// ---- checks/product-class ----
// Product class: breadcrumb leaf against Generic name, Item type name, Product type and the title head noun.

const CLASS_RULE = { id: 'product-class', title: 'Product class', text: 'Reads the class of the item from the breadcrumb leaf, the Generic name, Item type name and Product type rows, and the head noun of the title (the text before "for", "with", a dash or a comma; the rightmost product noun). Accessories are read by their own head: "chair cover", "table lamp" and "shoe rack" are not a chair, a table or a shoe. Classes in different groups (chairs against tables, sofas against beds) are an apparent inconsistency. Classes in the same group (shoes and sandals) are siblings and give a note. "Sofa cum bed" counts as both.' };

const CLASS_ROW_RX = /^(?:item type name|generic name|product type|item name)$/i;
function classReadings(ctx) {
  const out = [];
  const crumbs = ctx.facts.breadcrumb || [];
  for (let i = crumbs.length - 1; i >= Math.max(0, crumbs.length - 2); i--) {
    const c = classify(crumbs[i]);
    if (c.classes.length || c.accessory) { out.push(rd('product-class', c, crumbs[i], SRC.breadcrumb)); break; }
  }
  for (const row of ctx.rowsLike(CLASS_ROW_RX)) {
    const c = classify(row.value);
    if (c.classes.length || c.accessory) out.push(rd('product-class', c, row.value, row.source));
  }
  if (ctx.facts.titleText) {
    const c = titleClasses(ctx.facts.titleText);
    if (c.classes.length || c.accessory) {
      const head = ctx.facts.titleText.split(/\s(?:for|with|in|by)\s|\s[-\u2013\u2014]\s|,|\||\(|\s\+\s/i)[0];
      out.push(rd('product-class', c, head, SRC.title));
    }
  }
  return out;
}
const CHECK_PRODUCT_CLASS = {
  id: 'product-class', attr: 'product-class', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    return toFinding('product-class', decide(classReadings(ctx), (a, b) => classRelation(a.value, b.value)), CLASS_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; these are neighbouring classes.` });
  }
};

// ---- checks/apparel-attrs ----
// Sleeve, closure and pattern: the details rows against title, bullets and description.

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
const CHECK_SLEEVE = {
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
const CHECK_CLOSURE = {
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
const CHECK_PATTERN = {
  id: 'pattern', attr: 'pattern', categories: ['apparel', 'footwear', 'home'],
  run(facts, ctx) {
    const readings = [...rowReadings(ctx, 'pattern', /^pattern(?:\s*type)?$/i, PATTERN_ROW), ...freeClasses(ctx, 'pattern', PATTERN, patternGuard)];
    return toFinding('pattern', decide(readings, patternRelation), PATTERN_RULE);
  }
};

// ---- checks/others ----
// Assembly, care instructions, accessory compatibility, electrical specs and warranty.

// ---------- assembly ----------
const ASSEMBLY_RULE = { id: 'assembly', title: 'Assembly', text: 'Reads whether assembly is needed from the Assembly required row, title, bullets and description. "No assembly required", "pre-assembled" and "ready to use" against "assembly required", "self assembly" or "easy to assemble" is an apparent inconsistency. Installation by a technician fits with assembly required and is a note against ready to use.' };
const READY_RX = /(?<![a-z])(?:no assembly(?: is)? required|without assembly|ready to use|pre-?assembled|fully assembled|comes assembled|assembled product|assembly:?\s*not required)(?![a-z])/i;
const REQUIRED_RX = /(?<![a-z])(?:assembly required|requires? assembly|self[- ]assembly|diy assembly|easy to assemble|easy assembly|some assembly|assemble yourself|knock[ -]?down|flat[ -]?pack)(?![a-z])/i;
const NOT_PREASSEMBLED_RX = /(?<![a-z])not\s+(?:pre-?assembled|fully assembled)(?![a-z])/i;
const SERVICE_RX = /(?<![a-z])(?:free installation|installation by (?:the )?(?:technician|company|seller)|carpenter will assemble|free assembly)(?![a-z])/i;
function assemblyReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(/^(?:is\s+)?assembly\s+required\??$/i)) {
    const v = row.value.trim().toLowerCase();
    if (/^(?:yes|true|required)/.test(v)) out.push(rd('assembly', 'required', row.value, row.source));
    else if (/^(?:no|false|not required)/.test(v)) out.push(rd('assembly', 'ready', row.value, row.source));
  }
  const only = ['title', 'bullets', 'description', 'aplus'];
  out.push(...freeReadings(ctx, NOT_PREASSEMBLED_RX, (h, s) => rd('assembly', 'required', h.raw, s), { only, ownNegator: true }));
  out.push(...freeReadings(ctx, READY_RX, (h, s) => (NOT_PREASSEMBLED_RX.test(h.before.slice(-4) + h.raw) ? null : rd('assembly', 'ready', h.raw, s)), { only, ownNegator: true }));
  out.push(...freeReadings(ctx, REQUIRED_RX, (h, s) => rd('assembly', 'required', h.raw, s), { only }));
  out.push(...freeReadings(ctx, SERVICE_RX, (h, s) => rd('assembly', 'service', h.raw, s), { only, ownNegator: true }));
  return out;
}
function assemblyRelation(a, b) {
  const k = [a.value, b.value].sort().join('~');
  if (a.value === b.value) return 'same';
  if (k === 'ready~required') return 'conflict';
  if (k === 'required~service') return 'compatible';
  return 'adjacent';
}
const CHECK_ASSEMBLY = {
  id: 'assembly', attr: 'assembly', categories: ['furniture', 'home'],
  run(facts, ctx) { return toFinding('assembly', decide(assemblyReadings(ctx), assemblyRelation), ASSEMBLY_RULE); }
};

// ---------- care ----------
const CARE_RULE = { id: 'care', title: 'Care instructions', text: 'Reads what each source allows and forbids (machine wash, hand wash, dry clean, wipe clean). "Hand wash only" or "do not machine wash" against another source that allows machine wash is an apparent inconsistency. Two different allowed methods without "only" are a note.' };
const CARE_PATTERNS = [
  [/(?<![a-z])(?:hand[ -]?wash(?:ing)? only|wash by hand only|only hand[ -]?wash)(?![a-z])/i, { allow: ['hand_wash'], forbid: ['machine_wash', 'dry_clean'], only: true }],
  [/(?<![a-z])dry[ -]?clean(?:ing)? only(?![a-z])/i, { allow: ['dry_clean'], forbid: ['machine_wash', 'hand_wash'], only: true }],
  [/(?<![a-z])(?:do not|don't|never)\s+machine[ -]?wash|not machine[ -]?washable(?![a-z])/i, { forbid: ['machine_wash'] }],
  [/(?<![a-z])(?:do not|don't|never)\s+dry[ -]?clean|not dry[ -]?cleanable(?![a-z])/i, { forbid: ['dry_clean'] }]
];
const CARE_ALLOW = [
  [/(?<![a-z])(?:machine[ -]?wash(?:able)?|washing machine safe)(?![a-z])/i, 'machine_wash'],
  [/(?<![a-z])hand[ -]?wash(?:able|ing)?(?![a-z])/i, 'hand_wash'],
  [/(?<![a-z])dry[ -]?clean(?:ing)?(?![a-z])/i, 'dry_clean'],
  [/(?<![a-z])(?:wipe clean|wipe with a (?:damp|soft) cloth)(?![a-z])/i, 'wipe']
];
function careOf(text, filter) {
  const allow = new Set(); const forbid = new Set(); let only = false; const raws = [];
  let work = String(text);
  for (const [rx, v] of CARE_PATTERNS) {
    const g = new RegExp(rx.source, 'gi');
    for (const m of work.matchAll(g)) {
      (v.allow || []).forEach((x) => allow.add(x)); v.forbid.forEach((x) => forbid.add(x)); only = only || Boolean(v.only); raws.push(m[0]);
      work = work.slice(0, m.index) + ' '.repeat(m[0].length) + work.slice(m.index + m[0].length);
    }
  }
  for (const [rx, v] of CARE_ALLOW) {
    for (const h of hits(work, rx, filter ? {} : { ownNegator: true })) { allow.add(v); raws.push(h.raw); }
  }
  return raws.length ? { allow, forbid, only, raw: raws[0] } : null;
}
function careReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(/^(?:care instructions?|washing instructions?|care)$/i)) {
    const c = careOf(row.value, false);
    if (c) out.push(rd('care', c, c.raw, row.source));
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      const c = careOf(clause, true);
      if (c) out.push(rd('care', c, c.raw, f.source));
    }
  }
  return out;
}
function careRelation(a, b) {
  const x = a.value; const y = b.value;
  const clash = [...x.allow].some((v) => y.forbid.has(v)) || [...y.allow].some((v) => x.forbid.has(v));
  if (clash) return 'conflict';
  if (!x.only && !y.only && x.allow.size && y.allow.size && ![...x.allow].some((v) => y.allow.has(v))) return 'adjacent';
  return [...x.allow].some((v) => y.allow.has(v)) ? 'same' : 'compatible';
}
const CHECK_CARE = {
  id: 'care', attr: 'care', categories: ['apparel', 'footwear', 'home'],
  run(facts, ctx) { return toFinding('care', decide(careReadings(ctx), careRelation), CARE_RULE); }
};

// ---------- compatibility ----------
const COMPAT_RULE = { id: 'compat', title: 'Accessory compatibility', text: 'Reads device models named in the title and bullets after "for", "compatible with", "fits" or "designed for", and compares them with the Compatible devices row. A model the row does not list while it lists other models of the same brand is an apparent inconsistency; if the row names no model of that brand it is a note. "Universal" and "all smartphones" cover every model. Connector types (Lightning, USB-C, micro-USB, MagSafe) that differ between title and row are an apparent inconsistency.' };
const BRANDS = 'iphone|ipad|macbook|airpods|galaxy|oneplus|redmi|realme|oppo|vivo|poco|pixel|moto|nothing|samsung|xiaomi|mi';
const MODEL_RX = new RegExp(String.raw`(?<![a-z])(${BRANDS})\s*((?:[a-z]{1,2}\s?)?\d{1,3}[a-z]?(?:\s*[/,]\s*\d{1,3}[a-z]?)*)\s*(pro max|pro|plus|ultra|lite|fe|mini|max)?(?![a-z])`, 'gi');
const UNIVERSAL_RX = /\b(?:universal|all smartphones|most phones|all devices|android)\b/i;
const CONNECTORS = [['lightning', /\blightning\b/i], ['usb_c', /\b(?:type[ -]?c|usb[ -]?c)\b/i], ['micro_usb', /\bmicro[ -]?usb\b/i], ['magsafe', /\bmagsafe\b/i]];
function modelsIn(text) {
  const keys = [];
  for (const m of String(text).matchAll(MODEL_RX)) {
    const brand = m[1].toLowerCase();
    const nums = m[2].split(/[/,]/).map((s) => s.replace(/\s+/g, '').toLowerCase());
    const base = nums[0].replace(/\d.*$/, '');
    const suffix = (m[3] || '').replace(/\s+/g, '').toLowerCase();
    nums.forEach((n, i) => keys.push({ brand, key: brand + (i === 0 ? n : base + n) + (i === nums.length - 1 ? suffix : ''), raw: m[0].trim() }));
  }
  return keys;
}
const connectorsIn = (text) => new Set(CONNECTORS.filter(([, rx]) => rx.test(text)).map(([c]) => c));
const CHECK_COMPAT = {
  id: 'compat', attr: 'compat', categories: ['electronics'],
  run(facts, ctx) {
    const rows = ctx.rowsLike(/^(?:compatible devices|compatible with|compatible phone models|compatibility|model compatibility|designed for)$/i);
    if (!rows.length) return uncheckedFinding('compat', 'no-data', COMPAT_RULE);
    const rowText = rows.map((r) => r.value).join(' ; ');
    const rowModels = modelsIn(rowText);
    const rowKeys = new Set(rowModels.map((m) => m.key));
    const rowFlat = rowText.toLowerCase().replace(/[^a-z0-9]/g, '');
    const universal = UNIVERSAL_RX.test(rowText);
    const found = [];
    for (const f of ctx.free) {
      if (f.source.id !== 'title' && f.source.id !== 'bullets') continue;
      for (const clause of f.ok) {
        const trig = /(?<![a-z])(?:compatible with|compatible for|designed for|fits|for)\s+/i.exec(clause);
        const seg = trig ? clause.slice(trig.index).split(/\s-\s|\||\(|\.|\swith\s/i)[0] : '';
        for (const m of modelsIn(seg)) found.push({ ...m, source: f.source, clause });
      }
    }
    const row0 = rows[0];
    const evRow = { sourceLabel: row0.source.label, level: 'variant', kind: 'details', text: rowText.slice(0, 80), value: '' };
    const out = [];
    let covered = 0;
    for (const m of found) {
      const ev = { sourceLabel: m.source.label, level: 'product', kind: m.source.kind, text: m.raw, value: m.key };
      if (universal || rowKeys.has(m.key) || rowFlat.includes(m.key)) { covered++; continue; }
      const sameBrand = rowModels.filter((r) => r.brand === m.brand);
      if (sameBrand.length) out.push(directFinding('compat', 'inconsistent', `Apparent inconsistency: ${m.source.label} says '${m.raw}', ${row0.source.label} lists ${[...new Set(sameBrand.map((r) => r.raw))].slice(0, 4).join(', ')}.`, [ev, evRow], COMPAT_RULE, { say: { a: { v: m.raw, src: m.source.label }, b: { v: [...new Set(sameBrand.map((r) => r.raw))].slice(0, 4).join(', '), src: row0.source.label } } }));
      else out.push(directFinding('compat', 'note', `Note: ${m.source.label} says '${m.raw}', and ${row0.source.label} names no model of that brand.`, [ev, evRow], COMPAT_RULE, { say: { a: { v: m.raw, src: m.source.label }, but: `${row0.source.label} names no model of that brand` } }));
    }
    const titleText = ctx.facts.titleText || '';
    const tc = connectorsIn(titleText); const rcs = connectorsIn(rowText);
    if (tc.size && rcs.size && ![...tc].some((c) => rcs.has(c))) out.push(directFinding('compat', 'inconsistent', `Apparent inconsistency: Title names ${[...tc].join(', ')} connector, ${row0.source.label} names ${[...rcs].join(', ')}.`, [{ sourceLabel: 'Title', level: 'product', kind: 'title', text: titleText.slice(0, 80), value: [...tc].join(',') }, evRow], COMPAT_RULE, { say: { a: { v: [...tc].join(', '), src: 'Title' }, b: { v: [...rcs].join(', '), src: row0.source.label } } }));
    if (out.length) return out.sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier]).reduce((best, e, i) => (i === 0 ? e : { ...best, details: [...best.details, e.headline].slice(0, 4) }), null);
    if (covered) return directFinding('compat', 'consistent', `Consistent: Title and ${row0.source.label} agree on compatibility.`, [evRow], COMPAT_RULE, { say: { ok: `consistent across Title and ${row0.source.label}` } });
    return uncheckedFinding('compat', found.length || tc.size ? 'one-source' : 'no-data', COMPAT_RULE);
  }
};

// ---------- electrical ----------
const ELEC_RULE = { id: 'electrical', title: 'Electrical specs', text: 'Reads voltage (single values and ranges), wattage and plug type (2-pin, 3-pin) from the Voltage, Wattage, Power and Plug rows, title, bullets and description. Voltage ranges that do not overlap (within 5%), wattages that differ by more than 5% and different plug classes are apparent inconsistencies. Input and output figures are never compared with each other; an unlabelled figure against a labelled one that differs is a note.' };
const VOLT_RANGE = /(\d+(?:\.\d+)?)\s*(?:-|to|\u2013)\s*(\d+(?:\.\d+)?)\s*v(?:olts?)?(?![a-z])/gi;
const VOLT_ONE = /(?<![\d.\-])(\d+(?:\.\d+)?)\s*v(?:olts?)?(?![a-z])/gi;
const WATT = /(?<![\d.])(\d+(?:\.\d+)?)\s*(kw|w|watts?)(?![a-z])/gi;
const kindOf = (s) => (/input|rated|consumption/i.test(s) ? 'input' : /output|charg/i.test(s) ? 'output' : 'unspecified');
function elecIn(text, label, source, out) {
  const t = String(text);
  const kind = kindOf(label + ' ' + t);
  const used = [];
  for (const m of t.matchAll(VOLT_RANGE)) { out.push(rd('electrical', { what: 'volt', lo: parseFloat(m[1]), hi: parseFloat(m[2]), kind: kindOf(label) === 'unspecified' ? 'unspecified' : kind }, m[0], source, {}, 'voltage')); used.push([m.index, m.index + m[0].length]); }
  for (const m of t.matchAll(VOLT_ONE)) {
    if (used.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const v = parseFloat(m[1]);
    if (v >= 3) out.push(rd('electrical', { what: 'volt', lo: v, hi: v, kind: kindOf(label) === 'unspecified' ? 'unspecified' : kind }, m[0], source, {}, 'voltage'));
  }
  for (const m of t.matchAll(WATT)) {
    const w = parseFloat(m[1]) * (m[2].toLowerCase() === 'kw' ? 1000 : 1);
    out.push(rd('electrical', { what: 'watt', w, kind }, m[0], source, {}, 'wattage'));
  }
  if (/(?<![a-z])(?:2[ -]?pin|two[ -]?pin)(?![a-z])/i.test(t)) out.push(rd('electrical', { what: 'plug', pin: 'pin2' }, '2 pin', source, {}, 'plug'));
  if (/(?<![a-z])(?:3[ -]?pin|three[ -]?pin)(?![a-z])/i.test(t)) out.push(rd('electrical', { what: 'plug', pin: 'pin3' }, '3 pin', source, {}, 'plug'));
}
function electricalRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x.what !== y.what) return null;
  if (x.what === 'plug') return x.pin === y.pin ? 'same' : 'conflict';
  if (x.kind !== y.kind && x.kind !== 'unspecified' && y.kind !== 'unspecified') return null;
  const mixed = x.kind !== y.kind;
  if (x.what === 'volt') {
    const lo = Math.max(x.lo, y.lo); const hi = Math.min(x.hi, y.hi);
    const near = lo <= hi || Math.abs(lo - hi) <= 0.05 * Math.max(x.hi, y.hi);
    return near ? 'same' : mixed ? 'adjacent' : 'conflict';
  }
  const same = Math.abs(x.w - y.w) <= 0.05 * Math.max(x.w, y.w);
  return same ? 'same' : mixed ? 'adjacent' : 'conflict';
}
const CHECK_ELECTRICAL = {
  id: 'electrical', attr: 'electrical', categories: ['electronics', 'kitchen', 'home'],
  run(facts, ctx) {
    const readings = [];
    for (const row of ctx.rows) if (/^(?:voltage|input voltage|operating voltage|rated voltage|wattage|power|power consumption|rated power|output wattage|plug type|plug|wattage \(w\))$/i.test(row.key)) elecIn(row.value, row.key, row.source, readings);
    for (const f of ctx.free) for (const clause of f.ok) if (f.source.id !== 'aplus') elecIn(clause, '', f.source, readings);
    return toFinding('electrical', decide(readings, electricalRelation), ELEC_RULE);
  }
};

// ---------- warranty ----------
const WARRANTY_RULE = { id: 'warranty', title: 'Warranty', text: 'Reads the warranty length from the Warranty rows, title, bullets and description ("1 year warranty", "warranty period: 12 months", "lifetime warranty", "no warranty"), converted to months, per part (main product, battery, accessories). Different lengths for the same part are an apparent inconsistency. Extended, optional or registration-based warranties are ignored.' };
const W_A = /(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?[ -]*(?:limited |manufacturer |onsite |brand |seller |replacement |comprehensive )*warranty/gi;
const W_B = /warranty\s*(?:period|of|:)?\s*[:\-]?\s*(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?/gi;
const W_ROW = /^(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?\b/i;
const W_DROP = /\b(?:extended warranty|optional|additional|if you register|after registration|available)\b/i;
const W_PART = /\bon\s+(?:the\s+)?(battery|accessories|adapter|charger|motor|compressor|panel|cable|pump)\b|(battery|accessories|adapter|charger|motor|compressor|panel|cable|pump)\s+warranty/i;
function warrantyIn(text, source, out, row) {
  const t = String(text);
  if (W_DROP.test(t)) return;
  const pm = W_PART.exec(t);
  const part = pm ? (pm[1] || pm[2]).toLowerCase() : 'main';
  const add = (months, raw) => { if (months != null) out.push(rd('warranty', months, raw, source, {}, part)); };
  const seen = new Set();
  for (const rx of [W_A, W_B]) {
    for (const m of t.matchAll(new RegExp(rx.source, 'gi'))) {
      if (seen.has(m.index)) continue; seen.add(m.index);
      add(toMonths(parseFloat(m[1]), m[2]), m[0]);
    }
  }
  if (/\blifetime warranty\b/i.test(t)) add(Infinity, 'lifetime warranty');
  if (/\bno warranty\b/i.test(t)) add(0, 'no warranty');
  if (row && !out.some((r) => r.source === source)) {
    const m = W_ROW.exec(t.trim());
    if (m) add(toMonths(parseFloat(m[1]), m[2]), t.slice(0, 40));
    else if (/^lifetime/i.test(t.trim())) add(Infinity, 'lifetime');
  }
}
const CHECK_WARRANTY = {
  id: 'warranty', attr: 'warranty', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const readings = [];
    for (const row of ctx.rowsLike(/^(?:warranty|warranty description|manufacturer warranty|warranty period)$/i)) warrantyIn(row.value, row.source, readings, true);
    for (const f of ctx.free) for (const clause of f.ok) warrantyIn(clause, f.source, readings, false);
    return toFinding('warranty', decide(readings, (a, b) => (a.value === b.value ? 'same' : 'conflict')), WARRANTY_RULE);
  }
};

// ---- checks/index ----
// The ordered list of checks. The index is the tie-break in the display order.

const CHECKS = [
  CHECK_FIT, CHECK_SIZE_TYPE, CHECK_SIZE_SYSTEM, CHECK_SIZE_TITLE, CHECK_SIZE_ADVICE, CHECK_SIZE_CHART,
  CHECK_CHART_COVERAGE, CHECK_CHART_SYSTEM, CHECK_CHART_SPECIAL, CHECK_CHART_UNITS, CHECK_FIT_FEEDBACK, CHECK_GENDER,
  CHECK_DIMENSIONS, CHECK_PRODUCT_CLASS, CHECK_ELECTRICAL,
  CHECK_COLOUR, CHECK_MATERIAL, CHECK_PACK, CHECK_COMPAT,
  CHECK_CARE, CHECK_WARRANTY, CHECK_PATTERN, CHECK_SLEEVE, CHECK_CLOSURE, CHECK_ASSEMBLY
];

// ---- engine ----
// Runs the checks that apply to the page category, assigns Return risk, orders and summarises the findings.
// This is the only place that applies category scoping and the only place that sets risk.

const TIER_ORDER = { inconsistent: 0, note: 1 };
const CHECK_INDEX = Object.fromEntries(CHECKS.map((c, i) => [c.attr, i]));

/** facts is a PageFacts. Returns { findings, category }. */
function evaluate(facts) {
  const category = facts.category || 'other';
  const findings = [];
  let ctx = null;
  try { ctx = makeCtx(facts); } catch (e) { console.debug('[ListingCheck] context failed'); return { findings, category }; }
  for (const check of CHECKS) {
    if (!check.categories.includes(category)) continue;
    let f;
    try {
      f = check.run(facts, ctx);
    } catch (e) {
      console.debug('[ListingCheck] check failed', check.id);
      f = uncheckedFinding(check.attr, 'read-error', { id: check.id, title: check.id, text: '' });
    }
    if (!f) continue;
    f = clampPhoto(f);
    // Product class: sibling classes (a note) are Low risk; only a clear cross-class conflict is High.
    // A description or A+ value that is not phrased about this product can only raise a Low note.
    const risk = f.lowTrust && f.tier === 'note' ? 'low' : check.attr === 'product-class' && f.tier === 'note' ? 'low' : (check.attr === 'fit-feedback' && f.tier === 'note' && f.risk === 'medium' ? 'medium' : RISK[check.attr]);
    findings.push({ ...f, attr: check.attr, risk });
  }
  return { findings, category };
}
const actionable = (f) => f.tier === 'inconsistent' || f.tier === 'note';
function sortFindings(list) {
  return [...list].sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk] || (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9) || CHECK_INDEX[a.attr] - CHECK_INDEX[b.attr]);
}
const word = (tier, n) => (tier === 'inconsistent' ? (n === 1 ? 'inconsistency' : 'inconsistencies') : (n === 1 ? 'note' : 'notes'));
/** Badge text for a set of actionable findings (all in one display group). */
function badgeFor(list) {
  const groups = [];
  for (const risk of ['high', 'medium', 'low']) {
    for (const tier of ['inconsistent', 'note']) {
      const n = list.filter((f) => f.risk === risk && f.tier === tier).length;
      if (n) groups.push({ risk, tier, n });
    }
  }
  if (!groups.length) return '';
  const tiers = new Set(groups.map((g) => g.tier));
  if (tiers.size === 1) {
    const last = groups[groups.length - 1];
    return groups.map((g) => `${g.n} ${g.risk}-risk`).join(', ') + ' ' + word(last.tier, last.n);
  }
  return groups.map((g) => `${g.n} ${g.risk}-risk ${word(g.tier, g.n)}`).join(', ');
}
/** The display structure (section 11.3). */
function summarize(findings) {
  const sorted = sortFindings(findings.filter(actionable));
  const hm = sorted.filter((f) => f.risk === 'high' || f.risk === 'medium');
  const low = sorted.filter((f) => f.risk === 'low');
  const ok = findings.filter((f) => f.tier === 'consistent').sort((a, b) => RISK_RANK[a.risk] - RISK_RANK[b.risk] || CHECK_INDEX[a.attr] - CHECK_INDEX[b.attr]);
  const nc = findings.filter((f) => f.tier === 'unchecked');
  let kase; let badge; let top;
  if (hm.length) { kase = 'A'; badge = badgeFor(hm); top = hm[0].risk; }
  else if (low.length) { kase = 'B'; badge = badgeFor(low); top = 'low'; }
  else if (ok.length) { kase = 'C'; badge = `\u2713 ${ok.length} ${ok.length === 1 ? 'attribute' : 'attributes'} consistent`; top = 'pass'; }
  else { kase = 'D'; badge = 'Nothing checkable'; top = 'nothing'; }
  return { case: kase, hm, low, ok, nc, badge, top, shown: kase === 'A' ? hm : kase === 'B' ? low : [] };
}

// ---- message ----
// The words the user sees for a finding (owner-approved format, 0.3.0). One place builds every card message:
//   headline  "Listing says '<A>' (<source A>) — but '<B>' (<source B>)."  or  "... — but <plain clause>."
//   why       one plain line on why it matters for returns
//   caveat    at most one specific caveat, only when relevant
// Consistent: "✓ <Attribute>: consistent across <sources>."   Not checkable: "Can't check <attribute> — <reason>."
// Checks supply the parts in finding.say = { lead?, a: { v, src }, b?: { v, src }, but?, text?, ok? }; without it the first two evidence items are used.

const MSG_DASH = '\u2014';
const MSG_WHY = {
  'fit-class': 'Buyers may pick the wrong fit.',
  'size-type': 'Buyers may pick the wrong size range.',
  'size-system': 'Buyers may pick the wrong size.',
  'size-title': 'Buyers may receive a different size from the one they selected.',
  'size-advice': 'Buyers may pick the wrong size.',
  'size-chart': 'Buyers may pick a size the chart does not describe.',
  'chart-coverage': 'Buyers may pick a size the chart does not describe.',
  'chart-system': 'Buyers can\'t tell which chart row fits them.',
  'chart-special': 'Buyers may measure against the wrong size range.',
  'chart-units': 'Buyers may compare measurements in different units.',
  'fit-feedback': 'Buyers may pick the wrong size.',
  'gender-age': 'Buyers may order for the wrong person or size scale.',
  dimensions: 'The item may not fit the space or seat as many people as expected.',
  'product-class': 'Buyers may receive a different kind of product.',
  electrical: 'The item may not work with the buyer\'s power supply.',
  colour: 'Buyers may receive a colour they did not expect.',
  material: 'Buyers may receive a different material than they expected.',
  pack: 'Buyers may receive more or fewer items than they expected.',
  compat: 'The accessory may not fit the buyer\'s device.',
  care: 'Buyers may care for the item the wrong way.',
  warranty: 'Buyers may expect a different warranty.',
  pattern: 'Buyers may receive a different pattern than they expected.',
  sleeve: 'Buyers may receive a different sleeve length than they expected.',
  closure: 'Buyers may receive a different closure than they expected.',
  assembly: 'Buyers may not expect to assemble the item.'
};
const MSG_CAVEAT = {
  customers: 'From customer reviews, not the listing.',
  photo: 'Read from the main photo; lighting can shift colours.',
  weak: 'Description and A+ text may cover other variants.',
  partial: 'Some chart sizes may be out of stock.',
  unitCount: 'Unit Count often counts the pieces in a set, not the packs sold.'
};
const msgClip = (s, n = 70) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '\u2026' : t; };
const msgPart = (p) => (p.src ? `'${msgClip(p.v)}' (${p.src})` : `'${msgClip(p.v)}'`);
const msgEnd = (s) => (/[.!?]$/.test(s) ? s : s + '.');
const MSG_WEAK_SOURCES = /^(?:Description|A\+ content)$/;
function msgCaveatOf(f) {
  if (f.attr === 'fit-feedback') return MSG_CAVEAT.customers;
  if (f.check === 'photo-colour' || (f.cautions || []).includes('photo-variant')) return MSG_CAVEAT.photo;
  if ((f.cautions || []).includes('variant-description')) return MSG_CAVEAT.weak;
  const ev = (f.evidence || []).slice(0, 2);
  if (ev.length && ev.some((e) => MSG_WEAK_SOURCES.test(e.sourceLabel)) && f.tier !== 'consistent') return MSG_CAVEAT.weak;
  if ((f.cautions || []).includes('size-chart-partial')) return MSG_CAVEAT.partial;
  if ((f.cautions || []).includes('unit-count')) return MSG_CAVEAT.unitCount;
  return '';
}
const msgSourcesOf = (f) => [...new Set((f.evidence || []).map((e) => e.sourceLabel).filter(Boolean))];
const msgList = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
/** { headline, why, caveat } for a finding of tier inconsistent, note or consistent. */
function messageOf(f) {
  const title = ATTR_TITLE[f.attr] || f.attr;
  const say = f.say || null;
  if (f.tier === 'consistent') {
    if (say && say.ok) return { headline: `\u2713 ${title}: ${msgEnd(say.ok)}`, why: '', caveat: '' };
    const src = msgSourcesOf(f);
    return { headline: src.length >= 2 ? `\u2713 ${title}: consistent across ${msgList(src)}.` : `\u2713 ${title}: consistent${src.length ? ' (' + src[0] + ')' : ''}.`, why: '', caveat: '' };
  }
  let headline;
  if (say && say.text) headline = msgEnd(say.text);
  else {
    const ev = f.evidence || [];
    const a = (say && say.a) || (ev[0] && { v: ev[0].text, src: ev[0].sourceLabel });
    const b = (say && say.b) || (!(say && say.but) && ev[1] && { v: ev[1].text, src: ev[1].sourceLabel });
    const lead = (say && say.lead) || 'Listing says';
    if (a && b) headline = `${lead} ${msgPart(a)} ${MSG_DASH} but ${msgPart(b)}.`;
    else if (a && say && say.but) headline = `${lead} ${msgPart(a)} ${MSG_DASH} but ${msgEnd(say.but)}`;
    else headline = msgEnd(String(f.headline || '').replace(/^(?:Apparent inconsistency(?: \([a-z]+\))?|Note):\s*/, ''));
  }
  return { headline, why: MSG_WHY[f.attr] || '', caveat: msgCaveatOf(f) };
}
/** "Can't check <attribute> — <reason>." */
function uncheckedText(f, reasonText) {
  const title = (ATTR_TITLE[f.attr] || f.attr).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  return `Can't check ${title} ${MSG_DASH} ${msgEnd(reasonText)}`;
}

// ---- highlight ----
// Matched-word ranges for highlighting. Pure functions.

const MAX_RANGES = 50;

function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function patternFor(term) {
  const t = String(term).normalize('NFKC').trim();
  if (!t) return null;
  const ins = /^ins\s*(\d{3,4}[a-z]?)$/i.exec(t);
  if (ins) {
    const n = esc(ins[1]);
    return new RegExp(String.raw`(?<![a-z\d])(?:(?:ins|e)\s*-?\s*)?${n}(?![a-z\d])`, 'gi');
  }
  return new RegExp(String.raw`(?<![a-z])${esc(t).replace(/\s+/g, String.raw`\s+`)}(?![a-z])`, 'gi');
}

/** Sorted, non-overlapping [start, end, termIndex] ranges over text.normalize('NFKC'). Longest match wins. */
function findRanges(text, terms) {
  const src = String(text || '').normalize('NFKC');
  const all = [];
  (terms || []).forEach((term, idx) => {
    const re = patternFor(term);
    if (!re) return;
    for (const m of src.matchAll(re)) {
      if (m[0].length === 0) continue;
      all.push([m.index, m.index + m[0].length, idx]);
      if (all.length > 500) break;
    }
  });
  all.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0]);
  const kept = [];
  for (const r of all) {
    if (kept.some((k) => r[0] < k[1] && k[0] < r[1])) continue;
    kept.push(r);
    if (kept.length >= MAX_RANGES) break;
  }
  return kept.sort((a, b) => a[0] - b[0]);
}

/** Normalised text plus ranges, ready for the UI. */
function highlightParts(text, terms) {
  const src = String(text || '').normalize('NFKC');
  const parts = [];
  let pos = 0;
  for (const [s, e] of findRanges(src, terms)) {
    if (s > pos) parts.push({ text: src.slice(pos, s) });
    parts.push({ text: src.slice(s, e), mark: true });
    pos = e;
  }
  if (pos < src.length) parts.push({ text: src.slice(pos) });
  return parts;
}

// ---- photo-client ----
// Content-script side of the photo request: sends one message, validates the reply. No network code here.

const PHOTO_PX = 500;
const PHOTO_TIMEOUT_MS = 10000;
const KNOWN_STATUS = ['ok', 'busy-background', 'tiny-foreground', 'skin-dominated', 'too-small'];
const num01 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
/** The reply of the service worker, coerced to the PhotoAnalysis shape, or null when it cannot be trusted. */
function validatePhoto(r) {
  if (!r || typeof r !== 'object' || !KNOWN_STATUS.includes(r.status)) return null;
  const families = (Array.isArray(r.families) ? r.families : []).slice(0, 12)
    .filter((f) => f && FAMILIES.includes(f.family)).map((f) => ({ family: f.family, share: num01(f.share) }));
  const clusters = (Array.isArray(r.clusters) ? r.clusters : []).slice(0, 6)
    .filter((c) => c && FAMILIES.includes(c.family) && Array.isArray(c.rgb) && c.rgb.length === 3)
    .map((c) => ({ family: c.family, share: num01(c.share), rgb: c.rgb.map((v) => Math.min(255, Math.max(0, Math.round(Number(v) || 0)))) }));
  return { status: r.status, width: Math.round(Number(r.width) || 0), height: Math.round(Number(r.height) || 0), fgShare: num01(r.fgShare), skinShare: num01(r.skinShare), borderBg: num01(r.borderBg), families, clusters };
}
/** Resolves to a PhotoAnalysis, or { status: <reason> } when the photo could not be analysed. Never rejects. */
function requestPhoto(mainImage, chromeApi) {
  return new Promise((resolve) => {
    if (!mainImage) return resolve({ status: 'no-image' });
    const url = sizedImageUrl(mainImage.url, PHOTO_PX);
    if (!isAllowedImageUrl(url)) return resolve({ status: 'url-not-allowed' });
    if (!chromeApi || !chromeApi.runtime || typeof chromeApi.runtime.sendMessage !== 'function') return resolve({ status: 'unavailable' });
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => finish({ status: 'timeout' }), PHOTO_TIMEOUT_MS);
    try {
      chromeApi.runtime.sendMessage({ type: 'lc-photo', url }, (reply) => {
        const err = chromeApi.runtime.lastError;
        if (err || !reply) return finish({ status: 'unavailable' });
        if (!reply.ok) return finish({ status: typeof reply.error === 'string' ? reply.error.slice(0, 30) : 'unavailable' });
        const v = validatePhoto(reply.result);
        finish(v || { status: 'unavailable' });
      });
    } catch (e) { finish({ status: 'unavailable' }); }
  });
}

// ---- feedback-schema ----
// Feedback record schema (listingcheck-feedback/1). Records are built from in-memory state, never read back from the page DOM.
const KEY_PREFIX = 'fb:';
const MAX_RECORDS = 500;
const EXPORT_SCHEMA = 'listingcheck-feedback/1';
const REASONS = {
  'not-comparable': 'These sources describe different parts or variants',
  'value-misread': 'The value was read wrongly',
  'wording-ok': 'The wording is not a conflict',
  'photo-misjudged': 'The photo colour read is off',
  other: 'Other'
};
const KNOWN_ATTRS = ['fit-class', 'size-type', 'size-system', 'size-advice', 'size-chart', 'chart-coverage', 'chart-system', 'chart-special', 'chart-units', 'fit-feedback', 'gender-age', 'dimensions', 'product-class', 'electrical',
  'colour', 'material', 'pack', 'compat', 'care', 'warranty', 'pattern', 'sleeve', 'closure', 'assembly'];
const KNOWN_TIERS = ['inconsistent', 'note'];
const KNOWN_RISKS = ['high', 'medium', 'low'];
const NOTE_MAX = 280;
const VALUE_MAX = 60;
const MAX_LIST = 6;
function clean(s, n) {
  // eslint-disable-next-line no-control-regex
  return String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
}
function originAndPath(url) {
  try { const u = new URL(url); return u.origin + u.pathname; } catch { return ''; }
}
/** state = { asin, pageUrl, finding }, form = { reason, note }, info = { version } */
function makeRecord(state, form, info) {
  const f = state.finding;
  return {
    schema: 1,
    id: globalThis.crypto.randomUUID(),
    ts: new Date().toISOString(),
    asin: clean(state.asin, 10),
    pageUrl: originAndPath(state.pageUrl),
    attr: f.attr,
    tier: f.tier,
    risk: f.risk,
    headline: clean(f.headline, 200),
    values: (f.evidence || []).slice(0, MAX_LIST).map((e) => clean(e.text, VALUE_MAX)),
    sources: (f.evidence || []).slice(0, MAX_LIST).map((e) => clean(e.sourceLabel, 40)),
    reason: form.reason,
    note: clean(form.note, NOTE_MAX),
    extensionVersion: clean(info.version, 20)
  };
}
/** Returns the record coerced to the schema, or null when it cannot be trusted. */
function validateRecord(obj) {
  if (!obj || typeof obj !== 'object' || obj.schema !== 1) return null;
  if (typeof obj.id !== 'string' || !obj.id) return null;
  if (typeof obj.ts !== 'string' || Number.isNaN(Date.parse(obj.ts))) return null;
  if (!KNOWN_ATTRS.includes(obj.attr) || !KNOWN_TIERS.includes(obj.tier) || !KNOWN_RISKS.includes(obj.risk)) return null;
  if (!Object.prototype.hasOwnProperty.call(REASONS, obj.reason)) return null;
  const list = (x, n) => (Array.isArray(x) ? x.slice(0, MAX_LIST).map((s) => clean(s, n)) : []);
  return {
    schema: 1, id: clean(obj.id, 64), ts: obj.ts, asin: clean(obj.asin, 10), pageUrl: clean(obj.pageUrl, 200),
    attr: obj.attr, tier: obj.tier, risk: obj.risk, headline: clean(obj.headline, 200),
    values: list(obj.values, VALUE_MAX), sources: list(obj.sources, 40), reason: obj.reason, note: clean(obj.note, NOTE_MAX), extensionVersion: clean(obj.extensionVersion, 20)
  };
}

// ---- feedback ----
// Content-script side of feedback storage. Only chrome.storage.local is used.

function storageArea() {
  const c = globalThis.chrome;
  return c && c.storage && c.storage.local ? c.storage.local : null;
}

/** Resolves to {ok:true} or {ok:false, error}. Never throws. */
async function saveFeedback(record) {
  const area = storageArea();
  if (!area) return { ok: false, error: 'storage-unavailable' };
  try {
    const all = await area.get(null);
    const count = Object.keys(all || {}).filter((k) => k.startsWith(KEY_PREFIX)).length;
    if (count >= MAX_RECORDS) return { ok: false, error: 'full' };
    await area.set({ [KEY_PREFIX + record.id]: record });
    return { ok: true };
  } catch (e) {
    console.warn('[ListingCheck] feedback not saved:', e && e.name);
    return { ok: false, error: 'write-failed' };
  }
}

// ---- ui ----
// Shadow DOM UI. Built with createElement and textContent only: page text is never parsed as markup.
// Adapted from ClaimCheck 0.3.1 (el, sentence, CSS, host handling, collapsed groups, wrong-flag form). Renders what the engine decided.

const STRINGS = {
  title: 'ListingCheck',
  subtitle: "Reads this page on your device. Only the product's own main image is loaded from Amazon's image server for the colour check.",
  dismiss: 'Dismiss',
  footer: 'Text only, plus a coarse photo colour. Not an accuracy claim. Seller data may be wrong.',
  wrongFlag: 'Wrong flag?',
  save: 'Save',
  cancel: 'Cancel',
  saved: 'Saved on this device.',
  saveFailed: 'Could not save. Nothing was stored.',
  saveFull: 'Feedback storage is full (500 records). Export and clear it in the options page.',
  notePlaceholder: 'Optional note (up to 280 characters)',
  why: 'Why / rule used',
  lowRisk: 'Low-risk notes',
  consistent: 'Consistent attributes',
  notCheckable: 'Not checkable',
  caseC: 'No apparent inconsistencies found in what the page text shows.',
  caseD: 'Nothing could be checked from what this page shows.',
  topPrefix: 'Most important: '
};
const REASON_TEXT = {
  'one-source': 'only one source states it',
  'no-data': 'not found on this page',
  'no-chart': 'no size chart table on the page',
  'chart-off': 'automatic size-chart reading is off in the options',
  'chart-image': 'size chart is an image; not read',
  'chart-unread': 'the size chart could not be read',
  'chart-no-system': 'the size chart names no size system',
  'chart-no-units': 'the size chart names no units',
  'chart-unlabelled': 'the size chart does not name a size type',
  'no-feedback': 'no customer fit feedback on this page',
  'mixed-feedback': 'customers disagree on the fit',
  'unclear-feedback': 'the customer fit summary gives no size direction',
  'system-differs': 'the size chart and size options use different size scales',
  'chart-layout': 'size chart layout not understood',
  'read-error': 'could not read this part of the page',
  'not-in-category': 'does not apply to this category'
};
const SYMBOL = { inconsistent: '!', note: 'i', consistent: '\u2713', unchecked: '?' };
const ATTR_OK = /^(class|role|type|aria-[a-z-]+|data-lc-[a-z-]+|tabindex|open|for|id|name|value|maxlength|rows|checked)$/;
const ATTR_DENY = /^(on.*|href|src|srcdoc|style)$/i;
const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { font: 13px/1.45 system-ui, sans-serif; color: #1a1a1a; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: min(400px, 92vw); }
button { font: inherit; cursor: pointer; }
button:focus-visible, summary:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #0b57d0; outline-offset: 2px; }
.pill { background: #fff; color: #1a1a1a; border: 1px solid #5f6368; border-radius: 999px; padding: 5px 12px; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
.pill[data-lc-top="high"] { border-color: #9a3b00; border-width: 2px; background: #fde7d9; }
.pill[data-lc-top="medium"] { border-color: #8a6100; border-width: 2px; background: #fff3d1; }
.pill[data-lc-top="low"] { border-color: #0b57d0; border-width: 2px; background: #e8f0fe; }
.pill[data-lc-top="pass"] { border-color: #1e6b35; background: #eaf6ee; }
.pill[data-lc-top="nothing"] { border-color: #5f6368; color: #404040; }
.panel { background: #fff; border: 1px solid #5f6368; border-radius: 8px; padding: 10px 12px; box-shadow: 0 2px 10px rgba(0,0,0,.3); max-height: 70vh; overflow: auto; width: 100%; }
.panel[hidden] { display: none; }
.head { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; }
.head h2 { font-size: 14px; margin: 0; }
.sub { margin: 2px 0 8px; color: #404040; font-size: 12px; }
.verdict { margin: 0 0 6px; font-weight: 600; }
.btn { background: #f1f3f4; color: #1a1a1a; border: 1px solid #5f6368; border-radius: 4px; padding: 2px 8px; }
.btn[disabled] { opacity: .6; cursor: default; }
.card { border-top: 1px solid #c4c7c5; padding: 8px 0; }
.row { display: flex; gap: 8px; align-items: center; }
.sym { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid #1a1a1a; text-align: center; font-weight: 700; line-height: 17px; font-size: 12px; }
.inconsistent .sym { background: #fde7d9; border-color: #9a3b00; color: #6b2800; }
.note .sym { background: #e8f0fe; border-color: #0b57d0; color: #0b3d91; }
.consistent .sym { background: #eaf6ee; border-color: #1e6b35; color: #14532d; }
.unchecked .sym { background: #f1f3f4; border-color: #5f6368; color: #404040; }
.card h3 { font-size: 13px; margin: 0; flex: 1; }
.risk { font-size: 10px; border: 1px solid #5f6368; border-radius: 4px; padding: 0 6px; background: #f1f3f4; }
.risk[data-lc-risk="high"] { border-color: #9a3b00; background: #fde7d9; }
.risk[data-lc-risk="medium"] { border-color: #8a6100; background: #fff3d1; }
.msg { margin: 4px 0 0; }
.why { margin: 4px 0 0; }
.small { font-size: 12px; color: #404040; margin: 4px 0 0; }
mark { background: #ffe08a; color: #000; padding: 0 2px; border-radius: 2px; }
details { margin-top: 6px; font-size: 12px; }
summary { cursor: pointer; }
.rule p { margin: 4px 0; }
.form { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.form textarea { width: 100%; font: inherit; }
.actions { display: flex; gap: 6px; }
.group { border-top: 1px solid #c4c7c5; padding-top: 6px; margin-top: 6px; }
.group .card { border-top: 0; padding: 4px 0; }
.chip { display: inline-block; border: 1px solid #5f6368; border-radius: 999px; padding: 0 8px; margin: 0 4px 2px 0; font-size: 11px; background: #f1f3f4; }
.foot { border-top: 1px solid #c4c7c5; padding-top: 6px; margin-top: 6px; font-size: 12px; color: #404040; }
`;
function el(doc, tag, opts = {}) {
  const node = doc.createElement(tag);
  if (opts.cls) node.setAttribute('class', opts.cls);
  if (opts.text != null) node.textContent = String(opts.text);
  for (const [k, v] of Object.entries(opts.attrs || {})) {
    if (ATTR_DENY.test(k) || !ATTR_OK.test(k)) throw new Error('attribute not allowed: ' + k);
    node.setAttribute(k, String(v));
  }
  for (const c of opts.children || []) node.appendChild(c);
  return node;
}
/** Text with the matched phrases in <mark> elements (textContent only). */
function marked(doc, text, terms, cls = 'msg') {
  const p = el(doc, 'p', { cls });
  for (const part of highlightParts(text, terms)) {
    if (part.mark) p.appendChild(el(doc, 'mark', { text: part.text })); else p.appendChild(doc.createTextNode(part.text));
  }
  return p;
}
function button(doc, text, onClick) {
  const b = el(doc, 'button', { cls: 'btn', text, attrs: { type: 'button' } });
  b.addEventListener('click', onClick);
  return b;
}
function buildForm(doc, ctx, finding, onDone, uid) {
  let chosen = null;
  const form = el(doc, 'div', { cls: 'form', attrs: { role: 'group', 'aria-label': 'Wrong flag feedback' } });
  const status = el(doc, 'p', { cls: 'small', attrs: { role: 'status' } });
  const save = el(doc, 'button', { cls: 'btn', text: STRINGS.save, attrs: { type: 'button' } });
  save.disabled = true;
  for (const [key, label] of Object.entries(REASONS)) {
    const id = `lc-r-${uid}-${key}`;
    const input = el(doc, 'input', { attrs: { type: 'radio', name: 'reason-' + uid, id, value: key } });
    input.addEventListener('change', () => { chosen = key; save.disabled = false; });
    form.appendChild(el(doc, 'label', { attrs: { for: id }, children: [input, doc.createTextNode(' ' + label)] }));
  }
  const note = el(doc, 'textarea', { attrs: { maxlength: 280, rows: 2, 'aria-label': STRINGS.notePlaceholder } });
  note.setAttribute('placeholder', STRINGS.notePlaceholder);
  const cancel = el(doc, 'button', { cls: 'btn', text: STRINGS.cancel, attrs: { type: 'button' } });
  cancel.addEventListener('click', onDone);
  save.addEventListener('click', async () => {
    if (!chosen) return;
    save.disabled = true;
    const record = makeRecord({ asin: ctx.asin, pageUrl: ctx.pageUrl, finding }, { reason: chosen, note: note.value }, ctx.info);
    const res = await saveFeedback(record);
    if (res.ok) { status.textContent = STRINGS.saved; setTimeout(onDone, 900); } else { status.textContent = res.error === 'full' ? STRINGS.saveFull : STRINGS.saveFailed; save.disabled = false; }
  });
  form.appendChild(note);
  form.appendChild(el(doc, 'div', { cls: 'actions', children: [save, cancel] }));
  form.appendChild(status);
  return form;
}
function chipsOf(doc, f) {
  const chips = el(doc, 'div');
  const seen = new Set();
  for (const e of f.evidence || []) {
    const t = `${e.sourceLabel} (${e.level})`;
    if (seen.has(t)) continue;
    seen.add(t);
    chips.appendChild(el(doc, 'span', { cls: 'chip', text: t }));
  }
  return chips;
}
function ruleDetails(doc, f) {
  const d = el(doc, 'details', { cls: 'rule' });
  d.appendChild(el(doc, 'summary', { text: STRINGS.why }));
  if (f.rule) {
    d.appendChild(el(doc, 'p', { text: f.rule.title }));
    d.appendChild(el(doc, 'p', { cls: 'small', text: f.rule.text }));
  }
  for (const line of f.details || []) d.appendChild(el(doc, 'p', { cls: 'small', text: String(line).replace(/^(?:Apparent inconsistency(?: \([a-z]+\))?|Note|Consistent):\s*/, 'Also: ') }));
  return d;
}
function buildCard(doc, f, ctx, uid, simple = false) {
  const card = el(doc, 'div', { cls: 'card ' + f.tier, attrs: { 'data-lc-attr': f.attr, 'data-lc-tier': f.tier, 'data-lc-risk': f.risk } });
  const msg = messageOf(f);
  card.appendChild(el(doc, 'div', { cls: 'row', children: [
    ...(f.tier === 'consistent' ? [] : [el(doc, 'span', { cls: 'sym', text: SYMBOL[f.tier], attrs: { 'aria-hidden': 'true' } })]),
    el(doc, 'h3', { text: ATTR_TITLE[f.attr] || f.attr }),
    el(doc, 'span', { cls: 'risk', text: `Return risk: ${RISK_LABEL[f.risk]}`, attrs: { 'data-lc-risk': f.risk } })
  ] }));
  card.appendChild(marked(doc, msg.headline, (f.evidence || []).map((e) => e.text).filter((t) => t && t.length > 1)));
  if (msg.why) card.appendChild(el(doc, 'p', { cls: 'why', text: msg.why }));
  if (msg.caveat) card.appendChild(el(doc, 'p', { cls: 'small caveat', text: msg.caveat }));
  card.appendChild(chipsOf(doc, f));
  if (simple) return card;
  const holder = el(doc, 'div');
  const flag = button(doc, STRINGS.wrongFlag, () => {
    flag.hidden = true;
    holder.appendChild(buildForm(doc, ctx, { ...f, headline: msg.headline }, () => { holder.replaceChildren(); flag.hidden = false; }, uid));
  });
  card.appendChild(flag);
  card.appendChild(holder);
  card.appendChild(ruleDetails(doc, f));
  return card;
}
const UI_KEY = 'uiState';
const uiState = { open: false, loaded: false, live: null };
const uiArea = () => { const c = globalThis.chrome; return c && c.storage && c.storage.local ? c.storage.local : null; };
function loadOpenState() {
  if (uiState.loaded) return;
  uiState.loaded = true;
  const area = uiArea();
  if (!area) return;
  try {
    Promise.resolve(area.get(UI_KEY)).then((v) => {
      if (v && v[UI_KEY] && v[UI_KEY].notCheckableOpen === true) { uiState.open = true; if (uiState.live) uiState.live.open = true; }
    }).catch(() => {});
  } catch (e) { /* storage unavailable: the section starts collapsed */ }
}
function saveOpenState(open) {
  const area = uiArea();
  if (!area) return;
  try { Promise.resolve(area.set({ [UI_KEY]: { notCheckableOpen: open } })).catch(() => {}); } catch (e) { /* not saved */ }
}
function group(doc, cls, title, count, persist) {
  const d = el(doc, 'details', { cls: 'group ' + cls, attrs: persist && uiState.open ? { open: '' } : {} });
  d.appendChild(el(doc, 'summary', { text: `${title} (${count})` }));
  if (persist) {
    uiState.live = d;
    d.addEventListener('toggle', () => { if (d.open !== uiState.open) { uiState.open = d.open; saveOpenState(d.open); } });
    loadOpenState();
  }
  return d;
}
/** The Not checkable line for a finding: "Can't check <attribute> — <reason>." */
function ncText(f) {
  const reason = f.reason || 'no-data';
  return uncheckedText(f, REASON_TEXT[reason] || PHOTO_REASON_TEXT[reason] || reason);
}
function ncLine(doc, f) {
  return el(doc, 'p', { cls: 'small', text: ncText(f) });
}
function applyStyles(doc, shadow) {
  const win = doc.defaultView || globalThis;
  try {
    if (typeof win.CSSStyleSheet === 'function' && 'replaceSync' in win.CSSStyleSheet.prototype && 'adoptedStyleSheets' in shadow) {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
      return;
    }
  } catch (e) { /* fall through to a style element */ }
  shadow.appendChild(el(doc, 'style', { text: CSS }));
}
const pillText = (s) => 'ListingCheck: ' + s.badge;
function buildWrap(doc, findings, ctx, host, open) {
  const s = summarize(findings);
  const wrap = el(doc, 'div', { cls: 'wrap' });
  const panel = el(doc, 'div', { cls: 'panel', attrs: { role: 'region', 'aria-label': 'ListingCheck results' } });
  panel.hidden = !open;
  const pill = el(doc, 'button', { cls: 'pill', text: pillText(s), attrs: { type: 'button', 'aria-expanded': String(Boolean(open)), 'data-lc-top': s.top, 'data-lc-case': s.case } });
  pill.addEventListener('click', () => { panel.hidden = !panel.hidden; pill.setAttribute('aria-expanded', String(!panel.hidden)); });
  const dismiss = button(doc, STRINGS.dismiss, () => host.remove());
  panel.appendChild(el(doc, 'div', { cls: 'head', children: [el(doc, 'h2', { text: STRINGS.title }), dismiss] }));
  panel.appendChild(el(doc, 'p', { cls: 'sub', text: STRINGS.subtitle }));
  let uid = 0;
  if (s.case === 'A') {
    panel.appendChild(el(doc, 'p', { cls: 'verdict', text: s.badge + '. ' + STRINGS.topPrefix + (ATTR_TITLE[s.hm[0].attr] || s.hm[0].attr) + '.' }));
    for (const f of s.hm) panel.appendChild(buildCard(doc, f, ctx, uid++));
    if (s.low.length) {
      const g = group(doc, 'lowrisk', STRINGS.lowRisk, s.low.length, false);
      for (const f of s.low) g.appendChild(buildCard(doc, f, ctx, uid++));
      panel.appendChild(g);
    }
  } else if (s.case === 'B') {
    panel.appendChild(el(doc, 'p', { cls: 'verdict', text: s.badge }));
    for (const f of s.low) panel.appendChild(buildCard(doc, f, ctx, uid++));
  } else if (s.case === 'C') {
    panel.appendChild(el(doc, 'p', { cls: 'verdict', text: s.badge + '. ' + STRINGS.caseC }));
  } else {
    panel.appendChild(el(doc, 'p', { cls: 'verdict', text: STRINGS.caseD }));
  }
  if (s.ok.length) {
    const g = group(doc, 'okgroup', STRINGS.consistent, s.ok.length, false);
    for (const f of s.ok) g.appendChild(buildCard(doc, f, ctx, uid++, true));
    panel.appendChild(g);
  }
  const nc = group(doc, 'notcheck', STRINGS.notCheckable, s.nc.length, true);
  for (const f of s.nc) nc.appendChild(ncLine(doc, f));
  panel.appendChild(nc);
  panel.appendChild(el(doc, 'p', { cls: 'foot', text: STRINGS.footer }));
  wrap.appendChild(panel);
  wrap.appendChild(pill);
  return wrap;
}
/**
 * ctx = { info: { version }, asin, pageUrl }. When a host already exists its contents are replaced in place (panel state kept).
 * Returns the host element (attached).
 */
function renderBadge(doc, findings, ctx) {
  const hosts = [...doc.querySelectorAll('[data-listingcheck="host"]')];
  const existing = hosts.find((h) => h.shadowRoot && h.shadowRoot.querySelector('.wrap'));
  for (const h of hosts) if (h !== existing) h.remove();
  if (existing) {
    const shadow = existing.shadowRoot;
    const old = shadow.querySelector('.wrap');
    const open = !shadow.querySelector('.panel').hidden;
    old.replaceWith(buildWrap(doc, findings, ctx, existing, open));
    return existing;
  }
  const host = doc.createElement('div');
  host.setAttribute('data-listingcheck', 'host');
  // `all: initial` must come first so it does not reset the position properties after it.
  for (const [k, v] of [['all', 'initial'], ['position', 'fixed'], ['right', '16px'], ['bottom', '16px'], ['z-index', '2147483000']]) host.style.setProperty(k, v);
  const shadow = host.attachShadow({ mode: 'open' });
  applyStyles(doc, shadow);
  shadow.addEventListener('keydown', (e) => {
    const panel = shadow.querySelector('.panel');
    if (e.key === 'Escape' && panel && !panel.hidden) {
      panel.hidden = true;
      const pill = shadow.querySelector('.pill');
      pill.setAttribute('aria-expanded', 'false');
      pill.focus();
    }
  });
  shadow.appendChild(buildWrap(doc, findings, ctx, host, false));
  doc.body.appendChild(host);
  return host;
}

// ---- content ----
// Entry point of the content script. Runs on Amazon.in and Amazon.com product pages and again when the ASIN changes without a reload.
// The run state, retry schedule and navigation watcher are adapted from ClaimCheck 0.3.2.

const RETRY_DELAYS_MS = [1000, 2500, 5000];
const NAV_DEBOUNCE_MS = 400;
const NAV_POLL_MS = 1000;
const run = { info: null, asin: null, gen: 0, timers: [], facts: null, sig: '', photoById: {}, photoAsked: {}, chart: null, chartBusy: false, lateScheduled: false, watching: false, navTimer: null, refreshTimer: null };

const currentAsin = () => asinFromUrl(location.hostname, location.pathname, location.search);
function later(fn, ms) { run.timers.push(setTimeout(fn, ms)); }
function removeHosts() {
  for (const h of document.querySelectorAll('[data-listingcheck="host"]')) h.remove();
}
async function photoSetting() {
  const c = globalThis.chrome;
  const a = c && c.storage && c.storage.local ? c.storage.local : null;
  if (!a) return true;
  try { return ((await a.get('settings')).settings || {}).photoColour !== false; } catch (e) { return true; }
}
async function chartSetting() {
  const c = globalThis.chrome;
  const a = c && c.storage && c.storage.local ? c.storage.local : null;
  if (!a) return true;
  try { return ((await a.get('settings')).settings || {}).readCharts !== false; } catch (e) { return true; }
}
const textOfSel = (s) => { const e = document.querySelector(s); return e ? (e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
/** A cheap fingerprint of the selected variant, the main image and the title. */
function signature() {
  const img = document.querySelector('#landingImage') || document.querySelector('#imgTagWrapperId img');
  const src = img ? (img.getAttribute('data-old-hires') || img.getAttribute('src') || '') : '';
  return [textOfSel('#variation_color_name .selection'), textOfSel('#inline-twister-expanded-dimension-text-color_name'), textOfSel('#variation_size_name .selection'),
    textOfSel('#inline-twister-expanded-dimension-text-size_name'), src.split('/').pop(), textOfSel('#productTitle').slice(0, 80)].join('|');
}
/** Plain status words on the panel host (no page text): which strategy read the size chart, whether it flashed, how long it took. Used by the live smoke report and the tests. */
function markChart(host) {
  const c = run.chart;
  if (!host || !c) return;
  host.setAttribute('data-lc-chart', c.status);
  host.setAttribute('data-lc-chart-strategy', c.strategy || '');
  host.setAttribute('data-lc-chart-flash', c.flash ? 'yes' : 'no');
  host.setAttribute('data-lc-chart-ms', String(c.ms || 0));
  host.setAttribute('data-lc-chart-systems', (c.systems || []).join(','));
  host.setAttribute('data-lc-chart-units', (c.units || []).join(','));
  host.setAttribute('data-lc-chart-sizes', String((c.labels || []).length));
}
function draw() {
  if (!run.facts) return;
  try {
    const { findings } = evaluate(run.facts);
    markChart(renderBadge(document, findings, { info: run.info, asin: run.asin, pageUrl: location.href }));
  } catch (e) {
    console.debug('[ListingCheck] render failed', e && e.name);
  }
}
/** The size chart read for this ASIN (set after the panel first renders) travels with every re-read of the page. */
function attachChart(facts) { facts.chartRead = run.chart; }
function attachPhoto(facts) {
  const id = facts.mainImage && facts.mainImage.id;
  facts.photo = id && run.photoById[id] ? run.photoById[id] : { status: facts.mainImage ? 'pending' : 'no-image' };
}
async function maybePhoto(gen) {
  const f = run.facts;
  if (!f || !f.mainImage) return;
  const id = f.mainImage.id;
  if (run.photoById[id] || run.photoAsked[id]) return;
  if (!(await photoSetting())) { run.photoById[id] = { status: 'off' }; if (gen === run.gen) { run.facts.photo = run.photoById[id]; draw(); } return; }
  run.photoAsked[id] = true;
  const result = await requestPhoto(f.mainImage, globalThis.chrome);
  run.photoById[id] = result;
  if (gen !== run.gen || !run.facts || !run.facts.mainImage || run.facts.mainImage.id !== id) return;
  run.facts.photo = result;
  draw();
}
/** Size-chart reading (apparel and footwear only). Runs after the panel is drawn and updates it in place; a navigation cancels it. */
async function maybeChart(gen) {
  const f = run.facts;
  if (!f || !['apparel', 'footwear'].includes(f.category)) return;
  if (run.chartBusy || (run.chart && run.chart.status !== 'none')) return;
  run.chartBusy = true;
  let res;
  try {
    res = (await chartSetting()) ? await readChart(document, { origin: location.origin, isCancelled: () => gen !== run.gen }) : { status: 'off' };
  } catch (e) {
    console.debug('[ListingCheck] size chart read failed', e && e.name);
    res = { status: 'unread' };
  }
  if (gen !== run.gen) return;
  run.chartBusy = false;
  run.chart = res;
  if (!run.facts) return;
  run.facts.chartRead = res;
  draw();
}
/** A second and third look for content that loads late (the customer fit summary, the size chart popover); redraws only when something changed. */
function lateRead(gen) {
  if (gen !== run.gen || !run.facts) return;
  let facts;
  try { facts = readPage(document, location.pathname, location.search, location.hostname); } catch (e) { return; }
  if (gen !== run.gen || !facts.hasTitle || !run.facts) return;
  if (JSON.stringify(facts.fitFeedback) !== JSON.stringify(run.facts.fitFeedback) || JSON.stringify(facts.variants) !== JSON.stringify(run.facts.variants)) {
    attachPhoto(facts);
    attachChart(facts);
    run.facts = facts;
    run.sig = signature();
    draw();
  }
  maybeChart(gen);
}
const sourceCount = (f) => [f.titleText, f.bullets.length, f.rows.length, f.description, f.aplus, f.breadcrumb.length].filter(Boolean).length;
function runOnce(gen, attemptNo) {
  if (gen !== run.gen) return;
  let facts;
  try {
    facts = readPage(document, location.pathname, location.search, location.hostname);
  } catch (e) {
    console.debug('[ListingCheck] read failed', e && e.name);
    return;
  }
  const ready = facts.hasTitle && sourceCount(facts) >= 2;
  if (facts.hasTitle) {
    attachPhoto(facts);
    attachChart(facts);
    run.facts = facts;
    run.sig = signature();
    draw();
    maybePhoto(gen);
    maybeChart(gen);
    if (!run.lateScheduled) { run.lateScheduled = true; later(() => lateRead(gen), 3000); later(() => lateRead(gen), 8000); }
  }
  if (!ready && attemptNo < RETRY_DELAYS_MS.length) later(() => runOnce(gen, attemptNo + 1), RETRY_DELAYS_MS[attemptNo]);
}
/** Re-reads the page after a variant or image change in the same ASIN. */
function refresh() {
  const gen = run.gen;
  let facts;
  try { facts = readPage(document, location.pathname, location.search, location.hostname); } catch (e) { return; }
  if (gen !== run.gen || !facts.hasTitle) return;
  attachPhoto(facts);
  attachChart(facts);
  run.facts = facts;
  run.sig = signature();
  draw();
  maybePhoto(gen);
}
/** Starts a fresh run for an ASIN (or clears everything when the page is no longer a product page). */
function begin(asin) {
  run.gen += 1;
  for (const t of run.timers) clearTimeout(t);
  run.timers = [];
  run.asin = asin;
  run.facts = null;
  run.photoById = {};
  run.photoAsked = {};
  run.chart = null;
  run.chartBusy = false;
  run.lateScheduled = false;
  run.sig = '';
  if (!asin) { removeHosts(); return; }
  const gen = run.gen;
  if (!document.body) { later(() => runOnce(gen, 0), 500); return; }
  runOnce(gen, 0);
}
function onUrlChange() {
  const asin = currentAsin();
  if (asin === run.asin) return;
  removeHosts();
  begin(asin);
}
function watchNavigation() {
  if (run.watching) return;
  run.watching = true;
  const kick = () => { clearTimeout(run.navTimer); run.navTimer = setTimeout(onUrlChange, NAV_DEBOUNCE_MS); };
  window.addEventListener('popstate', kick);
  window.addEventListener('hashchange', kick);
  if (window.navigation && typeof window.navigation.addEventListener === 'function') window.navigation.addEventListener('currententrychange', kick);
  setInterval(() => {
    if (currentAsin() !== run.asin) { kick(); return; }
    if (run.facts && run.sig !== signature()) { clearTimeout(run.refreshTimer); run.refreshTimer = setTimeout(refresh, NAV_DEBOUNCE_MS); }
  }, NAV_POLL_MS);
}
function main(info) {
  run.info = info;
  const asin = currentAsin();
  if (!asin) return;
  watchNavigation();
  begin(asin);
}

main(BUILD_INFO);
})();
