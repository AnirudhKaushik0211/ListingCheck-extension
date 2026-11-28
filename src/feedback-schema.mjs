// Feedback record schema (listingcheck-feedback/1). Records are built from in-memory state, never read back from the page DOM.
export const KEY_PREFIX = 'fb:';
export const MAX_RECORDS = 500;
export const EXPORT_SCHEMA = 'listingcheck-feedback/1';
export const REASONS = {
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
export function makeRecord(state, form, info) {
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
export function validateRecord(obj) {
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
