// Reads the product sections of an Amazon.in or Amazon.com page into PageFacts. Pure function over a Document.
// Adapted from ClaimCheck 0.3.2 (details rows, image reading, safe()). Text only. Questions, answers and reviews are never read.
import { textOf, clip } from './text.mjs';
import { asinFromUrl, marketOf } from './urls.mjs';
import { IMAGE_URL_RE, imageIdOf } from './image-allow.mjs';
import { categoryOf } from './category.mjs';
import { usSizeWord } from './size-common.mjs';
import { readFitFeedback } from './fit-feedback.mjs';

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
export function aplusText(el) {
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
export function readDetailRows(doc) {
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
export function stripLegal(text) {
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
export function readChildTitle(doc, asin, rows, productTitle) {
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
export function readMainImage(doc) {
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
export function readPage(doc, pathname, search, hostname = 'www.amazon.in') {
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
