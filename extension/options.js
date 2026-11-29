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

// ---- options ----
// Options page logic: list saved feedback, delete, export as JSON, and the one setting. Everything stays in chrome.storage.local.
// Adapted from ClaimCheck 0.3.2.

function buildExport(records, unreadable, info, now = new Date()) {
  return { schema: EXPORT_SCHEMA, exportedAt: now.toISOString(), extensionVersion: info.version, records, unreadable };
}
function splitStored(all) {
  const records = [];
  const unreadable = [];
  for (const [key, value] of Object.entries(all || {})) {
    if (!key.startsWith(KEY_PREFIX)) continue;
    const v = validateRecord(value);
    if (v) records.push({ key, value: v }); else unreadable.push({ key, value });
  }
  records.sort((a, b) => (a.value.ts < b.value.ts ? 1 : -1));
  return { records, unreadable };
}
function initOptions(info) {
  const doc = document;
  const $ = (id) => doc.getElementById(id);
  const area = () => (globalThis.chrome && chrome.storage && chrome.storage.local) || null;
  let state = { records: [], unreadable: [] };
  const setMsg = (text) => { $('message').textContent = text || ''; };
  function render() {
    const body = $('rows');
    body.replaceChildren();
    for (const { key, value } of state.records) {
      const tr = doc.createElement('tr');
      const cells = [value.ts.slice(0, 10), value.asin, value.attr, value.tier, value.risk, REASONS[value.reason], value.note];
      for (const c of cells) { const td = doc.createElement('td'); td.textContent = c; tr.appendChild(td); }
      const td = doc.createElement('td');
      const del = doc.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', async () => {
        try { await area().remove(key); await load(); } catch (e) { console.warn('[ListingCheck] delete failed:', e && e.name); setMsg('Could not delete this record.'); }
      });
      td.appendChild(del);
      tr.appendChild(td);
      body.appendChild(tr);
    }
    const n = state.records.length;
    $('empty').hidden = n > 0;
    $('table').hidden = n === 0;
    $('export').disabled = n === 0 && state.unreadable.length === 0;
    $('clear').disabled = n === 0 && state.unreadable.length === 0;
    $('skipped').textContent = state.unreadable.length ? `${state.unreadable.length} unreadable records were skipped (they are included in the export).` : '';
  }
  async function load() {
    $('retry').hidden = true;
    try {
      const a = area();
      if (!a) throw new Error('storage-unavailable');
      state = splitStored(await a.get(null));
      setMsg('');
      render();
    } catch (e) {
      console.warn('[ListingCheck] read failed:', e && e.name);
      state = { records: [], unreadable: [] };
      render();
      $('export').disabled = true;
      $('clear').disabled = true;
      $('empty').hidden = true;
      setMsg('Could not read stored feedback');
      $('retry').hidden = false;
    }
  }
  function download() {
    const data = buildExport(state.records.map((r) => r.value), state.unreadable.map((u) => u.value), info);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = `listingcheck-feedback-${data.exportedAt.slice(0, 10)}.json`;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  // Two settings, both default on: photoColour (the main photo colour check) and readCharts (automatic size-chart reading).
  for (const key of ['photoColour', 'readCharts']) {
    const box = $(key);
    if (!box) continue;
    const a = area();
    const read = async () => { try { return ((await a.get('settings')).settings) || {}; } catch (e) { return {}; } };
    if (a) a.get('settings').then((s) => { box.checked = ((s && s.settings) || {})[key] !== false; }, (e) => console.warn('[ListingCheck] settings not read:', e && e.name));
    box.addEventListener('change', async () => {
      try { await area().set({ settings: { ...(await read()), [key]: box.checked } }); setMsg(''); } catch (e) { setMsg('Could not save the setting.'); }
    });
  }
  $('export').addEventListener('click', download);
  $('retry').addEventListener('click', load);
  $('clear').addEventListener('click', async () => {
    if (!confirm('Delete all saved feedback from this browser?')) return;
    try { await area().remove([...state.records, ...state.unreadable].map((r) => r.key)); await load(); } catch (e) { setMsg('Could not delete.'); }
  });
  return load();
}

initOptions(BUILD_INFO);
})();
