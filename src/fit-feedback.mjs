// Reads Amazon's own customer fit summary (0.3.0). Individual reviews, questions and answers are never read.
// Three places, in this order: the fit histogram ("Runs small 62%"), the "Fit to Size Sentiment" details row, and the fit sentence of the "Customers say" summary.
// The result is customer feedback, not a statement by the listing.
import { textOf, clip } from './text.mjs';

const FB_REVIEW_SEL = '[data-hook="review"], [data-hook="review-body"], [data-hook="review-collapsed"], .review, [id^="customer_review"], #cm_cr-review_list, #cm-cr-dp-review-list';
const FB_DEG = String.raw`(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|somewhat\s+|very\s+|quite\s+|too\s+)?`;
const FB_SMALL = new RegExp(String.raw`(?<![a-z])(?:runs?|ran|running|fits?|fitting|sizes?\s+run)\s+${FB_DEG}(?:small|smaller|tight|snug|narrow)(?![a-z])`, 'i');
const FB_LARGE = new RegExp(String.raw`(?<![a-z])(?:runs?|ran|running|fits?|fitting|sizes?\s+run)\s+${FB_DEG}(?:large|larger|big|bigger|loose|roomy|wide)(?![a-z])`, 'i');
const FB_TRUE = /(?<![a-z])(?:true\s+to\s+size|fits?\s+(?:as\s+expected|true|perfectly)|as\s+expected)(?![a-z])/i;
const FB_NOT_TRUE = /(?<![a-z])(?:not|isn't|aren't|doesn't|don't|never)\s+(?:\w+\s+){0,2}true\s+to\s+size/i;
const FB_HEDGE = /(?<![a-z])(?:some|others|mixed|while|however|although|but)(?![a-z])/i;
/** 'small', 'large' or 'true' when the text states exactly one direction, else null. */
export function fitDirectionOf(text) {
  const t = String(text || '');
  if (FB_NOT_TRUE.test(t)) return null;
  const hits = [];
  if (FB_SMALL.test(t)) hits.push('small');
  if (FB_LARGE.test(t)) hits.push('large');
  if (FB_TRUE.test(t)) hits.push('true');
  return hits.length === 1 ? hits[0] : null;
}
const fbPercent = (text) => { const m = /(\d{1,3})\s?%/.exec(String(text || '')); return m && Number(m[1]) <= 100 ? Number(m[1]) : null; };
const FB_LABEL = String.raw`runs?\s+${FB_DEG}(?:small|large|big)|true\s+to\s+size|fits?\s+as\s+expected`;
const FB_SHARE_AFTER = new RegExp(String.raw`(${FB_LABEL})[^0-9%a-z]{0,12}(\d{1,3})\s?%`, 'gi');
const FB_SHARE_BEFORE = new RegExp(String.raw`(\d{1,3})\s?%[^0-9a-z]{0,8}(?:of\s+customers\s+)?(?:say\s+)?(?:it\s+)?(${FB_LABEL})`, 'gi');
const fbClass = (label) => { const l = label.toLowerCase(); return /small/.test(l) ? 'small' : /large|big/.test(l) ? 'large' : 'true'; };
function readHistogram(doc) {
  const all = doc.body ? doc.body.textContent || '' : '';
  if (!all.includes('%') || !(new RegExp(FB_SHARE_AFTER.source, 'i').test(all) || new RegExp(FB_SHARE_BEFORE.source, 'i').test(all))) return null;
  const shares = {};
  let text = '';
  const rx = /runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+)?(?:small|large|big)|true\s+to\s+size|fits?\s+as\s+expected/i;
  for (const el of doc.querySelectorAll('div, span, li, tr, td, p')) {
    if (el.children.length > 14 || el.closest(FB_REVIEW_SEL)) continue;
    const t = textOf(el, 300).replace(/\s+/g, ' ');
    if (t.length > 220 || !t.includes('%') || !rx.test(t)) continue;
    const local = {};
    for (const m of t.matchAll(FB_SHARE_AFTER)) local[fbClass(m[1])] = Number(m[2]);
    // "62% say it runs small" (number first) is read only when no label is followed by its number, so "Runs small 62% True to size 30%" is not misread.
    if (!Object.keys(local).length) for (const m of t.matchAll(FB_SHARE_BEFORE)) local[fbClass(m[2])] = Number(m[1]);
    for (const [k, v] of Object.entries(local)) if (v <= 100 && !(k in shares)) { shares[k] = v; text = text || t; }
  }
  if (!Object.keys(shares).length) return null;
  const top = Object.entries(shares).sort((a, b) => b[1] - a[1])[0];
  const total = Object.values(shares).reduce((n, v) => n + v, 0);
  // With every outcome listed the top one must carry at least 40 %; a lone stated share is taken as stated.
  if (Object.keys(shares).length > 1 && (top[1] < 40 || top[1] * 2 < total * 0.8)) return { direction: 'mixed', percent: top[1], shares, source: 'histogram', text: clip(text, 160) };
  return { direction: top[0], percent: top[1], shares, source: 'histogram', text: clip(text, 160) };
}
const FB_ROW_LABEL = /^\s*(?:fit\s+to\s+size(?:\s+sentiment)?|fit\s+sentiment|customer\s+fit(?:\s+feedback)?)\s*:?\s*$/i;
function readSentimentRow(doc) {
  for (const tr of doc.querySelectorAll('tr')) {
    const cells = tr.querySelectorAll('th, td');
    if (cells.length < 2 || !FB_ROW_LABEL.test(textOf(cells[0], 100))) continue;
    const value = textOf(cells[1], 200).replace(/\s+/g, ' ').trim();
    const dir = fitDirectionOf(value);
    if (dir) return { direction: dir, percent: fbPercent(value), shares: null, source: 'row', text: clip(value, 160) };
    if (value) return { direction: 'mixed', percent: null, shares: null, source: 'row', text: clip(value, 160) };
  }
  for (const li of doc.querySelectorAll('#detailBullets_feature_div li, #productFactsDesktopExpander li')) {
    const t = textOf(li, 300).replace(/\s+/g, ' ');
    const i = t.indexOf(':');
    if (i > 0 && FB_ROW_LABEL.test(t.slice(0, i))) {
      const dir = fitDirectionOf(t.slice(i + 1));
      if (dir) return { direction: dir, percent: fbPercent(t), shares: null, source: 'row', text: clip(t.slice(i + 1).trim(), 160) };
    }
  }
  return null;
}
const FB_ASPECT_HEAD = /customers?\s+mention\s+(?:fit|sizing|size)(?![a-z])/i;
function readSummarySentence(doc) {
  for (const panel of doc.querySelectorAll('[id^="rh_controls_aspect_"]')) {
    if (!FB_ASPECT_HEAD.test(textOf(panel, 400).slice(0, 400))) continue;
    for (const span of panel.querySelectorAll('span')) {
      if (span.children.length > 3) continue;
      const t = textOf(span, 600).replace(/\s+/g, ' ');
      if (t.length < 30 || t.length > 500 || !/^customers?\b/i.test(t) || FB_ASPECT_HEAD.test(t)) continue;
      const hedged = FB_HEDGE.test(t);
      const dir = fitDirectionOf(t);
      if (dir && !hedged) return { direction: dir, percent: fbPercent(t), shares: null, source: 'summary', text: clip(t, 160) };
      return { direction: hedged ? 'mixed' : 'unclear', percent: null, shares: null, source: 'summary', text: clip(t, 160) };
    }
  }
  return null;
}
/** null when the page shows no customer fit feedback; otherwise { direction: 'small' | 'large' | 'true' | 'mixed' | 'unclear', percent, shares, source, text }. */
export function readFitFeedback(doc) {
  return readHistogram(doc) || readSentimentRow(doc) || readSummarySentence(doc);
}
