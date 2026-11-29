// Colour: the stated colour name across swatch, row, title and bullets, plus the local main-photo colour. One finding for the attribute.
import { rd, decide, toFinding, directFinding, variantSource, SRC, clampPhoto, TIER_RANK } from '../finding.mjs';
import { blockedBefore } from '../clauses.mjs';
import { colourMentions, NAME_ADJ, PHOTO_ADJ } from '../colour-families.mjs';
import { headPhrase } from '../lexicon-class.mjs';
import { colourSegments } from '../title-zones.mjs';

const COLOUR_RULE = { id: 'colour', title: 'Colour name and main photo', text: 'Maps colour names to families (navy, blue and cobalt are blue; maroon, wine and burgundy are red). Compares the selected swatch, the Colour row, the title and bullets that say "colour:". Different families are an apparent inconsistency between structured sources and the title; neighbouring families, multi-colour against one colour, and bullet-only mentions are notes. The main photo is analysed on the device: near-white background and skin tones are removed, the rest is clustered, and a note appears only when the stated family and its neighbours are all absent from the top clusters (each above 15%). The photo never produces an inconsistency on its own.' };

const COLOUR_ROW_RX = /^colou?r(?:\s*name)?$/i;
const COLOUR_CLAUSE_RX = /\b(?:colou?rs?|shades?|hue|dyed)\b/i;
// Brackets such as '(No Stretch)' qualify a colour name; they are ignored unless nothing else names a colour.
function familiesOf(text, structured) {
  let ms = colourMentions(String(text || '').replace(/\([^)]*\)/g, ' '), structured);
  if (!ms.length) ms = colourMentions(text, structured);
  return { set: [...new Set(ms.map((m) => m.family))], raw: ms.map((m) => m.raw).join('/') };
}
function nameReadings(ctx) {
  const out = [];
  const sw = ctx.selected('color_name');
  if (sw) { const f = familiesOf(sw, true); if (f.set.length) out.push(rd('colour', f.set, sw, variantSource('color_name'), { structured: true })); }
  for (const row of ctx.rowsLike(COLOUR_ROW_RX)) {
    const f = familiesOf(row.value, true);
    if (f.set.length) out.push(rd('colour', f.set, row.value, row.source, { structured: true }));
  }
  // The title colour is read only in the colour zone: after the department and style words, never in the brand or line name.
  const titleZoneSources = [];
  if (ctx.facts.titleText && ctx.zones) titleZoneSources.push([ctx.zones, SRC.title]);
  // The item title of the selected child ASIN (as in the cart) is read the same way; it is the source for the selected colour (0.3.2).
  if (ctx.cart) titleZoneSources.push([ctx.cart.zones, SRC.cart]);
  for (const [zones, source] of titleZoneSources) {
    for (const seg of colourSegments(zones.colour)) {
      const f = familiesOf(seg, false);
      if (f.set.length) {
        const r = rd('colour', f.set, f.raw, source, { structured: false });
        // 'Black/Navy' in the title is a collective mention: it supports either colour and is not a claim of one.
        if (f.set.length > 1 && !f.set.includes('multi')) r.collective = f.set;
        out.push(r); break;
      }
    }
  }
  const bullets = ctx.freeSource('bullets');
  if (bullets) {
    for (const clause of bullets.ok) {
      // The value runs to the end of the clause so that 'Colour: red, green or white' is read as one range mention.
      const strong = /colou?r\s*[:\-]\s*([^.;|]{1,60})/i.exec(clause);
      if (strong) {
        const f = familiesOf(strong[1], false);
        if (f.set.length) { out.push(rd('colour', f.set, strong[1].trim(), SRC.bullets, { structured: false })); continue; }
      }
      if (!COLOUR_CLAUSE_RX.test(clause)) continue;
      const m = colourMentions(clause, false)[0];
      if (m && !blockedBefore(clause.slice(0, m.index))) {
        const f = familiesOf(clause, false);
        out.push(rd('colour', f.set, f.raw, SRC.bullets, { weak: true }));
      }
    }
  }  return out;
}
function nameRelation(a, b) {
  const A = a.value; const B = b.value;
  if (A.some((x) => B.includes(x))) return 'same';
  const multi = (s) => s.length === 1 && s[0] === 'multi';
  if (multi(A) || multi(B)) return 'adjacent';
  for (const x of A) for (const y of B) if (NAME_ADJ.has(x + '~' + y)) return 'adjacent';
  return a.q.weak || b.q.weak ? 'adjacent' : 'conflict';
}
const pct = (x) => Math.round(x * 100);
/** Pure photo decision. stated is a list of families (empty when unknown). Returns { tier, reason, dominant, headline }. */
export function decidePhoto(stated, photo) {
  if (!photo || photo.status !== 'ok') return { tier: 'unchecked', reason: photo && photo.status ? photo.status : 'no-image' };
  if (!stated.length || stated.length > 1 || stated[0] === 'multi') return { tier: 'unchecked', reason: 'multi-colour' };
  const s = stated[0];
  if (s === 'white') return { tier: 'unchecked', reason: 'white-on-white' };
  if (['beige', 'brown', 'orange', 'pink'].includes(s) && photo.skinShare >= 0.10) return { tier: 'unchecked', reason: 'skin-ambiguous' };
  const dominant = (photo.families || []).filter((f) => f.share >= 0.15).slice(0, 3);
  if (!dominant.length) return { tier: 'unchecked', reason: 'diffuse' };
  const agree = dominant.some((d) => d.family === s || PHOTO_ADJ[s].has(d.family));
  if (agree) return { tier: 'consistent', reason: null, dominant };
  const looks = dominant.map((d, i) => (i === 0 ? `${d.family} (${pct(d.share)}%)` : d.family)).join(' and ');
  return { tier: 'note', reason: null, dominant, headline: `Note: Main photo looks ${looks}; the listing says ${s}.` };
}
function statedFamily(readings) {
  const first = readings.find((r) => r.q.structured) || readings.find((r) => r.source.id === 'title');
  return first || null;
}
export const PHOTO_REASON_TEXT = {
  off: 'photo colour check is off in options', 'no-image': 'no main photo found', pending: 'the main photo is still being analysed', 'multi-colour': 'the stated colour is multi-colour or unclear',
  'white-on-white': 'a white product cannot be told from a white background', 'skin-ambiguous': 'skin tones in the photo overlap the stated colour', diffuse: 'no single colour is dominant in the photo',
  'busy-background': 'the main photo has a busy background', 'tiny-foreground': 'the product is too small or too pale against the background', 'skin-dominated': 'the photo is mostly skin tones',
  'too-small': 'the main photo is too small', timeout: 'the photo check timed out', unavailable: 'the photo could not be analysed', 'url-not-allowed': 'the image address is not allowed', unsupported: 'this browser cannot decode the photo here'
};
export const CHECK_COLOUR = {
  id: 'colour', attr: 'colour', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const readings = nameReadings(ctx);
    const name = toFinding('colour', decide(readings, nameRelation), COLOUR_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; these may describe the same or a neighbouring colour.` });
    const stated = statedFamily(readings);
    const p = decidePhoto(stated ? stated.value : [], facts.photo);
    let photoF = null;
    const evStated = stated ? { sourceLabel: stated.source.label, level: stated.source.level, kind: stated.source.kind, text: stated.raw, value: stated.value.join('/') } : null;
    if (p.tier === 'note') {
      photoF = directFinding('colour', 'note', p.headline, [{ sourceLabel: SRC.photo.label, level: 'variant', kind: 'photo', text: p.dominant.map((d) => `${d.family} ${pct(d.share)}%`).join(', '), value: p.dominant[0].family }, evStated].filter(Boolean), COLOUR_RULE, { check: 'photo-colour', cautions: ['photo-variant'], say: stated ? { a: { v: stated.raw, src: stated.source.label }, but: `the main photo looks mostly ${p.dominant[0].family} (${pct(p.dominant[0].share)}%)` } : null });
    } else if (p.tier === 'consistent') {
      photoF = directFinding('colour', 'consistent', `Consistent: Main photo and ${stated.source.label} agree on colour.`, [{ sourceLabel: SRC.photo.label, level: 'variant', kind: 'photo', text: p.dominant.map((d) => `${d.family} ${pct(d.share)}%`).join(', '), value: p.dominant[0].family }, evStated].filter(Boolean), COLOUR_RULE, { check: 'photo-colour' });
    }
    if (photoF) photoF = clampPhoto(photoF);
    let result = name;
    if (photoF) {
      if (name.tier === 'unchecked' && photoF.tier === 'consistent') result = { ...photoF };
      else if (photoF.tier === 'note' && TIER_RANK[name.tier] < TIER_RANK.note) result = { ...photoF, details: [name.headline].filter(Boolean) };
      else if (photoF.tier === 'note') result = { ...name, details: [...name.details, photoF.headline], cautions: [...new Set([...name.cautions, 'photo-variant'])] };
    } else if (p.reason && name.tier !== 'unchecked' && p.reason !== 'no-image') {
      result = { ...name, details: [...name.details, `Photo colour not compared: ${PHOTO_REASON_TEXT[p.reason] || p.reason}.`] };
    }
    result = { ...result, check: 'colour' };
    if (result.tier === 'unchecked') result.reason = result.reason || 'no-data';
    return result;
  }
};
