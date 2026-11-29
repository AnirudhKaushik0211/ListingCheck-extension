// Size system, size advice and size chart against size options.
import { rd, decide, toFinding, directFinding, uncheckedFinding, variantSource, SRC } from '../finding.mjs';
import { hits } from '../clauses.mjs';
import { parseSize, sizeKey, systemSizesIn, conversionPairs, compositeMissing, compositeWhy, quoteFew, mostlyComposite } from '../size-common.mjs';

const SYSTEM_RULE = { id: 'size-system', title: 'Size system', text: 'Reads sizes that name a system (UK, US, EU, India) from the selected size, size rows, title, bullets and description. On Amazon.com a bare number in the selected size or a Size row is read as a US size (US shoe sizes may carry a group word such as Men\'s or Big Kid and a width letter M or W). The same number under two systems is an apparent inconsistency unless the page states a conversion (for example "UK 8 / US 9"). Different numbers that fit the usual adult conversion offsets (US = UK + 1 or 2, EU = UK + 33 or 34, within 1) are compatible; other differing numbers are a note.' };
const ADVICE_RULE = { id: 'size-advice', title: 'Size advice', text: 'Looks for seller wording that the item runs small or large ("runs small", "size up", "order a size down"). Any such wording is a note because it says the size label does not match the fit. "True to size" against "runs small" from another source is an apparent inconsistency. Conditional advice ("if you are between sizes, size up") and negated wording are ignored.' };
const CHART_RULE = { id: 'size-chart', title: 'Size chart against size options', text: 'Compares the sizes in a size-chart table on the page with the sizes offered in the size selector (XXL = 2XL). An offered size missing from the chart is an apparent inconsistency. Chart sizes that are not offered give no finding: the chart lists the full range of the brand. Charts that exist only as an image are not read.' };

