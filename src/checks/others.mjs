// Assembly, care instructions, accessory compatibility, electrical specs and warranty.
import { rd, decide, toFinding, directFinding, uncheckedFinding, freeReadings, TIER_RANK } from '../finding.mjs';
import { hits } from '../clauses.mjs';
import { toMonths } from '../numbers.mjs';

// ---------- assembly ----------
const ASSEMBLY_RULE = { id: 'assembly', title: 'Assembly', text: 'Reads whether assembly is needed from the Assembly required row, title, bullets and description. "No assembly required", "pre-assembled" and "ready to use" against "assembly required", "self assembly" or "easy to assemble" is an apparent inconsistency. Installation by a technician fits with assembly required and is a note against ready to use.' };
const READY_RX = /(?<![a-z])(?:no assembly(?: is)? required|without assembly|ready to use|pre-?assembled|fully assembled|comes assembled|assembled product|assembly:?\s*not required)(?![a-z])/i;
const REQUIRED_RX = /(?<![a-z])(?:assembly required|requires? assembly|self[- ]assembly|diy assembly|easy to assemble|easy assembly|some assembly|assemble yourself|knock[ -]?down|flat[ -]?pack)(?![a-z])/i;
const NOT_PREASSEMBLED_RX = /(?<![a-z])not\s+(?:pre-?assembled|fully assembled)(?![a-z])/i;
const SERVICE_RX = /(?<![a-z])(?:free installation|installation by (?:the )?(?:technician|company|seller)|carpenter will assemble|free assembly)(?![a-z])/i;
function assemblyReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(/^(?:is\s+)?assembly\s+required\??$/i)) {
    const v = row.value.trim().toLowerCase();
    if (/^(?:yes|true|required)/.test(v)) out.push(rd('assembly', 'required', row.value, row.source));
    else if (/^(?:no|false|not required)/.test(v)) out.push(rd('assembly', 'ready', row.value, row.source));
  }
  const only = ['title', 'bullets', 'description', 'aplus'];
  out.push(...freeReadings(ctx, NOT_PREASSEMBLED_RX, (h, s) => rd('assembly', 'required', h.raw, s), { only, ownNegator: true }));
  out.push(...freeReadings(ctx, READY_RX, (h, s) => (NOT_PREASSEMBLED_RX.test(h.before.slice(-4) + h.raw) ? null : rd('assembly', 'ready', h.raw, s)), { only, ownNegator: true }));
  out.push(...freeReadings(ctx, REQUIRED_RX, (h, s) => rd('assembly', 'required', h.raw, s), { only }));
  out.push(...freeReadings(ctx, SERVICE_RX, (h, s) => rd('assembly', 'service', h.raw, s), { only, ownNegator: true }));
  return out;
}
function assemblyRelation(a, b) {
  const k = [a.value, b.value].sort().join('~');
  if (a.value === b.value) return 'same';
  if (k === 'ready~required') return 'conflict';
  if (k === 'required~service') return 'compatible';
  return 'adjacent';
}
export const CHECK_ASSEMBLY = {
  id: 'assembly', attr: 'assembly', categories: ['furniture', 'home'],
  run(facts, ctx) { return toFinding('assembly', decide(assemblyReadings(ctx), assemblyRelation), ASSEMBLY_RULE); }
};

