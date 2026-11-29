// Reads the product's size chart on apparel and footwear pages (0.3.0). Design rule: never show the user UI they did not ask for just so the tool can validate.
//   A  reads what the page already holds: a table in the DOM (also in a hidden preload popover, a template or a data attribute), or the one
//      same-origin URL the page's own size-chart trigger uses (a single read-only GET, only to the page's origin, at most once per page).
//   B  opens the page's own popover while everything it adds is kept hidden (visibility:hidden), reads the table, closes it and restores styles, focus and scroll.
//   C  last resort: a normal open and immediate close (a brief flash, under 500 ms), then the same restoring.
// The only network request in a content script is the sameOriginGet function below. The build allows the one network call in this module only, and only with location.origin.
import { parseSize, usSizeWord, compositeOf } from './size-common.mjs';
import { clip } from './text.mjs';

export const CHART_TIMING = { bWaitMs: 800, cWaitMs: 280, closeWaitMs: 250, cCloseWaitMs: 100, cVisibleMaxMs: 440, pollMs: 40, fetchMs: 1200, budgetMs: 1500 };
const CHART_MAX_HTML = 600000;
const CHART_MAX_ROWS = 60;
const chartFetched = new Set();
/** Test hook: forgets the URLs already requested in this page. */
export function resetChartFetchGuard() { chartFetched.clear(); }

const chartTidy = (s) => String(s == null ? '' : s).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const chartCellText = (el) => chartTidy(el.textContent || '');
const CHART_UNIT_NAMES = { in: 'in', inch: 'in', inches: 'in', cm: 'cm', mm: 'mm' };
/** 'in', 'cm' or 'mm' named in a header or caption; null when none. */
export function chartUnitOf(text) {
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
export function chartMeasureOf(text) {
  const t = String(text || '');
  for (const [name, rx] of CHART_MEASURES) if (rx.test(t)) return name;
  return null;
}
const CHART_SYS_MAP = { US: 'us', UK: 'uk', EU: 'eu', EUR: 'eu', IND: 'ind', INDIA: 'ind', INDIAN: 'ind' };
const CHART_IN_FOLLOW = /^\s+(?:size|regular|men|mens|women|womens|kids?|boys?|girls?|plus|petite|tall|shoe|shoes|unisex|youth|junior|apparel)(?![a-z])/i;
/** Size systems named in a caption or header: US, UK, EU/EUR, IN/IND/India (IN counts only before a size word, never as the unit "in"). */
export function chartSystemsIn(text) {
  const t = String(text || '');
  const out = [];
  for (const m of t.matchAll(/(?<![A-Za-z])(US|UK|EUR|EU|IND|India|INDIA|Indian)(?![A-Za-z])/g)) out.push(CHART_SYS_MAP[m[1].toUpperCase()]);
  for (const m of t.matchAll(/(?<![A-Za-z])IN(?![A-Za-z])/g)) if (CHART_IN_FOLLOW.test(t.slice(m.index + 2))) out.push('ind');
  return [...new Set(out)];
}
/** Special size types and the Regular label named in a text: subset of plus, petite, tall, big_tall, regular. */
export function chartSpecialIn(text) {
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
export function parseChartTable(table) {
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
export function mergeCharts(list) {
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
export function readFromDocument(doc, deps = {}) {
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
export function isSafeTrigger(el) {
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
export function findTrigger(doc) {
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
export function triggerUrl(trigger, origin) {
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
export async function sameOriginGet(rawUrl, deps = {}) {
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
export async function openAndRead(doc, trigger, hide, deps = {}) {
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
export async function readChart(doc, deps = {}) {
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
