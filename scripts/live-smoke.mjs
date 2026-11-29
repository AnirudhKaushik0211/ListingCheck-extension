// Live read-only smoke test (not part of npm test). One visit per product, a 15 s wait (--wait), no clicks or form input by this script.
// 0.3.0: the report also lists, per page, how the size chart was read (strategy A, B or C), whether anything was visible to the user during the run,
// the chart's systems and units, and the customer fit feedback result.
// At most 3 search-result page loads and 6 product visits (--max-visits). Real ASINs and page text go only to the report file,
// which must live OUTSIDE this repository: the script refuses to write inside it.
// Usage: node scripts/live-smoke.mjs --out <path to live-smoke.md> [--site www.amazon.in|www.amazon.com] [--asins <json {category: [asin, ...]}>] [--visit <json>] [--wait <ms>] [--max-visits <n>]
// With --asins no search page is loaded: the 2nd and 3rd ASIN listed for each category are visited (the 1st may have been used for a DOM probe).
// With --visit <json {category: [asin, ...]}> no search page is loaded and exactly the listed ASINs are visited.
// A location, cookie or bot-check page is reported as blocked and is never bypassed.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from '../tests/e2e/launch.mjs';
import { reapBrowsers } from './reap-browsers.mjs';
import { ATTR_TITLE } from '../src/risk.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const oi = process.argv.indexOf('--out');
if (oi < 0 || !process.argv[oi + 1]) { console.error('live-smoke: pass --out <report path outside the repository>'); process.exit(2); }
const out = resolve(process.argv[oi + 1]);
const rel = relative(root, out);
if (!rel.startsWith('..') && !isAbsolute(rel)) { console.error('live-smoke: refuses to write inside the repository: ' + out); process.exit(2); }
const SITE = arg('--site', 'www.amazon.in');
if (!['www.amazon.in', 'www.amazon.com'].includes(SITE)) { console.error('live-smoke: --site must be www.amazon.in or www.amazon.com'); process.exit(2); }
const ASINS_FILE = arg('--asins', null);
const VISIT_FILE = arg('--visit', null);
const WAIT_MS = Number(arg('--wait', '15000'));
const MAX_VISITS = Number(arg('--max-visits', '6'));
const SEARCHES = SITE === 'www.amazon.com'
  ? [['apparel', "men's casual shirt"], ['footwear', "men's running shoes"], ['furniture', 'dining chair']]
  : [['apparel', 'men casual shirt'], ['footwear', 'men sports shoes'], ['furniture', 'dining chair']];
