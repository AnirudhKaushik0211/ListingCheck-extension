// Shadow DOM UI. Built with createElement and textContent only: page text is never parsed as markup.
// Adapted from ClaimCheck 0.3.1 (el, sentence, CSS, host handling, collapsed groups, wrong-flag form). Renders what the engine decided.
import { highlightParts } from './highlight.mjs';
import { makeRecord, REASONS } from './feedback-schema.mjs';
import { saveFeedback } from './feedback.mjs';
import { summarize } from './engine.mjs';
import { ATTR_TITLE, RISK_LABEL } from './risk.mjs';
import { messageOf, uncheckedText } from './message.mjs';
import { PHOTO_REASON_TEXT } from './checks/colour.mjs';

export const STRINGS = {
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
export function ncText(f) {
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
export const pillText = (s) => 'ListingCheck: ' + s.badge;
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
export function renderBadge(doc, findings, ctx) {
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
