// Product class: breadcrumb leaf against Generic name, Item type name, Product type and the title head noun.
import { rd, decide, toFinding, SRC } from '../finding.mjs';
import { classify, titleClasses, classRelation } from '../lexicon-class.mjs';

const CLASS_RULE = { id: 'product-class', title: 'Product class', text: 'Reads the class of the item from the breadcrumb leaf, the Generic name, Item type name and Product type rows, and the head noun of the title (the text before "for", "with", a dash or a comma; the rightmost product noun). Accessories are read by their own head: "chair cover", "table lamp" and "shoe rack" are not a chair, a table or a shoe. Classes in different groups (chairs against tables, sofas against beds) are an apparent inconsistency. Classes in the same group (shoes and sandals) are siblings and give a note. "Sofa cum bed" counts as both.' };

const CLASS_ROW_RX = /^(?:item type name|generic name|product type|item name)$/i;
function classReadings(ctx) {
  const out = [];
  const crumbs = ctx.facts.breadcrumb || [];
  for (let i = crumbs.length - 1; i >= Math.max(0, crumbs.length - 2); i--) {
    const c = classify(crumbs[i]);
    if (c.classes.length || c.accessory) { out.push(rd('product-class', c, crumbs[i], SRC.breadcrumb)); break; }
  }
  for (const row of ctx.rowsLike(CLASS_ROW_RX)) {
    const c = classify(row.value);
    if (c.classes.length || c.accessory) out.push(rd('product-class', c, row.value, row.source));
  }
  if (ctx.facts.titleText) {
    const c = titleClasses(ctx.facts.titleText);
    if (c.classes.length || c.accessory) {
      const head = ctx.facts.titleText.split(/\s(?:for|with|in|by)\s|\s[-\u2013\u2014]\s|,|\||\(|\s\+\s/i)[0];
      out.push(rd('product-class', c, head, SRC.title));
    }
  }
  return out;
}
export const CHECK_PRODUCT_CLASS = {
  id: 'product-class', attr: 'product-class', categories: ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'],
  run(facts, ctx) {
    return toFinding('product-class', decide(classReadings(ctx), (a, b) => classRelation(a.value, b.value)), CLASS_RULE, { noteText: (a, b) => `Note: ${a.source.label} says '${a.raw}' and ${b.source.label} says '${b.raw}'; these are neighbouring classes.` });
  }
};
