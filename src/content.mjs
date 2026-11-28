// Entry point of the content script. Runs on Amazon.in and Amazon.com product pages and again when the ASIN changes without a reload.
// The run state, retry schedule and navigation watcher are adapted from ClaimCheck 0.3.2.
import { readPage } from './reader.mjs';
import { evaluate } from './engine.mjs';
import { renderBadge } from './ui.mjs';
import { asinFromUrl } from './urls.mjs';
import { requestPhoto } from './photo-client.mjs';
import { readChart } from './chart-read.mjs';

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
export function main(info) {
  run.info = info;
  const asin = currentAsin();
  if (!asin) return;
  watchNavigation();
  begin(asin);
}
