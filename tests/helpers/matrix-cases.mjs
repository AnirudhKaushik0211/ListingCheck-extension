// Layer coverage matrix: for every check layer, on both hosts, four synthetic cases.
//   a: one consistent case          b: one inconsistent case
//   c: not checkable (one source)   d: a benefit-of-the-doubt edge case (synonym, conversion within tolerance, sibling class, multi-colour, accessory head noun, Unit Count pieces, negation)
// Each cell is { o: page description (see page.mjs), tier: expected tier of the layer's finding, photo?: photo object, why: what the cell shows }.
// Invented brands and products only (Zentra, Aldoro).
const CRUMBS = {
  app: { in: ['Clothing & Accessories', 'Men', 'Shirts'], com: ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Shirts'] },
  dress: { in: ['Clothing & Accessories', 'Dresses'], com: ['Clothing, Shoes & Jewelry', 'Clothing', 'Dresses'] },
  sofa: { in: ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Sofas'], com: ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Sofas'] },
  appN: { in: ['Clothing & Accessories', 'Shirts'], com: ['Clothing, Shoes & Jewelry', 'Clothing', 'Shirts'] },
  shoe: { in: ['Shoes & Handbags', 'Shoes', "Men's Shoes"], com: ['Clothing, Shoes & Jewelry', 'Men', 'Shoes', 'Athletic'] },
  shoeN: { in: ['Shoes & Handbags', 'Shoes'], com: ['Clothing, Shoes & Jewelry', 'Shoes'] },
  furn: { in: ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Chairs'], com: ['Home & Kitchen', 'Furniture', 'Dining Room Furniture', 'Chairs'] },
  elec: { in: ['Electronics', 'Mobile Accessories', 'Cases'], com: ['Electronics', 'Cell Phones & Accessories', 'Cases'] },
  kitchen: { in: ['Home & Kitchen', 'Kitchen & Dining', 'Mixer Grinders'], com: ['Home & Kitchen', 'Kitchen & Dining', 'Blenders'] },
  jeans: { in: ['Clothing & Accessories', 'Men', 'Jeans'], com: ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Jeans'] },
  home: { in: ['Home & Kitchen', 'Bedding', 'Bed Sheets'], com: ['Home & Kitchen', 'Bedding', 'Sheets & Pillowcases'] }
};
const AREA = { in: 'rows', com: 'overview' };
/** Detail rows: the tech table on amazon.in, the Product overview table (or another .com area) on amazon.com. */
const rows = (h, pairs, area) => ({ [h === 'in' ? 'rows' : area || AREA.com]: pairs });
const page = (h, crumb, title, extra = {}) => ({ breadcrumb: CRUMBS[crumb][h], title, ...extra });
const ph = (families, skin = 0) => ({ status: 'ok', families: families.map(([family, share]) => ({ family, share })), skinShare: skin, fgShare: 0.4, borderBg: 0.95 });
const sizeSel = (selected, options) => ({ size_name: { selected, options } });

export const LAYERS = [
  { layer: 'Fit', attr: 'fit-class', build: (h) => ({
    a: { o: page(h, 'appN', "Zentra Men's Regular Fit Cotton Shirt", rows(h, [['Fit type', 'Regular']], 'facts')), tier: 'consistent', why: 'title and Fit row agree' },
    b: { o: page(h, 'appN', "Zentra Men's Slim Fit Cotton Shirt", rows(h, [['Fit type', 'Relaxed']], 'facts')), tier: 'inconsistent', why: 'slim against relaxed' },
    c: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", rows(h, [['Fit type', 'Regular']], 'facts')), tier: 'unchecked', why: 'only the row states a fit' },
    d: { o: page(h, 'appN', "Zentra Men's Skinny Fit Cotton Shirt", rows(h, [['Fit type', 'Slim']], 'facts')), tier: 'note', why: 'skinny and slim are neighbouring classes' },
    // 0.3.2 range mentions: an A+ fit guide lists the whole range; one A+ sentence about this product still counts.
    e: { o: page(h, 'jeans', "Zentra Men's Jeans, Blue, 32W", { ...rows(h, [['Fit type', 'Straight']], 'facts'), aplus: 'Find your fit. Straight fit: sits at the waist. Bootcut: flares at the hem. Relaxed fit: room through the seat. Loose fit: roomy all over. Slim fit: close to the leg.' }), tier: 'unchecked', why: 'an A+ fit guide naming five fits is a range mention, ignored' },
    f: { o: page(h, 'jeans', "Zentra Men's Jeans, Blue, 32W", { ...rows(h, [['Fit type', 'Straight']], 'facts'), aplus: 'This jean has a slim fit.' }), tier: 'inconsistent', why: 'one A+ sentence about this product against the Fit row' }
  }) },
  { layer: 'Size / special size type', attr: 'size-type', build: (h) => ({
    a: { o: page(h, 'dress', "Zentra Women's Plus Size Cotton Dress", rows(h, [['Special size type', 'Plus Size']])), tier: 'consistent', why: 'title and row both say plus' },
    b: { o: page(h, 'dress', "Zentra Women's Plus Size Cotton Dress", rows(h, [['Special size type', 'Petite']])), tier: 'inconsistent', why: 'plus against petite' },
    c: { o: page(h, 'dress', "Zentra Women's Cotton Dress", rows(h, [['Special size type', 'Regular']])), tier: 'unchecked', why: 'only the row states a size type' },
    d: { o: page(h, 'appN', "Zentra Men's Big & Tall Cotton Shirt", rows(h, [['Special size type', 'Plus Size']])), tier: 'note', why: 'plus with big and tall is a note' }
  }) },
  { layer: 'Size system', attr: 'size-system', build: (h) => (h === 'in' ? {
    a: { o: page(h, 'shoeN', "Zentra Men's Running Shoes UK 8", { child: "Zentra Men's Running Shoes UK 8", variants: sizeSel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), tier: 'consistent', why: 'UK in title and selected size' },
    b: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { bullets: ['Size: US 8'], variants: sizeSel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), tier: 'inconsistent', why: 'US against UK with the same number' },
    c: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { variants: sizeSel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), tier: 'unchecked', why: 'only the selected size names a system' },
    d: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { bullets: ['Size: US 9'], variants: sizeSel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), tier: 'consistent', why: 'UK 8 is US 9 under the usual conversion' }
  } : {
    a: { o: page(h, 'shoeN', "Zentra Men's Running Shoes, US 10", { child: "Zentra Men's Running Shoes, US 10", variants: sizeSel('10', ['9', '9.5', '10', '10.5']) }), tier: 'consistent', why: 'a bare 10 is read as US and the title says US 10' },
    b: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { bullets: ['Size: US 8'], variants: sizeSel('UK 8', ['UK 7', 'UK 8', 'UK 9']) }), tier: 'inconsistent', why: 'US in a bullet, UK in the selector' },
    c: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { variants: sizeSel('10 M US', ['9 M US', '10 M US', '11 M US']) }), tier: 'unchecked', why: 'only the selected size names a system' },
    d: { o: page(h, 'shoeN', "Zentra Men's Running Shoes", { bullets: ['Size: UK 9'], variants: sizeSel("Men's 10 US", ["Men's 9 US", "Men's 10 US", "Men's 11 US"]) }), tier: 'consistent', why: "men's US 10 is UK 9 under the usual conversion" }
  }) },
  { layer: 'Size advice (runs small)', attr: 'size-advice', build: (h) => ({
    a: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { bullets: ['True to size for most buyers'], description: 'The shirt is true to size.' }), tier: 'unchecked', why: 'by design "true to size" alone is silent: the check has no consistent tier' },
    b: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { bullets: ['True to size for most buyers'], description: 'This shirt runs small, so order a size up.' }), tier: 'inconsistent', why: 'true to size against runs small' },
    c: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { bullets: ['Soft cotton shirt for daily wear'] }), tier: 'unchecked', why: 'no size advice on the page' },
    d: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { bullets: ['Does not run small', "If you are between sizes, size up for a looser fit"] }), tier: 'unchecked', why: 'negated and conditional advice is ignored' }
  }) },
  { layer: 'Size chart vs options', attr: 'size-chart', build: (h) => ({
    a: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { sizeChart: ['S', 'M', 'L', 'XL'], variants: sizeSel('M', ['S', 'M', 'L', 'XL']) }), tier: 'consistent', why: 'chart and options list the same sizes' },
    b: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { sizeChart: ['S', 'M', 'L', 'XL'], variants: sizeSel('M', ['S', 'M', 'L', 'XL', 'XXL']) }), tier: 'inconsistent', why: 'XXL offered but missing from the chart' },
    c: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { variants: sizeSel('M', ['S', 'M', 'L', 'XL']) }), tier: 'unchecked', why: 'no size chart table' },
    d: h === 'in'
      ? { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { sizeChart: ['S', 'M', 'L', 'XL', '2XL'], variants: sizeSel('M', ['S', 'M', 'L', 'XL', 'XXL']) }), tier: 'consistent', why: 'XXL and 2XL are the same size' }
      : { o: page(h, 'appN', "Zentra Men's Cotton Shirt", { sizeChart: ['S', 'M', 'L', 'XL', '2XL'], twister: { size_name: { selected: 'Medium', options: ['Small', 'Medium', 'Large', 'X-Large', 'XX-Large'] } } }), tier: 'consistent', why: 'US size words (X-Large, XX-Large) match the chart letters' }
  }) },
  { layer: 'Gender / age', attr: 'gender-age', build: (h) => ({
    a: { o: page(h, 'app', "Zentra Men's Cotton Shirt", rows(h, [['Department', h === 'in' ? 'Men' : 'mens']], 'detailBullets')), tier: 'consistent', why: 'breadcrumb, title and Department agree' },
    b: { o: page(h, 'app', "Zentra Women's Cotton Shirt", rows(h, [['Department', h === 'in' ? 'Men' : 'mens']], 'detailBullets')), tier: 'inconsistent', why: 'women against men' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt', rows(h, [['Department', h === 'in' ? 'Men' : 'mens']], 'detailBullets')), tier: 'unchecked', why: 'only the Department row states a group' },
    d: h === 'in'
      ? { o: page(h, 'appN', 'Zentra Unisex Cotton Shirt', rows(h, [['Department', 'Men']])), tier: 'note', why: 'unisex against men is a note' }
      : { o: page(h, 'appN', "Zentra Boys' Cotton Shirt", rows(h, [['Department', 'Big Kids']], 'detailBullets')), tier: 'consistent', why: "boys and Big Kids are compatible age groups" }
  }) },
  // 0.3.2: the selected size must be the size the title names; no conversion between systems; a range in the title gives no finding.
  { layer: 'Selected size and title', attr: 'size-title', build: (h) => {
    const shoeSel = (selected, child) => ({ variants: sizeSel(selected, ['US 9', 'US 10', 'US 11']), ...(child ? { child } : {}) });
    const child = (title) => '<script>var twisterData = {"childTitles":{"B0SYNTH001":{"asin":"B0SYNTH001","title":"' + title + '"}}};</script>';
    return {
      a: { o: page(h, 'shoe', "Zentra Men's Running Shoes, Black", shoeSel('US 10', "Zentra Men's Running Shoes, Black, US 10")), tier: 'consistent', why: 'selector and item title (cart) both say US 10' },
      b: { o: page(h, 'shoe', "Zentra Men's Running Shoes, Black", shoeSel('US 10', "Zentra Men's Running Shoes, Black, US 9")), tier: 'inconsistent', why: 'US 10 selected, the item title (cart) says US 9' },
      c: { o: page(h, 'shoe', "Zentra Men's Running Shoes, Black, US 9", shoeSel('US 10')), tier: 'unchecked', why: 'only the parent page title names a size: it describes the family, no finding' },
      d: { o: page(h, 'shoe', "Zentra Men's Running Shoes", shoeSel('US 10', "Zentra Men's Running Shoes, Sizes 6-12")), tier: 'unchecked', why: 'an item title naming a range is a range mention' },
      e: { o: page(h, 'shoe', "Zentra Men's Running Shoes, Black", shoeSel('US 10', "Zentra Men's Running Shoes, Black, UK 9")), tier: 'inconsistent', why: 'another system: sizes are not converted' },
      f: { o: page(h, 'shoe', "Zentra Men's Running Shoes, Black", { ...shoeSel('US 10'), extra: child("Zentra Men's Running Shoes, Black, US 11") }), tier: 'inconsistent', why: "the child ASIN's item title (cart) says US 11" }
    };
  } },
  { layer: 'Colour name', attr: 'colour', build: (h) => ({
    a: { o: page(h, 'appN', "Zentra Men's Navy Blue Cotton Shirt", rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Navy Blue']])), tier: 'consistent', why: 'title and Colour/Color row agree' },
    b: { o: page(h, 'appN', "Zentra Men's Blue Cotton Shirt", rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Red']])), tier: 'inconsistent', why: 'blue against red' },
    c: { o: page(h, 'appN', "Zentra Men's Cotton Shirt", rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Red']])), tier: 'unchecked', why: 'only the row names a colour' },
    d: h === 'in'
      ? { o: page(h, 'appN', "Zentra Men's Gray Cotton Shirt", rows(h, [['Colour', 'Grey']])), tier: 'consistent', why: 'gray and grey are one colour' }
      : { o: page(h, 'appN', "Zentra Men's Grey Cotton Shirt", rows(h, [['Color', 'Gray']])), tier: 'consistent', why: 'gray and grey are one colour' },
    // 0.3.2 title zones: Brand + Department + Style + Colour + Size; colour words in the brand or line name are ignored.
    e: { o: page(h, 'jeans', "Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L", { byline: 'Visit the Aldoro Store', child: "Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L", variants: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: [] } } }), tier: 'consistent', why: "'Gold' is in the line name; the colour zone 'Indigo Moonrise' agrees with the swatch" },
    f: { o: page(h, 'jeans', "Red Fern Outfitters Men's Slim Jeans, Blue, 32W x 32L", { byline: 'Visit the Red Fern Outfitters Store', child: "Red Fern Outfitters Men's Slim Jeans, Blue, 32W x 32L", variants: { color_name: { selected: 'Blue', options: ['Blue'] } } }), tier: 'consistent', why: "'Red' is in the brand; the colour zone says Blue" },
    g: { o: page(h, 'jeans', "Zentra Men's Slim Jeans, 32W", { child: "Zentra Men's Slim Jeans, Black, 32W", variants: { color_name: { selected: 'Indigo', options: ['Indigo', 'Black'] } } }), tier: 'inconsistent', why: 'a real colour after the style name in the item title (cart): Black against Indigo' },
    h: { o: page(h, 'appN', 'Aurelo Black Series Cotton Shirt, Navy Blue, Medium', { byline: 'Brand: Aurelo', child: 'Aurelo Black Series Cotton Shirt, Navy Blue, Medium', variants: { color_name: { selected: 'Navy', options: ['Navy'] } } }), tier: 'consistent', why: "no department: 'Black' in the first half is the line name; 'Navy Blue' next to the size is read" },
    i: { o: page(h, 'jeans', "Zentra Men's Slim Jeans, 32W", { description: 'Available shades: red, green and white.', bullets: ['Colour: red, green or white'], variants: { color_name: { selected: 'Black', options: ['Black'] } } }), tier: 'unchecked', why: 'a bullet listing three colours is a range mention and is ignored' },
    j: { o: page(h, 'jeans', "Zentra Men's Slim Jeans, Black, 32W", { variants: { color_name: { selected: 'Blue', options: ['Blue', 'Black'] } } }), tier: 'unchecked', why: 'no item title: the parent page title describes the family and gives no finding' },
    k: { o: page(h, 'jeans', "Zentra Men's Slim Jeans, Black, 32W", { child: "Zentra Men's Slim Jeans, Blue, 32W", variants: { color_name: { selected: 'Blue', options: ['Blue', 'Black'] } } }), tier: 'consistent', why: 'item title Blue, selected Blue, parent title Black' }
  }) },
  { layer: 'Photo colour', attr: 'colour', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Cotton Shirt', { ...rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Blue']]), image: 'SYNTHBLUE01' }), photo: ph([['blue', 0.9]]), tier: 'consistent', why: 'a blue photo against a stated blue' },
    b: { o: page(h, 'appN', 'Zentra Cotton Shirt', { ...rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Red']]), image: 'SYNTHBLUE02' }), photo: ph([['blue', 0.9]]), tier: 'note', why: 'a blue photo against a stated red is only ever a note' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt', { image: 'SYNTHBLUE03' }), photo: ph([['blue', 0.9]]), tier: 'unchecked', why: 'no stated colour to compare the photo with' },
    d: { o: page(h, 'appN', 'Zentra Cotton Shirt', { ...rows(h, [[h === 'in' ? 'Colour' : 'Color', 'Multicolor']]), image: 'SYNTHBLUE04' }), photo: ph([['red', 0.4], ['blue', 0.4]]), tier: 'unchecked', why: 'multi-colour items are not compared with the photo' }
  }) },
  { layer: 'Material / composition', attr: 'material', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Cotton Shirt', rows(h, [[h === 'in' ? 'Material' : 'Fabric type', '100% Cotton']], 'facts')), tier: 'consistent', why: 'title and row agree on cotton' },
    b: { o: page(h, 'shoeN', 'Zentra Genuine Leather Formal Shoes', rows(h, [['Outer material', 'PU']], 'facts')), tier: 'inconsistent', why: 'genuine leather against PU' },
    c: { o: page(h, 'appN', 'Zentra Shirt', rows(h, [[h === 'in' ? 'Material' : 'Fabric type', '100% Cotton']], 'facts')), tier: 'unchecked', why: 'only the row states a material' },
    d: { o: page(h, 'shoeN', 'Zentra Casual Shoes', { bullets: ['Leather upper with rubber sole'], ...rows(h, [['Sole material', 'Rubber']], 'facts') }), tier: 'consistent', why: 'upper and sole are different parts: only the same part is compared' }
  }) },
  { layer: 'Dimensions / seating', attr: 'dimensions', build: (h) => (h === 'in' ? {
    a: { o: page(h, 'sofa', 'Zentra Sofa', { bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '120 x 60 x 75 cm']] }), tier: 'consistent', why: 'bullets and row agree' },
    b: { o: page(h, 'sofa', 'Zentra Sofa', { bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '130 x 60 x 75 cm']] }), tier: 'inconsistent', why: '120 against 130 is beyond 5%' },
    c: { o: page(h, 'sofa', 'Zentra Sofa', { rows: [['Product Dimensions', '120 x 60 x 75 cm']] }), tier: 'unchecked', why: 'only the row gives dimensions' },
    d: { o: page(h, 'sofa', 'Zentra Sofa', { bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '122 x 60 x 75 cm']] }), tier: 'consistent', why: '122 against 120 is within 5%' }
  } : {
    a: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['Size: 20 x 19 x 32 inches'], overview: [['Product Dimensions', '20"D x 19"W x 32"H']] }), tier: 'consistent', why: 'inches in both sources' },
    b: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['Size: 90 x 60 x 75 cm'], overview: [['Product Dimensions', '47"D x 23"W x 30"H']] }), tier: 'inconsistent', why: '47 x 23 x 30 inches is about 119 x 58 x 76 cm, not 90 x 60 x 75' },
    c: { o: page(h, 'furn', 'Zentra Dining Chair', { overview: [['Product Dimensions', '20"D x 19"W x 32"H']] }), tier: 'unchecked', why: 'only the overview row gives dimensions' },
    d: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['Size: 120 x 60 x 75 cm'], overview: [['Product Dimensions', '47.2"D x 23.6"W x 29.5"H']] }), tier: 'consistent', why: 'inches converted to cm are within 5%' }
  }) },
  { layer: 'Pack / unit count', attr: 'pack', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Cotton Shirt, Pack of 2', rows(h, [['Number of items', '2']])), tier: 'consistent', why: 'title and row agree' },
    b: { o: page(h, 'appN', 'Zentra Cotton Shirt, Pack of 2', { variants: { style_name: { selected: 'Pack of 3', options: ['Pack of 2', 'Pack of 3'] } } }), tier: 'inconsistent', why: 'title pack of 2 against selected pack of 3' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt, Pack of 2'), tier: 'unchecked', why: 'only the title gives a count' },
    d: { o: page(h, 'home', 'Zentra Bed Sheet Set', { variants: { item_package_quantity: { selected: '1', options: ['1'] } }, ...rows(h, [['Unit Count', '10.00 Count']], 'infoTable') }), tier: 'note', why: 'Unit Count counts pieces in the set: a note, never an inconsistency' }
  }) },
  { layer: 'Assembly', attr: 'assembly', build: (h) => ({
    a: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['No assembly required, comes ready to use'], ...rows(h, [['Assembly required', 'No']]) }), tier: 'consistent', why: 'bullets and row agree on ready to use' },
    b: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['No assembly required, comes ready to use'], description: 'This chair is easy to assemble in minutes with the tools included.' }), tier: 'inconsistent', why: 'no assembly against easy to assemble' },
    c: { o: page(h, 'furn', 'Zentra Dining Chair', rows(h, [['Assembly required', 'No']])), tier: 'unchecked', why: 'only the row states assembly' },
    d: { o: page(h, 'furn', 'Zentra Dining Chair', { bullets: ['Assembly required'], description: 'Free installation by technician after delivery.' }), tier: 'consistent', why: 'installation service fits assembly required' }
  }) },
  { layer: 'Care', attr: 'care', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Cotton Shirt', { bullets: ['Machine washable for easy care'], ...rows(h, [[h === 'in' ? 'Care instructions' : 'Care Instructions', 'Machine Wash']], 'facts') }), tier: 'consistent', why: 'bullets and row agree on machine wash' },
    b: { o: page(h, 'appN', 'Zentra Cotton Shirt', { bullets: ['Machine washable for easy care'], ...rows(h, [['Care instructions', 'Hand Wash Only']], 'facts') }), tier: 'inconsistent', why: 'hand wash only against machine washable' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt', rows(h, [['Care instructions', 'Machine Wash']], 'facts')), tier: 'unchecked', why: 'only the row states care' },
    d: { o: page(h, 'appN', 'Zentra Cotton Shirt', { bullets: ['Gentle hand wash recommended'], ...rows(h, [['Care instructions', 'Machine Wash']], 'facts') }), tier: 'note', why: 'two allowed methods without "only" are a note' }
  }) },
  { layer: 'Compatibility', attr: 'compat', build: (h) => ({
    a: { o: page(h, 'elec', 'Zentra Case for iPhone 14', rows(h, [['Compatible devices', 'iPhone 14, iPhone 13']])), tier: 'consistent', why: 'the title model is in the row' },
    b: { o: page(h, 'elec', 'Zentra Case for iPhone 15 Pro', rows(h, [['Compatible devices', 'iPhone 13, iPhone 14']])), tier: 'inconsistent', why: 'iPhone 15 Pro is not listed while other iPhones are' },
    c: { o: page(h, 'elec', 'Zentra Case for iPhone 14'), tier: 'unchecked', why: 'no compatibility row' },
    d: { o: page(h, 'elec', 'Zentra Case for iPhone 14', rows(h, [['Compatible devices', 'Universal, fits all smartphones']])), tier: 'consistent', why: 'a universal row covers every model' }
  }) },
  { layer: 'Electrical', attr: 'electrical', build: (h) => ({
    a: { o: page(h, 'kitchen', 'Zentra Blender 1500W', rows(h, [['Wattage', '1500 Watts']])), tier: 'consistent', why: 'title and row agree' },
    b: { o: page(h, 'kitchen', 'Zentra Blender 1500W', rows(h, [['Wattage', '1200 Watts']])), tier: 'inconsistent', why: '1500 W against 1200 W' },
    c: { o: page(h, 'kitchen', 'Zentra Blender', rows(h, [['Wattage', '1200 Watts']])), tier: 'unchecked', why: 'only the row states a wattage' },
    d: { o: page(h, 'kitchen', 'Zentra Blender 1500W', rows(h, [['Wattage', '1550 Watts']])), tier: 'consistent', why: '1550 against 1500 is within 5%' }
  }) },
  { layer: 'Warranty', attr: 'warranty', build: (h) => ({
    a: { o: page(h, 'kitchen', 'Zentra Blender', { bullets: ['1 year warranty'], ...rows(h, [['Warranty', h === 'in' ? '1 Year Manufacturer Warranty' : '1-Year Limited Warranty']]) }), tier: 'consistent', why: 'bullets and row agree' },
    b: { o: page(h, 'kitchen', 'Zentra Blender', { bullets: ['2 year warranty'], ...rows(h, [['Warranty', h === 'in' ? '1 Year Manufacturer Warranty' : '1-Year Limited Warranty']]) }), tier: 'inconsistent', why: '2 years against 1 year' },
    c: { o: page(h, 'kitchen', 'Zentra Blender', rows(h, [['Warranty', h === 'in' ? '1 Year Manufacturer Warranty' : '1-Year Limited Warranty']])), tier: 'unchecked', why: 'only the row states a warranty' },
    d: { o: page(h, 'kitchen', 'Zentra Blender', { bullets: ['12 months warranty'], ...rows(h, [['Warranty', h === 'in' ? '1 Year Manufacturer Warranty' : '1-Year Limited Warranty']]) }), tier: 'consistent', why: '12 months equals 1 year' }
  }) },
  { layer: 'Sleeve', attr: 'sleeve', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Cotton Shirt, Long Sleeve', rows(h, [['Sleeve type', 'Long Sleeve']], 'facts')), tier: 'consistent', why: 'title and row agree' },
    b: { o: page(h, 'appN', 'Zentra Cotton Shirt, Short Sleeve', rows(h, [['Sleeve type', 'Long Sleeve']], 'facts')), tier: 'inconsistent', why: 'short against long sleeve' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt', rows(h, [['Sleeve type', 'Long Sleeve']], 'facts')), tier: 'unchecked', why: 'only the row states a sleeve' },
    d: { o: page(h, 'appN', 'Zentra Cotton Shirt, 3/4 Sleeve', rows(h, [['Sleeve type', 'Long Sleeve']], 'facts')), tier: 'note', why: 'three-quarter against long is a note' },
    // 0.3.2 collective mentions: values joined as alternatives in one phrase are not a claim of either value.
    e: { o: page(h, 'appN', "Zentra Men's Crew Neck Cotton Shirt, Short or Long Sleeve", rows(h, [['Sleeve type', 'Short Sleeve']], 'facts')), tier: 'consistent', why: "'Short or Long Sleeve' is collective; the row value is in the set" },
    f: { o: page(h, 'appN', "Zentra Men's Crew Neck Cotton Shirt, Short or Long Sleeve", rows(h, [['Sleeve type', 'Sleeveless']], 'facts')), tier: 'note', why: 'the row value is outside the collective set: a Low note' },
    g: { o: page(h, 'appN', "Zentra Men's Crew Neck Cotton Shirt, Short/Long Sleeve", rows(h, [['Sleeve type', 'Short Sleeve']], 'facts')), tier: 'consistent', why: "'Short/Long Sleeve' with a Short Sleeve row" }
  }) },
  { layer: 'Closure', attr: 'closure', build: (h) => ({
    a: { o: page(h, 'shoeN', 'Zentra Lace-up Shoes', rows(h, [['Closure type', 'Lace-up']], 'facts')), tier: 'consistent', why: 'title and row agree' },
    b: { o: page(h, 'shoeN', 'Zentra Lace-up Shoes', rows(h, [['Closure type', 'Slip On']], 'facts')), tier: 'inconsistent', why: 'lace-up against slip on' },
    c: { o: page(h, 'shoeN', 'Zentra Shoes', rows(h, [['Closure type', 'Lace-up']], 'facts')), tier: 'unchecked', why: 'only the row states a closure' },
    d: h === 'in'
      ? { o: page(h, 'shoeN', 'Zentra Slip-on Shoes', rows(h, [['Closure type', 'Pull On']])), tier: 'consistent', why: 'pull on is a slip-on' }
      : { o: page(h, 'shoeN', 'Zentra Slip-on Shoes', rows(h, [['Closure type', 'Pull On']], 'facts')), tier: 'consistent', why: 'Pull On (the amazon.com row wording) is a slip-on' }
  }) },
  { layer: 'Pattern', attr: 'pattern', build: (h) => ({
    a: { o: page(h, 'appN', 'Zentra Striped Cotton Shirt', rows(h, [['Pattern', 'Striped']])), tier: 'consistent', why: 'title and row agree' },
    b: { o: page(h, 'appN', 'Zentra Plaid Cotton Shirt', rows(h, [['Pattern', 'Solid']])), tier: 'inconsistent', why: 'solid against plaid' },
    c: { o: page(h, 'appN', 'Zentra Cotton Shirt', rows(h, [['Pattern', 'Striped']])), tier: 'unchecked', why: 'only the row states a pattern' },
    d: { o: page(h, 'appN', 'Zentra Floral Cotton Shirt', rows(h, [['Pattern', 'Printed']])), tier: 'consistent', why: 'printed is compatible with floral' }
  }) },
  { layer: 'Product class', attr: 'product-class', build: (h) => ({
    a: { o: page(h, 'furn', 'Zentra Dining Chair'), tier: 'consistent', why: 'breadcrumb Chairs and title chair agree' },
    b: { o: page(h, 'furn', 'Zentra Dining Table'), tier: 'inconsistent', why: 'breadcrumb Chairs against title table' },
    c: { o: { title: 'Zentra Dining Chair' }, tier: 'unchecked', why: 'no breadcrumb: only the title names a class' },
    d: { o: { breadcrumb: h === 'in' ? ['Home & Kitchen', 'Furniture', 'Chair Covers'] : ['Home & Kitchen', 'Furniture', 'Chair Covers'], title: 'Zentra Chair Cover for Dining Chairs' }, tier: 'consistent', why: 'accessory head-noun trap: the cover, not the chair, is the product' }
  }) }
];
export const CASES = ['a', 'b', 'c', 'd'];
export const HOSTS = [
  { id: 'in', host: 'www.amazon.in', url: 'https://www.amazon.in/dp/B0SYNTH001', label: 'amazon.in' },
  { id: 'com', host: 'www.amazon.com', url: 'https://www.amazon.com/dp/B0SYNTH001', label: 'amazon.com' }
];
