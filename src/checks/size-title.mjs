// Selected size against the item's own title (0.3.2). The size in the selector must be the size named by the item title of the selected
// child ASIN (as it reads in the cart) and by a Size row. The page title comes from the parent ASIN and describes the whole family, so it is not used.
// Labels are normalised cosmetically only (XL = X-Large, XXL = 2XL, 32W x 30L); sizes are never converted between systems.
import { directFinding, uncheckedFinding } from '../finding.mjs';
import { parseSize, usSizeWord, normAlpha } from '../size-common.mjs';
import { titleZones } from '../title-zones.mjs';

const SIZE_TITLE_RULE = { id: 'size-title', title: 'Selected size against the title', text: 'Reads the size in the size selector and compares it with the item title of the selected child ASIN (as it reads in the cart: from the variation data of the page, an Item name row or the per-variant document title) and with a Size row. The page title comes from the parent ASIN and is not used, because it describes the whole family; without an item title or Size row there is no finding. A different size in the same system, or a size in another system, is an apparent inconsistency: sizes are not converted, because buyers cannot see that equivalence. Labels match when they differ only in spelling (XL = X-Large, XXL = 2XL). A title that names a range or several sizes ("Sizes 6-12", "S-XXL", "US 8 or 9") lists the range and gives no finding. A title with no size gives no finding.' };
const ST_SYS = String.raw`(?:uk|us|eu|eur|ind|india)`;
const ST_NUM = String.raw`\d{1,2}(?:\.\d)?`;
const ST_ALPHA = String.raw`(?:[2-5]x[ -]?large|x{1,3}[ -]?(?:small|large)|extra[ -](?:small|large)|small|medium|large|xxs|xs|xxxl|xxl|[2-5]xl|xl)`;
const ST_WAIST_RX = /(?<![\d])(\d{2})\s?w\s?x\s?(\d{2})\s?l(?![a-z])/gi;
const ST_TOKEN_RX = new RegExp(String.raw`(?<![a-z\d])(?:${ST_SYS}[ :-]*${ST_NUM}(?![\d])|${ST_NUM}[ ]?${ST_SYS}(?![a-z])|size[ :]+${ST_NUM}(?![\d]))(?![a-z])`, 'gi');
// A letter size counts only as a whole comma or dash segment ("..., Indigo, Medium" or "Size M"), so "Large Logo Tee" is not a size.
const ST_ALPHA_SEG_RX = new RegExp(String.raw`^(?:size[ :]+)?(?:${ST_ALPHA}|[sml])(?:\s+(?:regular|tall|petite|plus|short|long|big\s*(?:&|and)\s*tall))?$`, 'i');
// "Sizes 6-12", "S-XXL", "Small to Large", "US 8 or 9", "8/9": a range of sizes.
const ST_RANGE_RX = new RegExp(String.raw`\bsizes\b|(?<![a-z\d])(?:${ST_NUM}|${ST_ALPHA}|[sml])\s*(?:-|\u2013|to|or|/|&)\s*(?:${ST_SYS}\s*)?(?:${ST_NUM}|${ST_ALPHA}|[sml])(?![a-z\d])`, 'i');
const ST_LABEL = { selector: 'Size selector', cart: 'Item title (cart)' };
const ST_ROW_RX = /^size$/i;

/** One size as a comparable value: { kind: 'waist'|'alpha'|'num', key, system, raw }, or null. */
export function sizeValueOf(text, market) {
  const raw = String(text || '').trim();
  const w = /(\d{2})\s?w\s?x\s?(\d{2})\s?l/i.exec(raw);
  if (w) return { kind: 'waist', key: `${w[1]}Wx${w[2]}L`, system: null, raw };
  const word = usSizeWord(raw.replace(/^size\s*[:\-]?\s*/i, ''));
  if (word) return { kind: 'alpha', key: word, system: null, raw };
  const p = parseSize(raw);
  if (!p) return null;
  if (p.alpha) return { kind: 'alpha', key: normAlpha(p.alpha), system: null, raw };
  const system = p.system ? (p.system === 'ind' ? 'uk' : p.system) : (market === 'com' ? 'us' : null);
  return { kind: 'num', key: String(p.number), system, raw };
}
/** Sizes named in a title zone: { sizes: [value], range: boolean }. */
export function titleSizes(text, market) {
  const t = String(text || '').normalize('NFKC');
  const out = [];
  for (const m of t.matchAll(ST_WAIST_RX)) out.push(sizeValueOf(m[0], market));
  const rest = t.replace(ST_WAIST_RX, ' ');
  for (const m of rest.matchAll(ST_TOKEN_RX)) { const v = sizeValueOf(m[0], market); if (v) out.push(v); }
  for (const seg of rest.split(/\s*(?:,|;|\||\s[-\u2013\u2014]\s)\s*/)) {
    const s = seg.trim().replace(/\s+(?:regular|tall|petite|plus|short|long|big\s*(?:&|and)\s*tall)$/i, '');
    if (ST_ALPHA_SEG_RX.test(seg.trim())) { const v = sizeValueOf(s.replace(/^size[ :]+/i, ''), market); if (v) out.push(v); }
  }
  const sizes = out.filter(Boolean);
  const distinct = new Set(sizes.map((s) => s.kind + ':' + (s.system || '') + ':' + s.key));
  return { sizes, range: ST_RANGE_RX.test(rest) || distinct.size > 1 };
}
function relate(sel, t) {
  if (sel.kind !== t.kind) return 'conflict';
  if (sel.kind === 'num' && sel.system && t.system && sel.system !== t.system) return 'conflict';
  return sel.key === t.key ? 'same' : 'conflict';
}
export const CHECK_SIZE_TITLE = {
  id: 'size-title', attr: 'size-title', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const selText = ctx.selected('size_name');
    const sel = selText ? sizeValueOf(selText, facts.market) : null;
    if (!sel) return uncheckedFinding('size-title', selText ? 'no-data' : 'one-source', SIZE_TITLE_RULE);
    const sources = [];
    if (facts.childTitle) sources.push({ label: ST_LABEL.cart, text: titleZones(facts.childTitle, facts.brands).end });
    for (const row of ctx.rowsLike(ST_ROW_RX)) sources.push({ label: row.source.label, text: row.value, row: true });
    const evSel = { sourceLabel: ST_LABEL.selector, level: 'variant', kind: 'selector', text: selText, value: sel.key };
    let agree = null;
    for (const s of sources) {
      const found = s.row ? { sizes: [sizeValueOf(s.text, facts.market)].filter(Boolean), range: ST_RANGE_RX.test(s.text) } : titleSizes(s.text, facts.market);
      if (!found.sizes.length || found.range) continue;
      const t = found.sizes[0];
      const ev = [evSel, { sourceLabel: s.label, level: 'variant', kind: s.row ? 'details' : 'title', text: t.raw, value: t.key }];
      if (relate(sel, t) === 'conflict') {
        return directFinding('size-title', 'inconsistent', `Apparent inconsistency: ${ST_LABEL.selector} says '${selText}', ${s.label} says '${t.raw}'.`, ev, SIZE_TITLE_RULE, { say: { a: { v: selText, src: ST_LABEL.selector }, b: { v: t.raw, src: s.label } } });
      }
      agree = agree || { s, ev };
    }
    if (agree) return directFinding('size-title', 'consistent', `Consistent: ${ST_LABEL.selector} and ${agree.s.label} agree on size.`, agree.ev, SIZE_TITLE_RULE);
    return uncheckedFinding('size-title', 'one-source', SIZE_TITLE_RULE);
  }
};