// ---------- care ----------
const CARE_RULE = { id: 'care', title: 'Care instructions', text: 'Reads what each source allows and forbids (machine wash, hand wash, dry clean, wipe clean). "Hand wash only" or "do not machine wash" against another source that allows machine wash is an apparent inconsistency. Two different allowed methods without "only" are a note.' };
const CARE_PATTERNS = [
  [/(?<![a-z])(?:hand[ -]?wash(?:ing)? only|wash by hand only|only hand[ -]?wash)(?![a-z])/i, { allow: ['hand_wash'], forbid: ['machine_wash', 'dry_clean'], only: true }],
  [/(?<![a-z])dry[ -]?clean(?:ing)? only(?![a-z])/i, { allow: ['dry_clean'], forbid: ['machine_wash', 'hand_wash'], only: true }],
  [/(?<![a-z])(?:do not|don't|never)\s+machine[ -]?wash|not machine[ -]?washable(?![a-z])/i, { forbid: ['machine_wash'] }],
  [/(?<![a-z])(?:do not|don't|never)\s+dry[ -]?clean|not dry[ -]?cleanable(?![a-z])/i, { forbid: ['dry_clean'] }]
];
const CARE_ALLOW = [
  [/(?<![a-z])(?:machine[ -]?wash(?:able)?|washing machine safe)(?![a-z])/i, 'machine_wash'],
  [/(?<![a-z])hand[ -]?wash(?:able|ing)?(?![a-z])/i, 'hand_wash'],
  [/(?<![a-z])dry[ -]?clean(?:ing)?(?![a-z])/i, 'dry_clean'],
  [/(?<![a-z])(?:wipe clean|wipe with a (?:damp|soft) cloth)(?![a-z])/i, 'wipe']
];
function careOf(text, filter) {
  const allow = new Set(); const forbid = new Set(); let only = false; const raws = [];
  let work = String(text);
  for (const [rx, v] of CARE_PATTERNS) {
    const g = new RegExp(rx.source, 'gi');
    for (const m of work.matchAll(g)) {
      (v.allow || []).forEach((x) => allow.add(x)); v.forbid.forEach((x) => forbid.add(x)); only = only || Boolean(v.only); raws.push(m[0]);
      work = work.slice(0, m.index) + ' '.repeat(m[0].length) + work.slice(m.index + m[0].length);
    }
  }
  for (const [rx, v] of CARE_ALLOW) {
    for (const h of hits(work, rx, filter ? {} : { ownNegator: true })) { allow.add(v); raws.push(h.raw); }
  }
  return raws.length ? { allow, forbid, only, raw: raws[0] } : null;
}
function careReadings(ctx) {
  const out = [];
  for (const row of ctx.rowsLike(/^(?:care instructions?|washing instructions?|care)$/i)) {
    const c = careOf(row.value, false);
    if (c) out.push(rd('care', c, c.raw, row.source));
  }
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      const c = careOf(clause, true);
      if (c) out.push(rd('care', c, c.raw, f.source));
    }
  }
  return out;
}
function careRelation(a, b) {
  const x = a.value; const y = b.value;
  const clash = [...x.allow].some((v) => y.forbid.has(v)) || [...y.allow].some((v) => x.forbid.has(v));
  if (clash) return 'conflict';
  if (!x.only && !y.only && x.allow.size && y.allow.size && ![...x.allow].some((v) => y.allow.has(v))) return 'adjacent';
  return [...x.allow].some((v) => y.allow.has(v)) ? 'same' : 'compatible';
}
export const CHECK_CARE = {
  id: 'care', attr: 'care', categories: ['apparel', 'footwear', 'home'],
  run(facts, ctx) { return toFinding('care', decide(careReadings(ctx), careRelation), CARE_RULE); }
};

// ---------- compatibility ----------
const COMPAT_RULE = { id: 'compat', title: 'Accessory compatibility', text: 'Reads device models named in the title and bullets after "for", "compatible with", "fits" or "designed for", and compares them with the Compatible devices row. A model the row does not list while it lists other models of the same brand is an apparent inconsistency; if the row names no model of that brand it is a note. "Universal" and "all smartphones" cover every model. Connector types (Lightning, USB-C, micro-USB, MagSafe) that differ between title and row are an apparent inconsistency.' };
const BRANDS = 'iphone|ipad|macbook|airpods|galaxy|oneplus|redmi|realme|oppo|vivo|poco|pixel|moto|nothing|samsung|xiaomi|mi';
const MODEL_RX = new RegExp(String.raw`(?<![a-z])(${BRANDS})\s*((?:[a-z]{1,2}\s?)?\d{1,3}[a-z]?(?:\s*[/,]\s*\d{1,3}[a-z]?)*)\s*(pro max|pro|plus|ultra|lite|fe|mini|max)?(?![a-z])`, 'gi');
const UNIVERSAL_RX = /\b(?:universal|all smartphones|most phones|all devices|android)\b/i;
const CONNECTORS = [['lightning', /\blightning\b/i], ['usb_c', /\b(?:type[ -]?c|usb[ -]?c)\b/i], ['micro_usb', /\bmicro[ -]?usb\b/i], ['magsafe', /\bmagsafe\b/i]];
function modelsIn(text) {
  const keys = [];
  for (const m of String(text).matchAll(MODEL_RX)) {
    const brand = m[1].toLowerCase();
    const nums = m[2].split(/[/,]/).map((s) => s.replace(/\s+/g, '').toLowerCase());
    const base = nums[0].replace(/\d.*$/, '');
    const suffix = (m[3] || '').replace(/\s+/g, '').toLowerCase();
    nums.forEach((n, i) => keys.push({ brand, key: brand + (i === 0 ? n : base + n) + (i === nums.length - 1 ? suffix : ''), raw: m[0].trim() }));
  }
  return keys;
}
const connectorsIn = (text) => new Set(CONNECTORS.filter(([, rx]) => rx.test(text)).map(([c]) => c));
export const CHECK_COMPAT = {
  id: 'compat', attr: 'compat', categories: ['electronics'],
  run(facts, ctx) {
    const rows = ctx.rowsLike(/^(?:compatible devices|compatible with|compatible phone models|compatibility|model compatibility|designed for)$/i);
    if (!rows.length) return uncheckedFinding('compat', 'no-data', COMPAT_RULE);
    const rowText = rows.map((r) => r.value).join(' ; ');
    const rowModels = modelsIn(rowText);
    const rowKeys = new Set(rowModels.map((m) => m.key));
    const rowFlat = rowText.toLowerCase().replace(/[^a-z0-9]/g, '');
    const universal = UNIVERSAL_RX.test(rowText);
    const found = [];
    for (const f of ctx.free) {
      if (f.source.id !== 'title' && f.source.id !== 'bullets') continue;
      for (const clause of f.ok) {
        const trig = /(?<![a-z])(?:compatible with|compatible for|designed for|fits|for)\s+/i.exec(clause);
        const seg = trig ? clause.slice(trig.index).split(/\s-\s|\||\(|\.|\swith\s/i)[0] : '';
        for (const m of modelsIn(seg)) found.push({ ...m, source: f.source, clause });
      }
    }
    const row0 = rows[0];
    const evRow = { sourceLabel: row0.source.label, level: 'variant', kind: 'details', text: rowText.slice(0, 80), value: '' };
    const out = [];
    let covered = 0;
    for (const m of found) {
      const ev = { sourceLabel: m.source.label, level: 'product', kind: m.source.kind, text: m.raw, value: m.key };
      if (universal || rowKeys.has(m.key) || rowFlat.includes(m.key)) { covered++; continue; }
      const sameBrand = rowModels.filter((r) => r.brand === m.brand);
      if (sameBrand.length) out.push(directFinding('compat', 'inconsistent', `Apparent inconsistency: ${m.source.label} says '${m.raw}', ${row0.source.label} lists ${[...new Set(sameBrand.map((r) => r.raw))].slice(0, 4).join(', ')}.`, [ev, evRow], COMPAT_RULE, { say: { a: { v: m.raw, src: m.source.label }, b: { v: [...new Set(sameBrand.map((r) => r.raw))].slice(0, 4).join(', '), src: row0.source.label } } }));
      else out.push(directFinding('compat', 'note', `Note: ${m.source.label} says '${m.raw}', and ${row0.source.label} names no model of that brand.`, [ev, evRow], COMPAT_RULE, { say: { a: { v: m.raw, src: m.source.label }, but: `${row0.source.label} names no model of that brand` } }));
    }
    const titleText = ctx.facts.titleText || '';
    const tc = connectorsIn(titleText); const rcs = connectorsIn(rowText);
    if (tc.size && rcs.size && ![...tc].some((c) => rcs.has(c))) out.push(directFinding('compat', 'inconsistent', `Apparent inconsistency: Title names ${[...tc].join(', ')} connector, ${row0.source.label} names ${[...rcs].join(', ')}.`, [{ sourceLabel: 'Title', level: 'product', kind: 'title', text: titleText.slice(0, 80), value: [...tc].join(',') }, evRow], COMPAT_RULE, { say: { a: { v: [...tc].join(', '), src: 'Title' }, b: { v: [...rcs].join(', '), src: row0.source.label } } }));
    if (out.length) return out.sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier]).reduce((best, e, i) => (i === 0 ? e : { ...best, details: [...best.details, e.headline].slice(0, 4) }), null);
    if (covered) return directFinding('compat', 'consistent', `Consistent: Title and ${row0.source.label} agree on compatibility.`, [evRow], COMPAT_RULE, { say: { ok: `consistent across Title and ${row0.source.label}` } });
    return uncheckedFinding('compat', found.length || tc.size ? 'one-source' : 'no-data', COMPAT_RULE);
  }
};

// ---------- electrical ----------
const ELEC_RULE = { id: 'electrical', title: 'Electrical specs', text: 'Reads voltage (single values and ranges), wattage and plug type (2-pin, 3-pin) from the Voltage, Wattage, Power and Plug rows, title, bullets and description. Voltage ranges that do not overlap (within 5%), wattages that differ by more than 5% and different plug classes are apparent inconsistencies. Input and output figures are never compared with each other; an unlabelled figure against a labelled one that differs is a note.' };
const VOLT_RANGE = /(\d+(?:\.\d+)?)\s*(?:-|to|\u2013)\s*(\d+(?:\.\d+)?)\s*v(?:olts?)?(?![a-z])/gi;
const VOLT_ONE = /(?<![\d.\-])(\d+(?:\.\d+)?)\s*v(?:olts?)?(?![a-z])/gi;
const WATT = /(?<![\d.])(\d+(?:\.\d+)?)\s*(kw|w|watts?)(?![a-z])/gi;
const kindOf = (s) => (/input|rated|consumption/i.test(s) ? 'input' : /output|charg/i.test(s) ? 'output' : 'unspecified');
function elecIn(text, label, source, out) {
  const t = String(text);
  const kind = kindOf(label + ' ' + t);
  const used = [];
  for (const m of t.matchAll(VOLT_RANGE)) { out.push(rd('electrical', { what: 'volt', lo: parseFloat(m[1]), hi: parseFloat(m[2]), kind: kindOf(label) === 'unspecified' ? 'unspecified' : kind }, m[0], source, {}, 'voltage')); used.push([m.index, m.index + m[0].length]); }
  for (const m of t.matchAll(VOLT_ONE)) {
    if (used.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const v = parseFloat(m[1]);
    if (v >= 3) out.push(rd('electrical', { what: 'volt', lo: v, hi: v, kind: kindOf(label) === 'unspecified' ? 'unspecified' : kind }, m[0], source, {}, 'voltage'));
  }
  for (const m of t.matchAll(WATT)) {
    const w = parseFloat(m[1]) * (m[2].toLowerCase() === 'kw' ? 1000 : 1);
    out.push(rd('electrical', { what: 'watt', w, kind }, m[0], source, {}, 'wattage'));
  }
  if (/(?<![a-z])(?:2[ -]?pin|two[ -]?pin)(?![a-z])/i.test(t)) out.push(rd('electrical', { what: 'plug', pin: 'pin2' }, '2 pin', source, {}, 'plug'));
  if (/(?<![a-z])(?:3[ -]?pin|three[ -]?pin)(?![a-z])/i.test(t)) out.push(rd('electrical', { what: 'plug', pin: 'pin3' }, '3 pin', source, {}, 'plug'));
}
function electricalRelation(a, b) {
  const x = a.value; const y = b.value;
  if (x.what !== y.what) return null;
  if (x.what === 'plug') return x.pin === y.pin ? 'same' : 'conflict';
  if (x.kind !== y.kind && x.kind !== 'unspecified' && y.kind !== 'unspecified') return null;
  const mixed = x.kind !== y.kind;
  if (x.what === 'volt') {
    const lo = Math.max(x.lo, y.lo); const hi = Math.min(x.hi, y.hi);
    const near = lo <= hi || Math.abs(lo - hi) <= 0.05 * Math.max(x.hi, y.hi);
    return near ? 'same' : mixed ? 'adjacent' : 'conflict';
  }
  const same = Math.abs(x.w - y.w) <= 0.05 * Math.max(x.w, y.w);
  return same ? 'same' : mixed ? 'adjacent' : 'conflict';
}
export const CHECK_ELECTRICAL = {
  id: 'electrical', attr: 'electrical', categories: ['electronics', 'kitchen', 'home'],
  run(facts, ctx) {
    const readings = [];
    for (const row of ctx.rows) if (/^(?:voltage|input voltage|operating voltage|rated voltage|wattage|power|power consumption|rated power|output wattage|plug type|plug|wattage \(w\))$/i.test(row.key)) elecIn(row.value, row.key, row.source, readings);
    for (const f of ctx.free) for (const clause of f.ok) if (f.source.id !== 'aplus') elecIn(clause, '', f.source, readings);
    return toFinding('electrical', decide(readings, electricalRelation), ELEC_RULE);
  }
};

// ---------- warranty ----------
const WARRANTY_RULE = { id: 'warranty', title: 'Warranty', text: 'Reads the warranty length from the Warranty rows, title, bullets and description ("1 year warranty", "warranty period: 12 months", "lifetime warranty", "no warranty"), converted to months, per part (main product, battery, accessories). Different lengths for the same part are an apparent inconsistency. Extended, optional or registration-based warranties are ignored.' };
const W_A = /(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?[ -]*(?:limited |manufacturer |onsite |brand |seller |replacement |comprehensive )*warranty/gi;
const W_B = /warranty\s*(?:period|of|:)?\s*[:\-]?\s*(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?/gi;
const W_ROW = /^(\d+(?:\.\d+)?)[ -]*(year|yr|month|mo)s?\b/i;
const W_DROP = /\b(?:extended warranty|optional|additional|if you register|after registration|available)\b/i;
const W_PART = /\bon\s+(?:the\s+)?(battery|accessories|adapter|charger|motor|compressor|panel|cable|pump)\b|(battery|accessories|adapter|charger|motor|compressor|panel|cable|pump)\s+warranty/i;
function warrantyIn(text, source, out, row) {
  const t = String(text);
  if (W_DROP.test(t)) return;
  const pm = W_PART.exec(t);
  const part = pm ? (pm[1] || pm[2]).toLowerCase() : 'main';
  const add = (months, raw) => { if (months != null) out.push(rd('warranty', months, raw, source, {}, part)); };
  const seen = new Set();
  for (const rx of [W_A, W_B]) {
    for (const m of t.matchAll(new RegExp(rx.source, 'gi'))) {
      if (seen.has(m.index)) continue; seen.add(m.index);
      add(toMonths(parseFloat(m[1]), m[2]), m[0]);
    }
  }
  if (/\blifetime warranty\b/i.test(t)) add(Infinity, 'lifetime warranty');
  if (/\bno warranty\b/i.test(t)) add(0, 'no warranty');
  if (row && !out.some((r) => r.source === source)) {
    const m = W_ROW.exec(t.trim());
    if (m) add(toMonths(parseFloat(m[1]), m[2]), t.slice(0, 40));
    else if (/^lifetime/i.test(t.trim())) add(Infinity, 'lifetime');
  }
}
export const CHECK_WARRANTY = {
  id: 'warranty', attr: 'warranty', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    const readings = [];
    for (const row of ctx.rowsLike(/^(?:warranty|warranty description|manufacturer warranty|warranty period)$/i)) warrantyIn(row.value, row.source, readings, true);
    for (const f of ctx.free) for (const clause of f.ok) warrantyIn(clause, f.source, readings, false);
    return toFinding('warranty', decide(readings, (a, b) => (a.value === b.value ? 'same' : 'conflict')), WARRANTY_RULE);
  }
};
