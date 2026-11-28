import { dom } from '../helpers.mjs';
import { parseChartTable, mergeCharts } from '../../src/chart-read.mjs';
// Shared builders for size-chart test pages (invented content only).
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** A chart table like Amazon's own: the first column carries the brand size in a th. */
export const tableHtml = (head, rows, id = 'fit-sizechartv2-0-table-0') => `<table id="${id}" class="a-bordered"><tbody><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr><th>${esc(r[0])}</th>${r.slice(1).map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export const blockHtml = (caption, table, n = 0) => `<div id="fit-sizechartv2-${n}"><h5>${esc(caption)}</h5><div class="a-scroller">${table}</div></div>`;
export const TRIGGER = '<span class="a-declarative" data-action="a-modal" data-a-modal=\'{"name":"sizeGuide","header":"Size Chart"}\'><a data-csa-c-slot-id="sizeguide-desktop-popover" href="javascript:void(0)" role="button" class="a-popover-trigger a-declarative"><span class="a-size-base"> Size Chart </span></a></span>';
/** The merged result of every chart table in an HTML string, shaped like the content script's chartRead. */
export function chartOf(html) {
  const d = dom('<!doctype html><body>' + html + '</body>');
  return { status: 'read', strategy: 'A', ...mergeCharts([...d.window.document.querySelectorAll('table')].map(parseChartTable).filter(Boolean)) };
}