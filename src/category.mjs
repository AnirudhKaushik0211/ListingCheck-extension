// Category scoping. The first matching row wins; furniture comes before kitchen and home because "Home & Kitchen" is the root of furniture paths.
import { classesIn } from './lexicon-class.mjs';
const CATEGORY_ROWS = [
  ['footwear', /\b(?:shoes?|sandals?|slippers?|sneakers?|boots?|loafers?|flip[- ]?flops?|floaters?|footwear|heels|sliders?)\b/i],
  ['apparel', /\b(?:clothing|apparel|t-?shirts?|shirts?|jeans|trousers|kurtas?|kurtis?|sarees?|dress(?:es)?|tops?|jackets?|hoodies?|sweaters?|sweatshirts?|shorts|leggings|innerwear|socks|ethnic wear|lehengas?|suits?|track ?pants|joggers?)\b/i],
  ['furniture', /\bfurniture\b|\b(?:sofas?|couch(?:es)?|chairs?|tables?|beds?|wardrobes?|desks?|bookcases?|shelves|cabinets?|recliners?|stools?|ottomans?|mattress(?:es)?)\b/i],
  ['electronics', /\b(?:electronics|mobiles?|phones?|headphones?|earphones?|chargers?|cables?|laptops?|tablets?|power banks?|adapters?|appliances|speakers?|smart ?watch(?:es)?)\b/i],
  ['kitchen', /\b(?:kitchen|cookware|cutlery|dinnerware|tableware|bottles?|lunch ?box(?:es)?)\b/i],
  ['home', /\b(?:home|d[e\u00e9]cor|bedding|bed ?sheets?|curtains?|cushions?|lighting|lamps?|rugs?|carpets?|towels?)\b/i]
];
export const CATEGORIES = ['apparel', 'footwear', 'furniture', 'electronics', 'kitchen', 'home', 'other'];
/** breadcrumb: array of link texts, root first. Falls back to the title head noun's department when the breadcrumb is empty or unmatched. */
export function categoryOf(breadcrumb, titleText) {
  const joined = (breadcrumb || []).join(' > ');
  // A path under Furniture is furniture even when a leaf reads like footwear (Shoe Racks).
  if (/\bfurniture\b/i.test(joined)) return 'furniture';
  // The root "Home & Kitchen" would match the kitchen row for every home path, so it is dropped before the kitchen and home rows.
  const rest = joined.replace(/^\s*Home\s*(?:&|and)\s*Kitchen\s*(?:>|$)/i, '');
  // The Amazon.com root "Clothing, Shoes & Jewelry" names shoes for every apparel path, so it is dropped before the footwear row.
  const body = joined.replace(/^\s*Clothing,\s*Shoes\s*(?:&|and)\s*Jewelry\s*(?:>|$)/i, '');
  for (const [cat, rx] of CATEGORY_ROWS) {
    if (rx.test(cat === 'kitchen' || cat === 'home' ? rest : body)) return cat;
  }
  if (joined && rest !== joined) return 'home';
  const fromTitle = classesIn(String(titleText || ''), { head: true }).depts;
  if (fromTitle.length) return fromTitle[0];
  return 'other';
}
