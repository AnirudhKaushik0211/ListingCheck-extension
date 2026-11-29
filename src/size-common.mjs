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
export function usSizeWord(text) {
  const m = WORD_SIZE_RX.exec(String(text || '').trim());
  if (!m) return null;
  const w = m[3].toLowerCase();
  if (m[1]) return w === 'large' ? m[1] + 'XL' : w === 'small' && m[1] === '2' ? 'XXS' : null;
  const n = m[2] ? (m[2].toLowerCase() === 'extra' ? 1 : m[2].length) : 0;
  if (w === 'medium') return n ? null : 'M';
  if (w === 'small') return ['S', 'XS', 'XXS'][n] || null;
  return ['L', 'XL', '2XL', '3XL'][n];
}
export const SIZE_SYSTEMS = ['uk', 'us', 'eu', 'ind'];
const sysName = (s) => {
  const t = String(s).toLowerCase();
  if (t.startsWith('uk')) return 'uk';
  if (t === 'eur' || t === 'eu') return 'eu';
  return t === 'us' ? 'us' : 'ind';
};
export const normAlpha = (a) => {
  const t = String(a).toUpperCase().replace(/\s+/g, ' ');
  if (t === 'XXL') return '2XL';
  if (t === 'XXXL') return '3XL';
  if (t === 'FREESIZE') return 'FREE SIZE';
  if (t === 'ONESIZE') return 'ONE SIZE';
  return t;
};
/** { system, number, alpha, raw } or null. system is null for a bare number or an alpha size. */
export function parseSize(text) {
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
export function compositeOf(text) {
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
export function compositeMissing(offered, chartLabels, chartText, orientation = 'rows', inseamValues = []) {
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
export function compositeWhy(missing) {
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
export function quoteFew(labels) {
  const q = labels.slice(0, 3).map((l) => "'" + l + "'").join(', ');
  return labels.length > 3 ? q + ' (+' + (labels.length - 3) + ' more)' : q;
}
/** True when most offered sizes are waist x inseam labels. */
export const mostlyComposite = (offered) => offered.length > 0 && offered.filter((o) => compositeOf(o)).length * 2 >= offered.length;
/** Comparable key of a size label ("XXL" and "2XL" are the same key). */
export function sizeKey(text) {
  const s = parseSize(text);
  if (!s) return null;
  if (s.alpha) return s.alpha;
  return (s.system ? s.system + ' ' : '') + s.number;
}
const ALPHA_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];
export const alphaIndex = (a) => ALPHA_ORDER.indexOf(a);
/** Apparel sizes beyond the usual range: alpha 3XL and above, or a bare number of 40 and above. */
export function isLarge(size) {
  if (!size) return false;
  if (size.alpha) return alphaIndex(size.alpha) >= alphaIndex('3XL');
  return size.system === null && size.number != null && size.number >= 40;
}
/** All system-tagged sizes named in a text: [{ system, number, raw }]. */
export function systemSizesIn(text) {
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
export function conversionPairs(allClauses) {
  const pairs = new Set();
  for (const c of allClauses) {
    const systems = [...new Set(systemSizesIn(c).map((x) => x.system))];
    for (const a of systems) for (const b of systems) if (a < b) pairs.add(a + '|' + b);
  }
  return pairs;
}
