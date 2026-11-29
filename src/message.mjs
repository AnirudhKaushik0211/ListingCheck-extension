// The words the user sees for a finding (owner-approved format, 0.3.0). One place builds every card message:
//   headline  "Listing says '<A>' (<source A>) — but '<B>' (<source B>)."  or  "... — but <plain clause>."
//   why       one plain line on why it matters for returns
//   caveat    at most one specific caveat, only when relevant
// Consistent: "✓ <Attribute>: consistent across <sources>."   Not checkable: "Can't check <attribute> — <reason>."
// Checks supply the parts in finding.say = { lead?, a: { v, src }, b?: { v, src }, but?, text?, ok? }; without it the first two evidence items are used.
import { ATTR_TITLE } from './risk.mjs';

const MSG_DASH = '\u2014';
export const MSG_WHY = {
  'fit-class': 'Buyers may pick the wrong fit.',
  'size-type': 'Buyers may pick the wrong size range.',
  'size-system': 'Buyers may pick the wrong size.',
  'size-title': 'Buyers may receive a different size from the one they selected.',
  'size-advice': 'Buyers may pick the wrong size.',
  'size-chart': 'Buyers may pick a size the chart does not describe.',
  'chart-coverage': 'Buyers may pick a size the chart does not describe.',
  'chart-system': 'Buyers can\'t tell which chart row fits them.',
  'chart-special': 'Buyers may measure against the wrong size range.',
  'chart-units': 'Buyers may compare measurements in different units.',
  'fit-feedback': 'Buyers may pick the wrong size.',
  'gender-age': 'Buyers may order for the wrong person or size scale.',
  dimensions: 'The item may not fit the space or seat as many people as expected.',
  'product-class': 'Buyers may receive a different kind of product.',
  electrical: 'The item may not work with the buyer\'s power supply.',
  colour: 'Buyers may receive a colour they did not expect.',
  material: 'Buyers may receive a different material than they expected.',
  pack: 'Buyers may receive more or fewer items than they expected.',
  compat: 'The accessory may not fit the buyer\'s device.',
  care: 'Buyers may care for the item the wrong way.',
  warranty: 'Buyers may expect a different warranty.',
  pattern: 'Buyers may receive a different pattern than they expected.',
  sleeve: 'Buyers may receive a different sleeve length than they expected.',
  closure: 'Buyers may receive a different closure than they expected.',
  assembly: 'Buyers may not expect to assemble the item.'
};
export const MSG_CAVEAT = {
  customers: 'From customer reviews, not the listing.',
  photo: 'Read from the main photo; lighting can shift colours.',
  weak: 'Description and A+ text may cover other variants.',
  partial: 'Some chart sizes may be out of stock.',
  unitCount: 'Unit Count often counts the pieces in a set, not the packs sold.'
};
const msgClip = (s, n = 70) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '\u2026' : t; };
const msgPart = (p) => (p.src ? `'${msgClip(p.v)}' (${p.src})` : `'${msgClip(p.v)}'`);
const msgEnd = (s) => (/[.!?]$/.test(s) ? s : s + '.');
const MSG_WEAK_SOURCES = /^(?:Description|A\+ content)$/;
function msgCaveatOf(f) {
  if (f.attr === 'fit-feedback') return MSG_CAVEAT.customers;
  if (f.check === 'photo-colour' || (f.cautions || []).includes('photo-variant')) return MSG_CAVEAT.photo;
  if ((f.cautions || []).includes('variant-description')) return MSG_CAVEAT.weak;
  const ev = (f.evidence || []).slice(0, 2);
  if (ev.length && ev.some((e) => MSG_WEAK_SOURCES.test(e.sourceLabel)) && f.tier !== 'consistent') return MSG_CAVEAT.weak;
  if ((f.cautions || []).includes('size-chart-partial')) return MSG_CAVEAT.partial;
  if ((f.cautions || []).includes('unit-count')) return MSG_CAVEAT.unitCount;
  return '';
}
const msgSourcesOf = (f) => [...new Set((f.evidence || []).map((e) => e.sourceLabel).filter(Boolean))];
const msgList = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
/** { headline, why, caveat } for a finding of tier inconsistent, note or consistent. */
export function messageOf(f) {
  const title = ATTR_TITLE[f.attr] || f.attr;
  const say = f.say || null;
  if (f.tier === 'consistent') {
    if (say && say.ok) return { headline: `\u2713 ${title}: ${msgEnd(say.ok)}`, why: '', caveat: '' };
    const src = msgSourcesOf(f);
    return { headline: src.length >= 2 ? `\u2713 ${title}: consistent across ${msgList(src)}.` : `\u2713 ${title}: consistent${src.length ? ' (' + src[0] + ')' : ''}.`, why: '', caveat: '' };
  }
  let headline;
  if (say && say.text) headline = msgEnd(say.text);
  else {
    const ev = f.evidence || [];
    const a = (say && say.a) || (ev[0] && { v: ev[0].text, src: ev[0].sourceLabel });
    const b = (say && say.b) || (!(say && say.but) && ev[1] && { v: ev[1].text, src: ev[1].sourceLabel });
    const lead = (say && say.lead) || 'Listing says';
    if (a && b) headline = `${lead} ${msgPart(a)} ${MSG_DASH} but ${msgPart(b)}.`;
    else if (a && say && say.but) headline = `${lead} ${msgPart(a)} ${MSG_DASH} but ${msgEnd(say.but)}`;
    else headline = msgEnd(String(f.headline || '').replace(/^(?:Apparent inconsistency(?: \([a-z]+\))?|Note):\s*/, ''));
  }
  return { headline, why: MSG_WHY[f.attr] || '', caveat: msgCaveatOf(f) };
}
/** "Can't check <attribute> — <reason>." */
export function uncheckedText(f, reasonText) {
  const title = (ATTR_TITLE[f.attr] || f.attr).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  return `Can't check ${title} ${MSG_DASH} ${msgEnd(reasonText)}`;
}
