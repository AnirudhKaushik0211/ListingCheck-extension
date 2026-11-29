(() => {
'use strict';
const BUILD_INFO = Object.freeze({"version":"0.3.2"});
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

// ---- photo-analyse ----
// Dominant colours of a product photo, on the device, with no model. Pure function over RGBA pixels (already downscaled to about 96 px).
// Steps: drop transparent and near-white background, drop skin tones, k-means in CIELAB, map clusters to colour families.

const PHOTO_STATUSES = ['ok', 'busy-background', 'tiny-foreground', 'skin-dominated', 'too-small'];
const MAX_SAMPLE = 4000;
const MAX_ITER = 12;
const PROTO_LAB = FAMILIES.map((f) => [f, rgbToLab(...PROTOTYPES[f])]);

function familyOfLab(lab) {
  if (labChroma(lab) < 10) return lab[0] < 28 ? 'black' : lab[0] < 80 ? 'grey' : 'white';
  let best = null; let bd = Infinity;
  for (const [f, p] of PROTO_LAB) { const d = labDist(lab, p); if (d < bd) { bd = d; best = f; } }
  return best;
}
const isSkin = (r, g, b) => {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15;
};
function kmeans(samples, k) {
  const med = [0, 1, 2].map((c) => { const v = samples.map((s) => s.lab[c]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
  let first = samples[0]; let fd = Infinity;
  for (const s of samples) { const d = labDist(s.lab, med); if (d < fd) { fd = d; first = s; } }
  const centres = [first.lab.slice()];
  const nearest = new Array(samples.length).fill(Infinity);
  while (centres.length < k) {
    let pick = -1; let pd = -1;
    samples.forEach((s, i) => {
      const d = labDist(s.lab, centres[centres.length - 1]);
      if (d < nearest[i]) nearest[i] = d;
      if (nearest[i] > pd) { pd = nearest[i]; pick = i; }
    });
    if (pd <= 0.5) break;
    centres.push(samples[pick].lab.slice());
  }
  const assign = new Array(samples.length).fill(-1);
  for (let it = 0; it < MAX_ITER; it++) {
    let changed = false;
    samples.forEach((s, i) => {
      let b = 0; let bd = Infinity;
      centres.forEach((c, j) => { const d = labDist(s.lab, c); if (d < bd) { bd = d; b = j; } });
      if (assign[i] !== b) { assign[i] = b; changed = true; }
    });
    const sums = centres.map(() => [0, 0, 0, 0]);
    samples.forEach((s, i) => { const a = sums[assign[i]]; a[0] += s.lab[0]; a[1] += s.lab[1]; a[2] += s.lab[2]; a[3] += 1; });
    sums.forEach((a, j) => { if (a[3]) centres[j] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
    if (!changed) break;
  }
  return { centres, assign };
}
/** rgba: Uint8ClampedArray, width, height of the working image; orig: { width, height } of the decoded bitmap. */
function analysePixels(rgba, width, height, orig) {
  const base = { width, height, fgShare: 0, skinShare: 0, borderBg: 0, families: [], clusters: [] };
  if (orig && Math.max(orig.width || 0, orig.height || 0) < 100) return { ...base, status: 'too-small' };
  const total = width * height;
  const isBg = new Uint8Array(total);
  const labs = new Array(total);
  let bgCount = 0;
  for (let i = 0; i < total; i++) {
    const r = rgba[i * 4]; const g = rgba[i * 4 + 1]; const b = rgba[i * 4 + 2]; const a = rgba[i * 4 + 3];
    if (a < 128) { isBg[i] = 1; bgCount++; continue; }
    const lab = rgbToLab(r, g, b);
    labs[i] = lab;
    if (lab[0] >= 90 && labChroma(lab) <= 10) { isBg[i] = 1; bgCount++; }
  }
  let ring = 0; let ringBg = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= 3 && y >= 3 && x < width - 3 && y < height - 3) { x = width - 4; continue; }
      ring++; if (isBg[y * width + x]) ringBg++;
    }
  }
  base.borderBg = ring ? ringBg / ring : 0;
  base.fgShare = total ? (total - bgCount) / total : 0;
  if (base.borderBg < 0.5) return { ...base, status: 'busy-background' };
  if (base.fgShare < 0.08 || total - bgCount < 200) return { ...base, status: 'tiny-foreground' };
  const usable = [];
  let skin = 0;
  for (let i = 0; i < total; i++) {
    if (isBg[i]) continue;
    const r = rgba[i * 4]; const g = rgba[i * 4 + 1]; const b = rgba[i * 4 + 2];
    if (isSkin(r, g, b)) { skin++; continue; }
    usable.push({ lab: labs[i], rgb: [r, g, b] });
  }
  base.skinShare = skin / (total - bgCount);
  if (usable.length < 200) return { ...base, status: 'skin-dominated' };
  const stride = Math.max(1, Math.ceil(usable.length / MAX_SAMPLE));
  const sample = usable.filter((_, i) => i % stride === 0);
  const bins = new Set(sample.map((s) => (s.rgb[0] >> 5) * 64 + (s.rgb[1] >> 5) * 8 + (s.rgb[2] >> 5)));
  const { centres, assign } = kmeans(sample, Math.min(6, bins.size));
  const shares = centres.map(() => ({ n: 0, rgb: [0, 0, 0] }));
  sample.forEach((s, i) => { const c = shares[assign[i]]; c.n++; c.rgb[0] += s.rgb[0]; c.rgb[1] += s.rgb[1]; c.rgb[2] += s.rgb[2]; });
  const clusters = [];
  const byFamily = new Map();
  centres.forEach((c, j) => {
    const n = shares[j].n;
    if (!n) return;
    const family = familyOfLab(c);
    const share = n / sample.length;
    clusters.push({ family, share, rgb: shares[j].rgb.map((v) => Math.round(v / n)) });
    byFamily.set(family, (byFamily.get(family) || 0) + share);
  });
  const families = [...byFamily.entries()].map(([family, share]) => ({ family, share })).sort((a, b) => b.share - a.share);
  clusters.sort((a, b) => b.share - a.share);
  return { ...base, status: 'ok', families, clusters: clusters.slice(0, 6) };
}

// ---- image-fetch ----
// The only module with fetch(). It runs in the service worker and loads one image from Amazon's image server.

const FETCH_TIMEOUT_MS = 8000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Resolves to { ok: true, blob } or { ok: false, error }. Never throws. */
async function fetchImage(url, doFetch = (u, init) => globalThis.fetch(u, init), timeoutMs = FETCH_TIMEOUT_MS) {
  if (!isAllowedImageUrl(url)) return { ok: false, error: 'url-not-allowed' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await doFetch(url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: ctl.signal });
    if (!res || !res.ok) return { ok: false, error: 'fetch-failed' };
    const type = String(res.headers.get('content-type') || '').toLowerCase();
    if (!IMAGE_TYPES.some((t) => type.startsWith(t))) return { ok: false, error: 'not-image' };
    const len = parseInt(res.headers.get('content-length') || '0', 10);
    if (len > MAX_IMAGE_BYTES) return { ok: false, error: 'too-large' };
    const blob = await res.blob();
    if (blob.size > MAX_IMAGE_BYTES) return { ok: false, error: 'too-large' };
    return { ok: true, blob };
  } catch (e) {
    return { ok: false, error: ctl.signal.aborted ? 'timeout' : 'fetch-failed' };
  } finally {
    clearTimeout(timer);
  }
}

// ---- background ----
// Service worker: one message type. Loads the main product image, decodes it, and replies with colour shares only.

const WORK_SIZE = 96;
const MAX_PER_MINUTE = 6;
const LRU_MAX = 30;
const bg = { inflight: new Set(), times: new Map(), cache: new Map() };
function resetBackgroundState() { bg.inflight.clear(); bg.times.clear(); bg.cache.clear(); }

function senderOk(sender, runtimeId) {
  if (!sender || sender.id !== runtimeId || !sender.tab || typeof sender.url !== 'string') return false;
  try {
    const u = new URL(sender.url);
    return u.protocol === 'https:' && isProductPage(u.hostname, u.pathname, u.search);
  } catch (e) { return false; }
}
/** env = { runtimeId, fetchImage, createImageBitmap, OffscreenCanvas, now }. Returns { ok, result } or { ok: false, error }. */
async function handlePhoto(msg, sender, env) {
  if (!senderOk(sender, env.runtimeId)) return { ok: false, error: 'bad-sender' };
  if (!msg || msg.type !== 'lc-photo' || typeof msg.url !== 'string') return { ok: false, error: 'bad-request' };
  if (!isAllowedImageUrl(msg.url)) return { ok: false, error: 'url-not-allowed' };
  const tab = sender.tab.id;
  const id = imageIdOf(msg.url);
  if (bg.cache.has(id)) { const hit = bg.cache.get(id); bg.cache.delete(id); bg.cache.set(id, hit); return { ok: true, result: hit }; }
  const now = env.now ? env.now() : Date.now();
  const recent = (bg.times.get(tab) || []).filter((t) => now - t < 60000);
  if (bg.inflight.has(tab) || recent.length >= MAX_PER_MINUTE) return { ok: false, error: 'busy' };
  bg.times.set(tab, [...recent, now]);
  bg.inflight.add(tab);
  let bitmap = null;
  try {
    const got = await env.fetchImage(msg.url);
    if (!got.ok) return { ok: false, error: got.error };
    if (typeof env.OffscreenCanvas === 'undefined' || typeof env.createImageBitmap === 'undefined') return { ok: false, error: 'unsupported' };
    bitmap = await env.createImageBitmap(got.blob);
    const scale = WORK_SIZE / Math.max(bitmap.width, bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * Math.min(1, scale) || 1)); const h = Math.max(1, Math.round(bitmap.height * Math.min(1, scale) || 1));
    const canvas = new env.OffscreenCanvas(w, h);
    const c2d = canvas.getContext('2d', { willReadFrequently: true });
    c2d.drawImage(bitmap, 0, 0, w, h);
    const data = c2d.getImageData(0, 0, w, h).data;
    const result = analysePixels(data, w, h, { width: bitmap.width, height: bitmap.height });
    bg.cache.set(id, result);
    if (bg.cache.size > LRU_MAX) bg.cache.delete(bg.cache.keys().next().value);
    return { ok: true, result };
  } catch (e) {
    console.debug('[ListingCheck] photo', 'decode-failed');
    return { ok: false, error: 'decode-failed' };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    bg.inflight.delete(tab);
  }
}
function initBackground() {
  const c = globalThis.chrome;
  if (!c || !c.runtime || !c.runtime.onMessage) return;
  c.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'lc-photo') return false;
    const env = { runtimeId: c.runtime.id, fetchImage, createImageBitmap: typeof globalThis.createImageBitmap === 'function' ? (blob) => globalThis.createImageBitmap(blob) : undefined, OffscreenCanvas: globalThis.OffscreenCanvas };
    handlePhoto(msg, sender, env).then((r) => { try { sendResponse(r); } catch (e) { /* the tab went away */ } }, () => { try { sendResponse({ ok: false, error: 'decode-failed' }); } catch (e) { /* gone */ } });
    return true;
  });
}

initBackground();
})();