const results = [];
let searchLoads = 0;
let visits = 0;
const BLOCK_RX = /enter the characters you see|not a robot|robot check|captcha|click the button below to continue shopping/i;
async function pickProducts(page, query) {
  searchLoads += 1;
  await page.goto('https://' + SITE + '/s?k=' + encodeURIComponent(query), { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(4000);
  return page.evaluate(() => {
    const out = [];
    for (const box of document.querySelectorAll('[data-component-type="s-search-result"]')) {
      if (/sponsored/i.test(box.textContent || '')) continue;
      const a = box.querySelector('h2 a[href*="/dp/"], a[href*="/dp/"]');
      const m = a && /\/dp\/([A-Z0-9]{10})/.exec(a.getAttribute('href') || '');
      if (m && !out.includes(m[1])) out.push(m[1]);
      if (out.length >= 2) break;
    }
    return out;
  });
}
const blank = (category, asin, status) => ({ category, asin, status, badge: '', cards: [], consistent: [], low: [], notCheckable: [], chart: null, visible: null });
async function visit(page, category, asin) {
  visits += 1;
  const rec = blank(category, asin, 'ok');
  try {
    await page.goto('https://' + SITE + '/dp/' + asin, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(WAIT_MS);
    const blocked = await page.evaluate((src) => new RegExp(src, 'i').test(document.body ? document.body.innerText.slice(0, 2000) : ''), BLOCK_RX.source);
    if (blocked) { rec.status = 'blocked'; return rec; }
    rec.visible = await page.evaluate(() => window.__lcWatch || null);
    const info = await page.evaluate(() => {
      const host = document.querySelector('[data-listingcheck="host"]');
      if (!host) return null;
      const s = host.shadowRoot;
      const a = (n) => host.getAttribute(n);
      const card = (c) => ({ attr: c.getAttribute('data-lc-attr'), tier: c.getAttribute('data-lc-tier'), risk: c.getAttribute('data-lc-risk'), headline: (c.querySelector('p.msg') || {}).textContent || '' });
      return {
        chart: { status: a('data-lc-chart'), strategy: a('data-lc-chart-strategy'), flash: a('data-lc-chart-flash'), ms: a('data-lc-chart-ms'), systems: a('data-lc-chart-systems'), units: a('data-lc-chart-units'), sizes: a('data-lc-chart-sizes') },
        badge: s.querySelector('.pill').textContent,
        cards: [...s.querySelectorAll('.panel > .card')].map(card),
        low: [...s.querySelectorAll('details.lowrisk .card')].map(card),
        consistent: [...s.querySelectorAll('details.okgroup .card h3')].map((h) => h.textContent),
        notCheckable: [...s.querySelectorAll('details.notcheck p')].map((p) => p.textContent)
      };
    });
    if (!info) { rec.status = 'no-badge'; return rec; }
    Object.assign(rec, info);
  } catch (e) {
    rec.status = 'error: ' + String(e.message).split('\n')[0].slice(0, 100);
  }
  return rec;
}
function report() {
  const lines = ['# ListingCheck live smoke report', '', `Site: ${SITE}. Generated ${new Date().toISOString()}. Read-only: ${searchLoads} search page loads in this run, ${visits} product visits, ${WAIT_MS / 1000} s wait each. Real ASINs appear only in this file, which is outside the repository.`, ''];
  for (const r of results) {
    lines.push(`## ${r.category}: ${r.asin} (${r.status})`, '', `Badge: ${r.badge || 'none'}`, '');
    if (r.chart) {
      const c = r.chart;
      lines.push(`- Size chart: ${c.status || 'not attempted (no chart or trigger found, or not an apparel or footwear page)'}${c.strategy ? ', read by strategy ' + c.strategy : ''}${c.status ? ', flash ' + c.flash + ', ' + c.ms + ' ms' : ''}${c.systems ? ', systems ' + c.systems : ''}${c.units ? ', units ' + c.units : ''}${c.sizes && c.sizes !== '0' ? ', ' + c.sizes + ' sizes' : ''}`);
    }
    if (r.visible) lines.push(`- Visible to the user during the run: ${r.visible.visibleFrames} sampled frames with a size-chart pop-up visible (${r.visible.seen} frames with one in the page)${r.visible.names.length ? '; ' + r.visible.names.join(' | ') : ''}`);
    for (const c of [...r.cards, ...r.low].filter((x) => /^chart-|^fit-feedback$/.test(x.attr))) lines.push(`- (new in 0.3.0) [${c.risk}/${c.tier}] ${c.attr}: ${c.headline}`);
    for (const c of r.cards) lines.push(`- [${c.risk}/${c.tier}] ${c.attr}: ${c.headline}`);
    for (const c of r.low) lines.push(`- [low group ${c.tier}] ${c.attr}: ${c.headline}`);
    if (r.consistent.length) lines.push(`- Consistent: ${r.consistent.join(', ')}`);
    if (r.notCheckable.length) lines.push(`- Not checkable: ${r.notCheckable.join(' | ')}`);
    lines.push('');
  }
  // Which layers produced a verdict (a finding or a consistent result) on the real pages visited.
  const ok = results.filter((r) => r.status === 'ok');
  lines.push('## Layers that fired on real pages', '', `Pages read: ${ok.length} of ${results.length}. "Fired" = the layer compared at least two sources and gave consistent, note or inconsistent; the rest were not checkable on that page.`, '', '| Layer | Fired on | Consistent | Note | Inconsistent | Pages |', '|---|---|---|---|---|---|');
  for (const [attr, title] of Object.entries(ATTR_TITLE)) {
    const hit = []; let c = 0; let n = 0; let i = 0;
    for (const r of ok) {
      const cards = [...r.cards, ...r.low].filter((x) => x.attr === attr);
      const cons = r.consistent.includes(title);
      if (cons) { c++; hit.push(r.category); }
      for (const x of cards) { hit.push(r.category); if (x.tier === 'inconsistent') i++; else n++; }
    }
    lines.push(`| ${title} | ${hit.length} of ${ok.length} | ${c} | ${n} | ${i} | ${[...new Set(hit)].join(', ') || '-'} |`);
  }
  lines.push('');
  return lines.join('\n');
}
let b;
try {
  b = await launchWithExtension('msedge', { liveImages: true });
  const page = await b.ctx.newPage();
  // Watches the page for anything a user could see appear: a pop-up, dialog or overlay that is present and not hidden in a frame (preloaded pop-ups are excluded).
  await page.addInitScript(() => {
    const w = { visibleFrames: 0, seen: 0, names: [] };
    window.__lcWatch = w;
    // Only size-chart pop-ups count: Amazon's own menus (the navigation and cart flyouts) are not something ListingCheck opens.
    const sel = '.a-popover:not(.a-popover-preload), .a-modal-scroller, .a-popover-lgtbox, [role="dialog"], [aria-modal="true"]';
    const frame = () => {
      for (const e of document.querySelectorAll(sel)) {
        if (!e.querySelector('[id^="fit-sizechartv2-"], [id*="sizeChart" i], [id*="size-chart" i]')) continue;
        w.seen++;
        const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
        if (cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0' && r.width > 0 && r.height > 0) {
          w.visibleFrames++;
          const n = (e.id || e.className || e.tagName).toString().slice(0, 50) + ' ' + (e.textContent || '').replace(/\s+/g, ' ').slice(0, 40);
          if (w.names.length < 4 && !w.names.includes(n)) w.names.push(n);
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const listed = ASINS_FILE ? JSON.parse(readFileSync(resolve(ASINS_FILE), 'utf8')) : VISIT_FILE ? JSON.parse(readFileSync(resolve(VISIT_FILE), 'utf8')) : null;
  for (const [category, query] of listed && VISIT_FILE ? Object.keys(listed).map((k) => [k, '']) : SEARCHES) {
    let asins = [];
    if (listed) asins = VISIT_FILE ? (listed[category] || []) : (listed[category] || []).slice(1, 3);
    else {
      if (searchLoads >= 3) break;
      try { asins = await pickProducts(page, query); } catch (e) { results.push(blank(category, '-', 'search failed')); continue; }
    }
    if (!asins.length) results.push(blank(category, '-', 'no organic results found'));
    for (const asin of asins) { if (visits >= MAX_VISITS) break; results.push(await visit(page, category, asin)); }
  }
} finally {
  if (b) { try { await b.close(); } catch { /* already closed */ } }
  const reaped = reapBrowsers();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, report() + `\nBrowser processes stopped by the reaper: ${reaped.stopped}; remaining: ${reaped.remaining}.\n`);
  console.log(`live-smoke: ${results.length} results written to ${out}; reaper stopped ${reaped.stopped}, remaining ${reaped.remaining}`);
  if (reaped.remaining) process.exitCode = 1;
}
