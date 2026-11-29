// Gender and age group: Department and gender rows, breadcrumb, title and bullets.
import { rd, decide, toFinding, SRC } from '../finding.mjs';
import { hits } from '../clauses.mjs';

const GENDER_RULE = { id: 'gender-age', title: 'Gender and age group', text: 'Reads the group (men, women, unisex, boys, girls, kids, baby) from the Department and gender rows, the breadcrumb, the title and the bullets. Men against women, or an adult group against a child group, is an apparent inconsistency. Unisex against a single group is a note, and so is baby against kids. "Gift for her" style wording is ignored. In bullets and descriptions only "for <group>" and "<group>\'s <noun>" count.' };

const WORD_CLASS = {
  men: 'men', mens: 'men', man: 'men', male: 'men', gent: 'men', gents: 'men', gentleman: 'men', gentlemen: 'men',
  women: 'women', womens: 'women', woman: 'women', ladies: 'women', lady: 'women', female: 'women',
  unisex: 'unisex', boy: 'boys', boys: 'boys', girl: 'girls', girls: 'girls',
  kid: 'kids', kids: 'kids', children: 'kids', child: 'kids', toddler: 'kids', toddlers: 'kids',
  baby: 'baby', babies: 'baby', infant: 'baby', infants: 'baby', newborn: 'baby'
};
const GW = String.raw`men|mens|man|male|gents?|gentlemen|women|womens|woman|ladies|lady|female|unisex|boys?|girls?|kids?|children|child|toddlers?|babies|baby|infants?|newborn`;
const ANY_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})(?:'s)?(?![a-z])`, 'gi');
const GENDER_PHRASE_RX = new RegExp(String.raw`(?<![a-z'])gender[ -]neutral(?![a-z])`, 'gi');
const FOR_RX = new RegExp(String.raw`(?<![a-z])for\s+(?:all\s+|the\s+)?((?:${GW})(?:'s)?(?:\s*(?:,|and|&)\s*(?:${GW})(?:'s)?)*)(?![a-z])`, 'i');
// The whole next word is part of the match, so the phrase shown reads "women's workwear", not "women's w".
const POSS_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})'s?\s+[a-z][a-z-]*(?![a-z])`, 'i');
const BOTH_RX = new RegExp(String.raw`(?<![a-z'])(?:${GW})(?:'s)?(?![a-z])`, 'gi');
const classOfWord = (w) => WORD_CLASS[String(w).toLowerCase().replace(/'s$/, '').replace(/'$/, '')] || null;
/** The group named by a text, or null. Both men and women, or both boys and girls, merge. */
export function genderOf(text) {
  const set = new Set();
  const t = String(text || '');
  for (const m of t.matchAll(BOTH_RX)) { const c = classOfWord(m[0]); if (c) set.add(c); }
  if (GENDER_PHRASE_RX.test(t)) set.add('unisex');
  GENDER_PHRASE_RX.lastIndex = 0;
  if (!set.size) return null;
  if (set.has('men') && set.has('women')) { set.delete('men'); set.delete('women'); set.add('unisex'); }
  if (set.has('boys') && set.has('girls')) { set.delete('boys'); set.delete('girls'); set.add('kids'); }
  if (set.has('unisex') && set.has('kids')) set.delete('unisex');
  return [...set][0];
}
const GENDER_ROW_RX = /^(?:department|target gender|gender|target audience|age group|age range(?: \(description\))?)$/i;
const CRUMB_RX = new RegExp(String.raw`^(?:${GW})(?:'s?)?(?:\s|$|&)`, 'i');
function genderReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(GENDER_ROW_RX)) {
    const g = genderOf(row.value);
    if (g) out.push(rd('gender-age', g, row.value, row.source, { explicit: true }));
  }
  for (const seg of ctx.facts.breadcrumb || []) {
    if (!CRUMB_RX.test(seg.trim())) continue;
    const g = genderOf(seg);
    if (g) { out.push(rd('gender-age', g, seg, SRC.breadcrumb, { explicit: true })); break; }
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      if (f.source.id === 'title') {
        const g = genderOf(clause);
        const m = g && /[\s\S]*/.exec(clause);
        if (g && m) {
          const first = [...clause.matchAll(ANY_RX)][0];
          out.push(rd('gender-age', g, first ? first[0] : g, f.source, { explicit: true }));
        }
        continue;
      }
      for (const rx of [FOR_RX, POSS_RX]) {
        for (const h of hits(clause, rx)) {
          const g = genderOf(h.m[0]);
          if (g) { const r = rd('gender-age', g, h.raw, f.source, { explicit: true }); r.clause = clause; out.push(r); }
        }
      }
    }
  }
  return out;
}
function genderRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x === y) return 'same';
  const k = [x, y].sort().join('~');
  if (k === 'boys~kids' || k === 'girls~kids') return 'compatible';
  if (x === 'unisex' || y === 'unisex') return 'adjacent';
  if (k === 'baby~kids' || k === 'baby~boys' || k === 'baby~girls') return 'adjacent';
  return 'conflict';
}
export const CHECK_GENDER = {
  id: 'gender-age', attr: 'gender-age', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    return toFinding('gender-age', decide(genderReadings(ctx), genderRelation), GENDER_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; unisex wording sits alongside a single group.` });
  }
};