const SIZE_ROW_RX = /^(?:size|size system|size standard|size map)$/i;
const toUk = (system, n, women) => {
  if (system === 'uk' || system === 'ind') return n;
  if (system === 'us') return n - (women ? 2 : 1);
  return n - (women ? 33 : 34);
};
const canon = (s) => (s === 'ind' ? 'uk' : s);
export function sizeSystemReadings(ctx) {
  const out = [];
  const selected = ctx.selected('size_name');
  const sel = selected && parseSize(selected);
  // On Amazon.com a bare number with no system named is a US size; on Amazon.in it is left unread, as before.
  const us = ctx.facts.market === 'com';
  if (sel && sel.system) out.push(rd('size-system', { system: sel.system, number: sel.number }, selected, variantSource('size_name')));
  else if (us && sel && sel.number != null && !sel.alpha) out.push(rd('size-system', { system: 'us', number: sel.number }, selected, variantSource('size_name')));
  else if (!selected) {
    const parsed = ctx.options('size_name').map(parseSize).filter((p) => p && p.system);
    const systems = new Set(parsed.map((p) => canon(p.system)));
    if (parsed.length >= 2 && systems.size === 1) out.push(rd('size-system', { system: parsed[0].system, number: null }, ctx.options('size_name').slice(0, 3).join(', '), variantSource('size_name')));
  }
  for (const row of ctx.rowsLike(SIZE_ROW_RX)) {
    const p = parseSize(row.value);
    if (p && p.system) out.push(rd('size-system', { system: p.system, number: p.number }, row.value, row.source));
    else if (us && p && p.number != null && !p.alpha) out.push(rd('size-system', { system: 'us', number: p.number }, row.value, row.source));
  }
  for (const f of ctx.cart ? [...ctx.free, ctx.cart] : ctx.free) {
    // In the title, sizes are read from the end zone only (after the brand and department); the same for the item title (cart).
    for (const clause of (f.source.id === 'title' ? ctx.titleEndOk : f.source.id === 'cart' ? f.endOk : f.ok)) {
      for (const s of systemSizesIn(clause)) out.push(rd('size-system', { system: s.system, number: s.number }, s.raw, f.source));
    }
  }
  return out;
}
export const CHECK_SIZE_SYSTEM = {
  id: 'size-system', attr: 'size-system', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const conv = conversionPairs(ctx.free.flatMap((f) => f.all));
    const rel = (a, b) => {
      const x = a.value; const y = b.value;
      const sx = canon(x.system); const sy = canon(y.system);
      if (sx === sy) return 'same';
      if (conv.has([sx, sy].sort().join('|')) || conv.has([x.system, y.system].sort().join('|'))) return 'compatible';
      if (x.number == null || y.number == null) return 'adjacent';
      if (x.number === y.number) return 'conflict';
      for (const women of [false, true]) if (Math.abs(toUk(sx, x.number, women) - toUk(sy, y.number, women)) <= 1) return 'compatible';
      return 'adjacent';
    };
    const f = toFinding('size-system', decide(sizeSystemReadings(ctx), rel), SYSTEM_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; the two size systems differ.` });
    if (f.tier === 'inconsistent') f.headline = `Apparent inconsistency: ${f.evidence[0].sourceLabel} says '${f.evidence[0].text}', ${f.evidence[1].sourceLabel} says '${f.evidence[1].text}' (the same number under two size systems).`;
    return f;
  }
};

const SMALL_RX = /(?<![a-z])(?:runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|very\s+)?small|fits?\s+(?:small|snug|tight|smaller)|(?:sizes?\s+)?runs?\s+(?:small|smaller)|(?:size|order)\s+(?:one\s+|1\s+|a\s+)?(?:size\s+)?(?:up|bigger|larger)|go\s+(?:a\s+size\s+)?(?:up|bigger|larger)|size\s+up|take\s+(?:a\s+size|one\s+size)\s+(?:up|larger|bigger))(?![a-z])/i;
const LARGE_RX = /(?<![a-z])(?:runs?\s+(?:a\s+)?(?:bit\s+|little\s+|slightly\s+|very\s+)?(?:large|big)|fits?\s+(?:large|loose|bigger|big)|(?:size|order)\s+(?:one\s+|1\s+|a\s+)?(?:size\s+)?(?:down|smaller)|size\s+down|go\s+(?:a\s+size\s+)?(?:down|smaller))(?![a-z])/i;
const TRUE_RX = /(?<![a-z])(?:true\s+to\s+size|fits?\s+(?:as\s+expected|perfectly|true))(?![a-z])/i;
const CONDITIONAL_RX = /\bif\s+(?:you\s+are\s+|you're\s+)?(?:in\s+between|between|unsure|in\s+doubt|not\s+sure)|\bfor\s+a\s+(?:looser|relaxed|loose|snug|tighter)\s+fit|\bif\s+you\s+prefer\b/i;
/** The listing's own size advice: readings valued runs-small, runs-large or true. Used by the size advice check and the customer fit feedback check. */
export function sizeAdviceReadings(ctx) {
  const readings = [];
  for (const f of ctx.free) {
    for (const clause of f.ok) {
      if (CONDITIONAL_RX.test(clause)) continue;
      for (const [cls, rx] of [['runs-small', SMALL_RX], ['runs-large', LARGE_RX], ['true', TRUE_RX]]) {
        for (const h of hits(clause, rx)) {
          if (/^\s*(?:than|compared|vs|versus)\b/i.test(clause.slice(h.index + h.m[0].length))) continue;
          readings.push(rd('size-advice', cls, h.raw, f.source, { sentence: clause.slice(0, 120) }));
        }
      }
    }
  }
  return readings;
}
export const CHECK_SIZE_ADVICE = {
  id: 'size-advice', attr: 'size-advice', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const readings = sizeAdviceReadings(ctx);
    const off = readings.filter((r) => r.value !== 'true');
    if (!off.length) return uncheckedFinding('size-advice', readings.length ? 'one-source' : 'no-data', ADVICE_RULE);
    const trueR = readings.find((r) => r.value === 'true' && !off.some((o) => o.source.id === r.source.id));
    const first = off[0];
    const ev = [first, ...(trueR ? [trueR] : [])].map((r) => ({ sourceLabel: r.source.label, level: r.source.level, kind: r.source.kind, text: String(r.q.sentence || r.raw).slice(0, 80), value: r.value }));
    if (trueR) return directFinding('size-advice', 'inconsistent', `Apparent inconsistency: ${trueR.source.label} says '${trueR.raw}', ${first.source.label} says '${first.raw}'.`, ev, ADVICE_RULE, { cautions: first.source.weak || trueR.source.weak ? ['variant-description'] : [], say: { a: { v: trueR.raw, src: trueR.source.label }, b: { v: first.raw, src: first.source.label } } });
    const dir = first.value === 'runs-small' ? 'runs small' : 'runs large';
    return directFinding('size-advice', 'note', `Note: ${first.source.label} says '${first.raw}' (the item ${dir}); check reviews and the size chart.`, ev, ADVICE_RULE, { cautions: first.source.weak ? ['variant-description'] : [], say: { a: { v: first.raw, src: first.source.label }, but: `that means the item ${dir}, so its size label may not match the fit` } });
  }
};

const ALPHA_KEY_RX = /^(?:XXS|XS|S|M|L|XL|[2-5]XL)$/;
const IGNORED_SIZES = /^(?:FREE SIZE|ONE SIZE|CUSTOM)$/i;
export const CHECK_SIZE_CHART = {
  id: 'size-chart', attr: 'size-chart', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    // The automatic size-chart reading (0.3.0) replaces this check on a page whose chart it read; the chart-* checks cover that page.
    if (facts.chartRead && facts.chartRead.status === 'read') return null;
    const chart = facts.sizeChart;
    const offered = ctx.options('size_name');
    if (chart && mostlyComposite(offered)) {
      const { layout, missing: miss } = compositeMissing(offered, chart.sizes, chart.text);
      if (layout === 'unknown') return uncheckedFinding('size-chart', 'chart-layout', CHART_RULE);
      const ev = [{ sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: offered.join(',') }, { sourceLabel: SRC.sizechart.label, level: 'variant', kind: 'sizechart', text: chart.sizes.join(', ').slice(0, 80), value: chart.sizes.join(',') }];
      if (miss.length) {
        const labels = miss.map((m) => m.label); const why = compositeWhy(miss);
        return directFinding('size-chart', 'inconsistent', `Apparent inconsistency: Size options offer ${labels.join(', ')}, but the size chart has no ${why}.`, ev, CHART_RULE, { details: [`Offered sizes the chart does not cover: ${labels.join(', ')}.`], say: { text: `Size options offer ${quoteFew(labels)} \u2014 but the size chart has no ${why}.` } });
      }
      return directFinding('size-chart', 'consistent', 'Consistent: every offered size is in the size chart.', ev, CHART_RULE, { say: { ok: 'every offered size is in the size chart' } });
    }
    const ck = chart ? [...new Set(chart.sizes.map(sizeKey).filter(Boolean))] : [];
    const ok = [...new Set(offered.filter((o) => !IGNORED_SIZES.test(o.trim())).map(sizeKey).filter(Boolean))];
    if (!chart) return uncheckedFinding('size-chart', 'no-chart', CHART_RULE);
    if (ck.length < 3 || ok.length < 3) return uncheckedFinding('size-chart', 'no-data', CHART_RULE);
    const alphaC = ck.every((k) => ALPHA_KEY_RX.test(k)); const alphaO = ok.every((k) => ALPHA_KEY_RX.test(k));
    const stripSys = (k) => k.replace(/^(?:uk|us|eu|ind) /, '');
    const ck2 = alphaC ? ck : ck.map(stripSys); const ok2 = alphaO ? ok : ok.map(stripSys);
    if (alphaC !== alphaO) return uncheckedFinding('size-chart', 'system-differs', CHART_RULE);
    const missing = ok2.filter((k) => !ck2.includes(k));
    const evOffered = { sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: ok2.join(',') };
    const evChart = { sourceLabel: SRC.sizechart.label, level: 'variant', kind: 'sizechart', text: chart.sizes.join(', ').slice(0, 80), value: ck2.join(',') };
    if (missing.length) return directFinding('size-chart', 'inconsistent', `Apparent inconsistency: Size options offer ${missing.join(', ')}, which the size chart does not list.`, [evOffered, evChart], CHART_RULE, { say: { lead: 'Size options offer', a: { v: missing.join(', ') }, but: `the size chart does not list ${missing.length > 1 ? 'them' : 'it'}` } });
    // The chart is the brand's full size list: chart sizes that are not offered are normal (0.3.2) and give no finding.
    return directFinding('size-chart', 'consistent', 'Consistent: every offered size is in the size chart.', [evOffered, evChart], CHART_RULE, { say: { ok: 'every offered size is in the size chart' } });
  }
};
