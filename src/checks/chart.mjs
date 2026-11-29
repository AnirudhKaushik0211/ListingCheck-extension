// Checks on the size chart read automatically from the page (0.3.0): sizes, size system, special size type and units.
// facts.chartRead is set by the content script after the panel first renders; until then (and when reading is off or finds nothing) these checks are not checkable.
import { directFinding, uncheckedFinding, evidenceFromReading } from '../finding.mjs';
import { sizeKey, conversionPairs, compositeMissing, compositeWhy, quoteFew, mostlyComposite } from '../size-common.mjs';
import { sizeSystemReadings } from './size.mjs';
import { sizeTypeReadings } from './fit.mjs';

const CHART_SIZES_RULE = { id: 'chart-coverage', title: 'Size chart sizes against size options', text: 'Compares the size labels of the size chart the extension read from the page with the sizes offered in the size selector (XXL = 2XL; labels such as Large or X-Large read as L and XL; a shoe chart also lists its US, UK or EU size columns). An offered size the chart does not list is a note; chart sizes that are not offered give no finding, because the chart lists the full range of the brand and the selector only the sizes of this listing. The chart is read only when the page has a size-chart link or table (apparel and footwear). A chart that is only an image is not read. Switch the reading off in the options page.' };
const CHART_SYSTEM_RULE = { id: 'chart-system', title: 'Size chart system against the listing', text: 'Reads the size system of the chart (US, UK, EU or India) from its title, its header and its labels, and compares it with the size system the listing states in the selected size, size rows, title and bullets (a bare number on Amazon.com is a US size). A chart that names none of the listing\'s systems is an apparent inconsistency unless the chart lists the listing\'s system in another column. Sizes are not converted between systems, because buyers cannot see that equivalence.' };
const CHART_SPECIAL_RULE = { id: 'chart-special', title: 'Size chart against the special size type', text: 'When the listing states a special size type (Petite, Plus, Tall, Big and Tall), looks for it in the chart title and labels. A chart labelled Regular or another special type is a note. A chart that names no size type cannot be compared.' };
const CHART_UNITS_RULE = { id: 'chart-units', title: 'Size chart units against the listing', text: 'Reads the units of the chart (cm or inches) from its headers and the units of the measurements the listing states (chest, waist, hip, length, inseam, foot). A chart that gives only inches while the listing states only centimetres, or the reverse, is a note: the two are not converted for the reader. A chart that gives both is consistent.' };
const CH_ALPHA = /^(?:XXS|XS|S|M|L|XL|[2-5]XL)$/;
const CH_IGNORED = /^(?:FREE SIZE|ONE SIZE|CUSTOM)$/i;
const CH_SYSTEM_NAME = { us: 'US', uk: 'UK', eu: 'EU', ind: 'India' };
const chCanon = (s) => (s === 'ind' ? 'uk' : s);
const chStrip = (k) => k.replace(/^(?:uk|us|eu|ind) /, '');
const chartOf = (facts) => (facts.chartRead && facts.chartRead.status === 'read' ? facts.chartRead : null);
const chartEvidence = (chart, value) => ({ sourceLabel: 'Size chart', level: 'variant', kind: 'sizechart', text: String(chart.caption || chart.text || '').slice(0, 80), value: String(value).slice(0, 60) });
/** Why there is no chart to check; used by the coverage check, the only chart check that reports it. */
function noChartReason(facts) {
  const st = facts.chartRead && facts.chartRead.status;
  if (st === 'off') return 'chart-off';
  if (st === 'image') return 'chart-image';
  if (st === 'unread') return 'chart-unread';
  return 'no-chart';
}
export const CHECK_CHART_COVERAGE = {
  id: 'chart-coverage', attr: 'chart-coverage', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) {
      if (!facts.chartRead) return null; // not read yet
      // Without the automatic reading, a table already on the page is still compared by the size chart check (0.2.0), so nothing is reported twice.
      if (facts.sizeChart && (!facts.chartRead || facts.chartRead.status === 'off' || facts.chartRead.status === 'unread')) return null;
      return uncheckedFinding('chart-coverage', noChartReason(facts), CHART_SIZES_RULE);
    }
    const offered = ctx.options('size_name');
    if (mostlyComposite(offered)) {
      const { layout, missing: miss } = compositeMissing(offered, chart.labels, chart.text, chart.orientation, chart.inseamValues || []);
      // A chart layout the check does not understand gives no finding (0.3.2): a failed parse never flags offered sizes.
      if (layout === 'unknown') return uncheckedFinding('chart-coverage', 'chart-layout', CHART_SIZES_RULE);
      const ev = [{ sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: offered.join(',') }, chartEvidence(chart, chart.labels.join(','))];
      if (miss.length) {
        const labels = miss.map((m) => m.label); const why = compositeWhy(miss);
        return directFinding('chart-coverage', 'note', `Note: Size options offer ${labels.join(', ')}, but the size chart has no ${why}.`, ev, CHART_SIZES_RULE, { details: [`Offered sizes the chart does not cover: ${labels.join(', ')}.`], say: { text: `Size options offer ${quoteFew(labels)} \u2014 but the size chart has no ${why}.` } });
      }
      return directFinding('chart-coverage', 'consistent', 'Consistent: every offered size is in the size chart.', ev, CHART_SIZES_RULE, { say: { ok: 'every offered size is in the size chart' } });
    }
    const keys = (list) => [...new Set(list.map(sizeKey).filter(Boolean))];
    const ck = keys(chart.labels);
    const ok = keys(offered.filter((o) => !CH_IGNORED.test(o.trim())));
    if (ck.length < 2 || ok.length < 2) return uncheckedFinding('chart-coverage', 'no-data', CHART_SIZES_RULE);
    // Compare within one label class: letter sizes with letter sizes, numbers with numbers. A stray label of the other class (a "One Size" row, a numeric extra table) does not block the check.
    const alphaO = ok.filter((k) => CH_ALPHA.test(k)).length * 2 >= ok.length;
    const pickClass = (ks) => ks.filter((k) => CH_ALPHA.test(k) === alphaO);
    const ckC = pickClass(ck); const okC = pickClass(ok);
    if (okC.length < 2) return uncheckedFinding('chart-coverage', 'system-differs', CHART_SIZES_RULE);
    // Sizes are matched as the customer sees them (0.3.2): no conversion between letter and number sizes, or between size systems.
    // An offered size in a system the chart does not show at all is reported once, by the size chart system check.
    const sysOf = (k) => { const m = /^(uk|us|eu|ind) /.exec(k); return m ? chCanon(m[1]) : null; };
    const colSystems = new Set(chart.systemColumns.map((c) => chCanon(c.system)));
    const labelSystems = new Set(chart.systems.map(chCanon).filter((s) => !colSystems.has(s)));
    const offeredSys = [...new Set(okC.map(sysOf).filter(Boolean))];
    if (!alphaO && chart.systems.length && offeredSys.length && !offeredSys.some((s) => chart.systems.map(chCanon).includes(s))) return uncheckedFinding('chart-coverage', 'system-differs', CHART_SIZES_RULE);
    const ck2 = alphaO ? ckC : ckC.map(chStrip);
    const ok2 = alphaO ? okC : okC.map(chStrip);
    const covered = (k, i) => {
      if (alphaO) return ck2.includes(k);
      const s = sysOf(okC[i]);
      if (ck2.includes(k) && (!s || !labelSystems.size || labelSystems.has(s))) return true;
      // A chart column in the same system as the offered size (a UK column next to EU) covers it; other systems do not.
      return chart.systemColumns.some((c) => (!s || chCanon(c.system) === s) && c.values.some((v) => chStrip(sizeKey(v) || '') === k));
    };
    const missing = ok2.filter((k, i) => !covered(k, i));
    const evOffered = { sourceLabel: 'Size options', level: 'variant', kind: 'selector', text: offered.join(', ').slice(0, 80), value: ok2.join(',') };
    const evChart = chartEvidence(chart, ck2.join(','));
    if (missing.length) return directFinding('chart-coverage', 'note', `Note: Size options offer ${missing.join(', ')}, which the size chart does not list.`, [evOffered, evChart], CHART_SIZES_RULE, { say: { lead: 'Size options offer', a: { v: missing.join(', ') }, but: `the size chart does not list ${missing.length > 1 ? 'them' : 'it'}` } });
    // Forward matching only (0.3.2): the chart is the brand's full size list, so chart sizes that are not offered give no finding.
    return directFinding('chart-coverage', 'consistent', 'Consistent: every offered size is in the size chart.', [evOffered, evChart], CHART_SIZES_RULE, { say: { ok: 'every offered size is in the size chart' } });
  }
};
export const CHECK_CHART_SYSTEM = {
  id: 'chart-system', attr: 'chart-system', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    if (!chart.systems.length) return uncheckedFinding('chart-system', 'chart-no-system', CHART_SYSTEM_RULE);
    const readings = sizeSystemReadings(ctx);
    if (!readings.length) return uncheckedFinding('chart-system', 'one-source', CHART_SYSTEM_RULE);
    const chartSet = new Set(chart.systems.map(chCanon));
    const listingSet = new Set(readings.map((r) => chCanon(r.value.system)));
    const common = [...chartSet].some((s) => listingSet.has(s));
    const names = chart.systems.map((s) => CH_SYSTEM_NAME[s] || s).join(' and ');
    if (common) return directFinding('chart-system', 'consistent', `Consistent: the size chart (${names}) and the listing name the same size system.`, [chartEvidence(chart, names), evidenceFromReading(readings[0])], CHART_SYSTEM_RULE);
    // No conversion between systems (0.3.2): buyers cannot see that UK 8 is EU 42, so a chart without the listing's system is flagged.
    const r = readings[0];
    return directFinding('chart-system', 'inconsistent', `Apparent inconsistency: ${r.source.label} says '${r.raw}', but the size chart lists only ${names} sizes.`, [chartEvidence(chart, names), evidenceFromReading(r)], CHART_SYSTEM_RULE, { say: { a: { v: r.raw, src: r.source.label }, but: `the size chart lists only ${names} sizes` } });
  }
};
const CH_TYPE_NAME = { plus: 'Plus', petite: 'Petite', tall: 'Tall', big_tall: 'Big and Tall' };
export const CHECK_CHART_SPECIAL = {
  id: 'chart-special', attr: 'chart-special', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    const stated = sizeTypeReadings(ctx).filter((r) => CH_TYPE_NAME[r.value]);
    if (!stated.length) return uncheckedFinding('chart-special', 'one-source', CHART_SPECIAL_RULE);
    const labelled = chart.special.filter((s) => s !== 'regular');
    const compatible = (a, b) => a === b || (a === 'big_tall' && (b === 'tall' || b === 'plus')) || (b === 'big_tall' && (a === 'tall' || a === 'plus'));
    const hit = stated.find((r) => labelled.some((s) => compatible(r.value, s)));
    if (hit) return directFinding('chart-special', 'consistent', `Consistent: the listing says '${hit.raw}' and the size chart names the same size type.`, [chartEvidence(chart, labelled.join(',')), evidenceFromReading(hit)], CHART_SPECIAL_RULE);
    if (!labelled.length && !chart.special.includes('regular')) return uncheckedFinding('chart-special', 'chart-unlabelled', CHART_SPECIAL_RULE);
    const r = stated[0];
    const chartName = labelled.length ? labelled.map((s) => CH_TYPE_NAME[s] || s).join(' and ') : 'Regular';
    return directFinding('chart-special', 'note', `Note: ${r.source.label} says '${r.raw}', but the size chart is labelled ${chartName}.`, [chartEvidence(chart, chartName), evidenceFromReading(r)], CHART_SPECIAL_RULE, { say: { a: { v: r.raw, src: r.source.label }, but: `the size chart is labelled ${chartName}` } });
  }
};
const CH_MEASURE_UNIT_RX = /(chest|bust|waist|hips?|inseam|shoulders?|sleeves?|length|foot|heel)[^0-9]{0,18}(\d+(?:[.,]\d+)?(?:\s*[-\u2013]\s*\d+(?:[.,]\d+)?)?)\s*(cm|centimet(?:er|re)s?|inch(?:es)?|in\b|")/gi;
const CH_NOT_BODY_ROW = /package|item dimensions|product dimensions|dimensions|weight/i;
/** Units of the body or foot measurements the listing states: { units: Set, raw, source }. */
function listingUnits(ctx) {
  const units = new Set();
  let first = null;
  const scan = (text, source) => {
    for (const m of String(text || '').matchAll(CH_MEASURE_UNIT_RX)) {
      const u = /^c/i.test(m[3]) ? 'cm' : 'in';
      units.add(u);
      if (!first) first = { raw: m[0].replace(/\s+/g, ' ').trim().slice(0, 60), source };
    }
  };
  for (const f of ctx.free) for (const c of f.ok) scan(c, f.source);
  for (const row of ctx.rows) if (!CH_NOT_BODY_ROW.test(row.label)) scan(row.label + ' ' + row.value, row.source);
  return { units, first };
}
export const CHECK_CHART_UNITS = {
  id: 'chart-units', attr: 'chart-units', categories: ['apparel', 'footwear'],
  run(facts, ctx) {
    const chart = chartOf(facts);
    if (!chart) return null;
    const cu = chart.units.filter((u) => u === 'cm' || u === 'in');
    if (!cu.length) return uncheckedFinding('chart-units', 'chart-no-units', CHART_UNITS_RULE);
    const { units, first } = listingUnits(ctx);
    if (!units.size) return uncheckedFinding('chart-units', 'one-source', CHART_UNITS_RULE);
    const name = (u) => (u === 'cm' ? 'centimetres' : 'inches');
    const ev = [chartEvidence(chart, cu.join(',')), { sourceLabel: first.source.label, level: first.source.level, kind: first.source.kind, text: first.raw, value: [...units].join(',') }];
    if (cu.some((u) => units.has(u))) return directFinding('chart-units', 'consistent', 'Consistent: the size chart and the listing use the same measurement units.', ev, CHART_UNITS_RULE);
    return directFinding('chart-units', 'note', `Note: the size chart is in ${cu.map(name).join(' and ')}, but ${first.source.label} states measurements in ${[...units].map(name).join(' and ')} ('${first.raw}'); the units are not converted.`, ev, CHART_UNITS_RULE, { say: { a: { v: first.raw, src: first.source.label }, but: `the size chart is in ${cu.map(name).join(' and ')} only, with no conversion` } });
  }
};
