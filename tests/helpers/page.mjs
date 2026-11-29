// Builds synthetic Amazon-like product pages for tests and fixtures. Invented brands and products only (Zentra, Aldoro, ASINs B0SYNTH...).
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/**
 * o = { title, bullets: [], rows: [[label, value]], breadcrumb: [], variants: { dim: { selected, options: [] } }, description, aplus,
 *       sizeChart: [sizes], image: 'SYNTHxxxx', rawHead: '', child: 'item title of the selected child ASIN (embedded variation data, 0.3.2)' }
 */
export function pageHtml(o = {}) {
  const parts = ['<!doctype html><html><head><meta charset="utf-8"><title>Synthetic listing</title></head><body>'];
  if (o.breadcrumb) parts.push(`<div id="wayfinding-breadcrumbs_feature_div"><ul>${o.breadcrumb.map((b) => `<li><span class="a-list-item"><a href="#">${esc(b)}</a></span></li>`).join('')}</ul></div>`);
  if (o.byline) parts.push(`<div id="bylineInfo_feature_div"><a id="bylineInfo" href="#">${esc(o.byline)}</a></div>`);
  if (o.title != null) parts.push(`<h1><span id="productTitle">${esc(o.title)}</span></h1>`);
  for (const [dim, v] of Object.entries(o.variants || {})) {
    if (dim === 'size_name' && v.dropdown) {
      parts.push(`<select id="native_dropdown_selected_size_name">${(v.options || []).map((x) => `<option${x === v.selected ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`);
      continue;
    }
    parts.push(`<div id="variation_${dim}"><span class="a-color-secondary">Label:</span><span class="selection">${esc(v.selected || '')}</span><ul>${(v.options || []).map((x) => `<li><span class="swatch-title-text">${esc(x)}</span></li>`).join('')}</ul></div>`);
  }
  if (o.image) parts.push(`<div id="imgTagWrapperId"><img id="landingImage" data-a-dynamic-image='{"https://m.media-amazon.com/images/I/${o.image}._SX679_.jpg":[679,679]}'></div>`);
  if (o.bullets) parts.push(`<div id="feature-bullets"><ul>${o.bullets.map((b) => `<li><span class="a-list-item">${esc(b)}</span></li>`).join('')}</ul></div>`);
  if (o.rows) parts.push(`<table id="productDetails_techSpec_section_1">${o.rows.map(([l, v]) => `<tr><th>${esc(l)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`);
  // Amazon.com details areas (added for 0.2.0). Labels and values carry the invisible direction marks the real pages have.
  const LRM = '\u200e'; const RLM = '\u200f';
  if (o.detailBullets) parts.push(`<div id="detailBullets_feature_div"><ul>${o.detailBullets.map(([l, v]) => `<li><span class="a-list-item"><span class="a-text-bold">${esc(l)} ${RLM} : ${LRM}</span> <span>${LRM} ${esc(v)}</span></span></li>`).join('')}</ul></div>`);
  if (o.overview) parts.push(`<div id="productOverview_feature_div"><table>${o.overview.map(([l, v]) => `<tr class="a-spacing-small"><td class="a-span3"><span class="a-text-bold">${esc(l)}</span></td><td class="a-span9"><span>${esc(v)}</span></td></tr>`).join('')}</table></div>`);
  if (o.facts) parts.push(`<div id="productFactsDesktopExpander">${o.facts.map(([l, v]) => `<div class="product-facts-detail"><div class="a-col-left"><span>${esc(l)}</span></div><div class="a-col-right"><span>${esc(v)}</span></div></div>`).join('')}</div>`);
  if (o.infoTable) parts.push(`<table id="productDetails_detailBullets_sections1">${o.infoTable.map(([l, v]) => `<tr><th>${esc(l)}</th><td>${LRM} ${esc(v)}</td></tr>`).join('')}</table>`);
  for (const [dim, v] of Object.entries(o.twister || {})) {
    parts.push(`<div id="inline-twister-row-${dim}"><span id="inline-twister-expanded-dimension-text-${dim}">${esc(v.selected || '')}</span><ul>${(v.options || []).map((x) => `<li><span class="swatch-title-text">${esc(x)}</span></li>`).join('')}</ul></div>`);
  }  if (o.description) parts.push(`<div id="productDescription"><p>${esc(o.description)}</p></div>`);
  if (o.aplus) parts.push(`<div id="aplus"><p>${esc(o.aplus)}</p></div>`);
  if (o.sizeChart) parts.push(`<table id="sizeChartFlyoutTable"><tr><th>Size</th><th>Chest</th></tr>${o.sizeChart.map((s) => `<tr><td>${esc(s)}</td><td>40</td></tr>`).join('')}</table>`);
  if (o.child) parts.push(`<script>var twisterData = {"childTitles":{"B0SYNTH001":{"asin":"B0SYNTH001","title":${JSON.stringify(o.child).replace(/</g, '\\u003c')}}}};</script>`);
  if (o.extra) parts.push(o.extra);
  parts.push('</body></html>');
  return parts.join('\n');
}
