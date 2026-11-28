// Material and composition. Parts-aware: an upper is never compared with a sole, a frame never with a seat.
import { rd, decide, toFinding, directFinding, TIER_RANK } from '../finding.mjs';
import { blockedBefore, PREFIX_NEGATION_RE } from '../clauses.mjs';
import { findMaterials, blendMentions, POLYMER_SOLE, METALS_STRICT } from '../lexicon-material.mjs';

const MATERIAL_RULE = { id: 'material', title: 'Material and composition', text: 'Reads materials from the Material, Fabric, Outer/Upper/Sole/Lining and other material rows, the title, bullets and description, together with the part they describe (upper, sole, frame, seat, legs and so on). Only the same part is compared. Genuine leather against PU or faux leather, solid wood against engineered wood or MDF, stainless steel against aluminium, and 100% cotton against any blend are apparent inconsistencies. Composition shares for one part that do not add up to 100% (within 1) are a note; the same fibre with two different shares is an apparent inconsistency. "Leather" alone may be shorthand and is a note against synthetic leather.' };

const ROW_PARTS = [
  [/^(?:material|material type|material composition|fabric|fabric type|fabric composition)$/i, 'main'],
  [/^(?:outer material|upper material)$/i, 'upper'], [/^(?:inner material|lining material)$/i, 'lining'], [/^sole material$/i, 'sole'],
  [/^frame material$/i, 'frame'], [/^seat material$/i, 'seat'], [/^top material$/i, 'top'], [/^(?:base material|leg material)$/i, 'base'],
  [/^cover material$/i, 'cover'], [/^filling material$/i, 'filling']
];
const PART_WORD = { upper: 'upper', outer: 'upper', sole: 'sole', outsole: 'sole', lining: 'lining', insole: 'lining', inner: 'lining', frame: 'frame', seat: 'seat', seating: 'seat', tabletop: 'top', 'table top': 'top', top: 'top', base: 'base', leg: 'base', legs: 'base', cover: 'cover', upholstery: 'cover', filling: 'filling', fill: 'filling', padding: 'filling', body: 'body', handle: 'handle', lid: 'lid', strap: 'strap', blade: 'blade' };
const PART_AFTER_RX = /^[\s-]*(?:fabric\s+)?(upper|outer|outsole|sole|lining|insole|frame|seating|seat|table ?top|top|base|legs?|cover|upholstery|filling|padding|body|handle|lid|strap|blade)s?(?![a-z])/i;
const PART_BEFORE_RX = /(upper|outer|outsole|sole|lining|insole|frame|seating|seat|table ?top|top|base|legs?|cover|upholstery|filling|padding|body|handle|lid|strap|blade)s?\s*(?:is|are)?\s*(?:made\s*)?(?:of|from|in|with)\s+(?:\w+\s+){0,2}$/i;
const FINISH_AFTER_RX = /^\s+(?:finish|finished|look|looks|print|printed|texture|textured|effect|coating|coated|polish|polished|inspired|like|style)\b/i;
const LABEL_SPLIT_RX = /(outer|shell|body|lining|filling)\s*[:\-]\s*/gi;
const labelPart = (w) => ({ outer: 'upper', shell: 'upper', body: 'body', lining: 'lining', filling: 'filling' })[w.toLowerCase()];
const PCT_FIRST = /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s+)?([a-z]+(?:\s[a-z]+)?)/gi;
const NAME_FIRST = /([a-z]+(?:\s[a-z]+)?)\s*[:\-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi;
const normPart = (p, category) => (['apparel', 'footwear'].includes(category) && ['main', 'upper', 'shell', 'outer'].includes(p) ? 'main' : p);

/** Reads one text. Returns { readings, comps } where comps lists compositions per part (for the sum and duplicate rules). */
function readText(text, source, defaultPart, ctx, opts) {
  const readings = [];
  const comps = [];
  const category = ctx.facts.category;
  const segments = [];
  const t = String(text || '');
  let last = 0; let part = defaultPart; let m;
  LABEL_SPLIT_RX.lastIndex = 0;
  while ((m = LABEL_SPLIT_RX.exec(t))) {
    segments.push({ text: t.slice(last, m.index), part });
    part = labelPart(m[1]) || defaultPart;
    last = m.index + m[0].length;
  }
  segments.push({ text: t.slice(last), part });
  for (const seg of segments) {
    if (!seg.text.trim()) continue;
    const segPart = normPart(seg.part, category);
    let work = seg.text;
    const items = [];
    const mask = (a, b) => { work = work.slice(0, a) + ' '.repeat(b - a) + work.slice(b); };
    for (const x of seg.text.matchAll(PCT_FIRST)) {
      const mat = findMaterials(x[2])[0];
      const pct = parseFloat(x[1]);
      if (!mat || pct > 100) continue;
      items.push({ cls: mat.cls, family: mat.family, pct, raw: `${x[1]}% ${mat.raw}`, at: x.index });
      mask(x.index, x.index + x[0].length);
    }
    for (const x of work.matchAll(NAME_FIRST)) {
      const mat = findMaterials(x[1])[0];
      const pct = parseFloat(x[2]);
      if (!mat || pct > 100) continue;
      items.push({ cls: mat.cls, family: mat.family, pct, raw: `${mat.raw} ${x[2]}%`, at: x.index });
      mask(x.index, x.index + x[0].length);
    }
    if (items.length) {
      comps.push({ source, part: segPart, items });
      const fibres = new Set(items.map((i) => i.cls)); const fams = new Set(items.map((i) => i.family));
      for (const i of items) readings.push(rd('material', { kind: 'pct', cls: i.cls, family: i.family, pct: i.pct, q: i.pct === 100 }, i.raw, source, { fibres, fams, structured: opts.structured }, segPart));
    }
    for (const b of blendMentions(work)) {
      if (!opts.structured && blockedBefore(work.slice(0, b.index))) continue;
      readings.push(rd('material', { kind: 'blend', cls: 'blend', family: 'fibre', q: false }, b.raw, source, { fibres: new Set(['blend']), fams: new Set(['fibre']), structured: opts.structured }, segPart));
    }
    const mats = findMaterials(work).filter((x) => !FINISH_AFTER_RX.test(work.slice(x.end, x.end + 12)));
    const fibresHere = new Set(mats.map((x) => x.cls)); const famsHere = new Set(mats.map((x) => x.family));
    for (const x of mats) {
      const before = work.slice(0, x.index);
      if (PREFIX_NEGATION_RE.test(before)) continue;
      if (x.cls === 'modal' && !opts.structured) continue; // "modal" in running text is usually not the fibre
      if (!opts.structured && blockedBefore(before.slice(-60))) continue;
      let p = segPart;
      const after = PART_AFTER_RX.exec(work.slice(x.end, x.end + 25));
      const bef = PART_BEFORE_RX.exec(work.slice(Math.max(0, x.index - 45), x.index));
      if (after) p = normPart(PART_WORD[after[1].toLowerCase().replace(/\s+/g, ' ')] || segPart, category);
      else if (bef) p = normPart(PART_WORD[bef[1].toLowerCase().replace(/\s+/g, ' ')] || segPart, category);
      readings.push(rd('material', { kind: 'bare', cls: x.cls, family: x.family, q: x.q }, x.raw, source, { fibres: fibresHere, fams: famsHere, structured: opts.structured }, p));
    }
  }
  return { readings, comps };
}
function gatherAll(ctx) {
  const readings = []; const comps = [];
  const push = (r) => { readings.push(...r.readings); comps.push(...r.comps); };
  for (const row of ctx.rows) {
    const hit = ROW_PARTS.find(([rx]) => rx.test(row.key));
    if (hit) push(readText(row.value, row.source, hit[1], ctx, { structured: true }));
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) push(readText(clause, f.source, 'main', ctx, { structured: false }));
  }
  return { readings, comps };
}
// Per source and part, the classes that source names together; used so "cotton and polyester" does not conflict with "polyester".
function mergeSets(readings) {
  const fibres = new Map(); const fams = new Map();
  for (const r of readings) {
    const k = r.source.id + '|' + r.part;
    if (!fibres.has(k)) { fibres.set(k, new Set()); fams.set(k, new Set()); }
    fibres.get(k).add(r.value.cls); fams.get(k).add(r.value.family);
  }
  for (const r of readings) { const k = r.source.id + '|' + r.part; r.q.fibres = fibres.get(k); r.q.fams = fams.get(k); }
}
const LEATHER_OK = new Set(['leather_bare~leather_genuine']);
function materialRelation(a, b) {
  const x = a.value; const y = b.value;
  const strongSrc = (r) => r.source.kind === 'details' || r.source.kind === 'selector' || r.source.kind === 'title';
  if (x.kind === 'blend' || y.kind === 'blend') {
    if (x.kind === 'blend' && y.kind === 'blend') return 'same';
    const other = x.kind === 'blend' ? y : x;
    return other.kind === 'pct' && other.pct >= 99 && other.q ? 'conflict' : 'compatible';
  }
  if (x.family === 'fibre' && y.family === 'fibre') {
    if (x.cls === y.cls) return x.kind === 'pct' && y.kind === 'pct' && Math.abs(x.pct - y.pct) > 1 ? 'conflict' : 'same';
    return a.q.fibres.has(y.cls) || b.q.fibres.has(x.cls) ? 'compatible' : 'conflict';
  }
  if (x.family !== y.family) {
    if (a.q.fams.has(y.family) || b.q.fams.has(x.family)) return 'compatible';
    const synthLeather = (m) => m.cls === 'leather_synthetic';
    if ((synthLeather(x) && ['pu', 'pvc'].includes(y.cls)) || (synthLeather(y) && ['pu', 'pvc'].includes(x.cls))) return 'compatible';
    if ((x.q || y.q) && strongSrc(a) && strongSrc(b)) return 'conflict';
    return 'adjacent';
  }
  if (x.cls === y.cls) return 'same';
  const key = [x.cls, y.cls].sort().join('~');
  switch (x.family) {
    case 'leather':
      if (LEATHER_OK.has(key)) return 'compatible';
      return key === 'leather_genuine~leather_synthetic' ? 'conflict' : 'adjacent';
    case 'wood':
      if (x.cls === 'wood_bare' || y.cls === 'wood_bare') return 'compatible';
      return 'conflict';
    case 'metal':
      if (x.cls === 'metal_bare' || y.cls === 'metal_bare') return 'compatible';
      if (x.cls === 'steel_bare' || y.cls === 'steel_bare') {
        const o = x.cls === 'steel_bare' ? y.cls : x.cls;
        return o === 'steel_stainless' || o === 'steel_mild' ? 'compatible' : METALS_STRICT.has(o) ? 'conflict' : 'adjacent';
      }
      return 'conflict';
    case 'polymer':
      if (x.cls === 'plastic_bare' || y.cls === 'plastic_bare') return 'compatible';
      if (a.part === 'sole' && POLYMER_SOLE.has(x.cls) && POLYMER_SOLE.has(y.cls)) return 'compatible';
      return 'adjacent';
    default:
      return 'conflict';
  }
}
export const CHECK_MATERIAL = {
  id: 'material', attr: 'material', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const { readings, comps } = gatherAll(ctx);
    mergeSets(readings);
    const out = decide(readings, materialRelation);
    const f = toFinding('material', out, MATERIAL_RULE);
    const extra = [];
    for (const c of comps) {
      const sum = c.items.reduce((s, i) => s + i.pct, 0);
      const seen = new Map();
      let dup = null;
      for (const i of c.items) {
        if (seen.has(i.cls) && Math.abs(seen.get(i.cls).pct - i.pct) > 1) dup = [seen.get(i.cls), i];
        else seen.set(i.cls, i);
      }
      const ev = c.items.slice(0, 4).map((i) => ({ sourceLabel: c.source.label, level: c.source.level, kind: c.source.kind, text: i.raw, value: String(i.pct) }));
      if (dup) {
        extra.push(directFinding('material', 'inconsistent', `Apparent inconsistency: ${c.source.label} lists ${dup[0].cls} twice with different shares ('${dup[0].raw}', '${dup[1].raw}').`, ev, MATERIAL_RULE, { say: { a: { v: dup[0].raw, src: c.source.label }, b: { v: dup[1].raw, src: c.source.label } } }));
      } else if ((c.items.length >= 2 || c.items[0].pct < 100) && Math.abs(sum - 100) > 1) {
        extra.push(directFinding('material', 'note', `Note: the shares in ${c.source.label} add up to ${Math.round(sum * 10) / 10}%, not 100%.`, ev, MATERIAL_RULE, { say: { a: { v: c.items.map((i) => i.raw).join(', '), src: c.source.label }, but: `the shares add up to ${Math.round(sum * 10) / 10}%, not 100%` } }));
      }
    }
    let best = f;
    for (const e of extra) if (TIER_RANK[e.tier] > TIER_RANK[best.tier]) best = e;
    if (best !== f) {
      best = { ...best, details: [f.tier !== 'unchecked' ? f.headline : '', ...f.details].filter(Boolean).slice(0, 4), evidence: best.evidence.length ? best.evidence : f.evidence, cautions: f.cautions };
    } else if (extra.length) {
      best = { ...f, details: [...f.details, ...extra.map((e) => e.headline)].slice(0, 4) };
    }
    return best;
  }
};
