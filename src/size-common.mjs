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
