// Splits an Amazon title into zones. Apparel titles follow Brand + Department + Style name + Colour + Size + Special size type,
// so a colour word before the department belongs to the brand or line name and is never read as the product colour.
const tzNorm = (s) => String(s || '').normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
const tzEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DEPT_RX = /(?<![a-z])(?:(?:big|little)\s+kids?'?|men'?s|women'?s|boys?'?s?|girls?'?s?|unisex|kids?'?|toddlers?'?|baby|babies|juniors?'?|maternity|men|women)(?![a-z])/i;
const SIZE_TOKEN_RX = /(?<![a-z0-9])(?:\d{2}\s?w\b|\d{2}\s?x\s?\d{2}\b|size\s+[a-z0-9]+|(?:x{1,3}-?\s?)?(?:small|medium|large)\b|x{1,3}[sl]\b|\d+(?:\.\d+)?\s?(?:uk|us|eu)\b|(?:uk|us|eu)\s?\d)/i;
// Brand or line names that contain a colour word (src/units.mjs). A safety net on top of the zone rules.
import { BRAND_GUARD } from './units.mjs';
const GUARD_RX = new RegExp('(?<![a-z])(?:' + BRAND_GUARD.map((g) => tzEsc(g).replace(/\\? /g, '\\s+')).join('|') + ')(?![a-z])', 'gi');
const DEPT_FRACTION = 0.6;
const LATE_FRACTION = 0.5;

function brandMatchLength(title, brand) {
  const tokens = String(brand || '').normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g);
  if (!tokens || !tokens.length) return 0;
  const rx = new RegExp('^[^a-z0-9]*' + tokens.map(tzEsc).join('[^a-z0-9]+') + '(?![a-z0-9])', 'i');
  const m = rx.exec(title);
  return m ? m[0].length : 0;
}
/** Replaces guard phrases by spaces of the same length, so offsets stay valid. */
export const maskGuard = (text) => String(text || '').replace(GUARD_RX, (m) => ' '.repeat(m.length));
const tzWordStart = (s, i) => { let k = Math.max(0, Math.min(i, s.length)); while (k > 0 && /\S/.test(s[k - 1])) k--; return k; };

/**
 * title: the product title. brands: brand names from the byline, Brand row and Manufacturer row (the longest one that starts the title is stripped).
 * Returns { text, brandZone, end, colour, hasDept, dept }.
 *   end: the title from the department token (or from the brand end) to the end; size and special size type are read here.
 *   colour: the only text in which a title colour is read.
 */
export function titleZones(title, brands = []) {
  const t = tzNorm(title);
  let start = 0;
  for (const b of [].concat(brands || [])) start = Math.max(start, brandMatchLength(t, tzNorm(b)));
  const rest = t.slice(start);
  const m = DEPT_RX.exec(rest);
  const deptAt = m ? start + m.index : -1;
  if (m && deptAt <= t.length * DEPT_FRACTION) {
    return { text: t, brandZone: t.slice(0, deptAt), end: t.slice(deptAt), colour: t.slice(deptAt + m[0].length), hasDept: true, dept: m[0] };
  }
  let from = Math.max(0, Math.floor(rest.length * LATE_FRACTION));
  const size = SIZE_TOKEN_RX.exec(rest);
  if (size) from = Math.min(from, Math.max(0, size.index - 30));
  return { text: t, brandZone: t.slice(0, start), end: rest, colour: rest.slice(tzWordStart(rest, from)), hasDept: false, dept: '' };
}
/** The part of the colour zone that names the colour: the first comma, dash or pipe segment holding a colour word, cut at "for"/"with" and without brackets. */
export function colourSegments(colourZone) {
  const z = maskGuard(colourZone).replace(/\([^)]*\)/g, ' ');
  return z.split(/\s*(?:,|;|\||\s[-\u2013\u2014]\s)\s*/).map((s) => {
    const cut = /\s(?:for|with)\s/i.exec(s);
    return (cut ? s.slice(0, cut.index) : s).trim();
  }).filter(Boolean);
}
