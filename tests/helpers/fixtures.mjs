// Synthetic page descriptions. Invented brands (Zentra, Aldoro) and products; image ids start with SYNTH. No real Amazon text.
const APP = ['Clothing & Accessories', 'Men', 'Shirts'];
const SHOE = ['Shoes & Handbags', 'Shoes', "Men's Shoes"];
const FURN = ['Home & Kitchen', 'Furniture', 'Living Room Furniture', 'Chairs'];
const ELEC = ['Electronics', 'Mobile Accessories', 'Cases & Covers'];
const KITCH = ['Home & Kitchen', 'Kitchen & Dining', 'Mixer Grinders'];
// Amazon.com paths and pages (0.2.0).
export const APP_COM = ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Shirts'];
export const SHOE_COM = ['Clothing, Shoes & Jewelry', 'Men', 'Shoes', 'Athletic', 'Running'];
export const FURN_COM = ['Home & Kitchen', 'Furniture', 'Dining Room Furniture', 'Chairs'];
export const FIXTURES = {
  'apparel-fit-conflict': { breadcrumb: APP, title: "Zentra Men's Relaxed Fit Cotton Shirt", child: "Zentra Men's Relaxed Fit Cotton Shirt", variants: { style_name: { selected: 'Slim', options: ['Regular', 'Slim', 'Relaxed'] } }, bullets: ['Soft cotton shirt for daily wear'], rows: [['Department', 'Men']] },
  'apparel-consistent': {
    breadcrumb: APP, title: "Zentra Men's Regular Fit Navy Blue Cotton Shirt, Long Sleeve, Pack of 2", image: 'SYNTHNAVY01',
    bullets: ['100% Cotton fabric for all day comfort', 'Regular fit with a classic cut', 'Pack of 2 shirts'],
    rows: [['Fit type', 'Regular'], ['Department', 'Men'], ['Material composition', '100% Cotton'], ['Colour', 'Navy Blue'], ['Number of items', '2'], ['Sleeve type', 'Long Sleeve'], ['Pattern', 'Solid']]
  },
  'apparel-mixed': {
    breadcrumb: APP, title: "Zentra Men's Solid Slim Fit Cotton Shirt, Pack of 2",
    bullets: ['Comfortable everyday shirt'],
    rows: [['Fit type', 'Relaxed'], ['Department', 'Men'], ['Material', '100% Polyester'], ['Number of items', '3'], ['Pattern', 'Striped']]
  },
  'apparel-low-only': {
    breadcrumb: APP, title: "Zentra Men's Checked Shirt, 3/4 Sleeve",
    bullets: ['Comfortable everyday shirt'],
    rows: [['Department', 'Men'], ['Pattern', 'Striped'], ['Sleeve type', 'Long Sleeve']]
  },
  'apparel-size-advice': { breadcrumb: APP, title: "Zentra Men's Shirt", bullets: ['This shirt runs small, so order a size up.'] },
  'apparel-size-chart-gap': { breadcrumb: APP, title: "Zentra Men's Shirt", sizeChart: ['S', 'M', 'L', 'XL'], variants: { size_name: { selected: 'M', options: ['S', 'M', 'L', 'XL', 'XXL'] } } },
  'apparel-size-system': { breadcrumb: SHOE, title: "Zentra Men's Running Shoes US 8", child: "Zentra Men's Running Shoes US 8", variants: { size_name: { selected: 'UK 8', options: ['UK 7', 'UK 8', 'UK 9'] } } },
  'apparel-gender-conflict': { breadcrumb: APP, title: "Zentra Women's Cotton Shirt", rows: [['Department', 'Men']] },
  'apparel-composition': { breadcrumb: APP, title: 'Zentra Shirt', rows: [['Material composition', '60% Cotton, 30% Polyester']] },
  'footwear-material-conflict': { breadcrumb: SHOE, title: 'Zentra Genuine Leather Formal Shoes', bullets: ['Classic formal shoes'], rows: [['Outer material', 'PU'], ['Sole material', 'Rubber']] },
  'footwear-material-parts': { breadcrumb: SHOE, title: 'Zentra Casual Shoes', bullets: ['Leather upper with rubber sole'], rows: [['Sole material', 'Rubber']] },
  'footwear-closure': { breadcrumb: SHOE, title: 'Zentra Lace-up Shoes', rows: [['Closure type', 'Slip On']] },
  'furniture-class-conflict': { breadcrumb: FURN, title: 'Zentra Dining Table', bullets: ['Sturdy table for the dining room'], rows: [['Material', 'Engineered Wood']] },
  'furniture-dimensions': { breadcrumb: FURN, title: 'Zentra Sofa', bullets: ['Size: 120 x 60 x 75 cm'], rows: [['Product Dimensions', '130 x 60 x 75 cm']] },
  'furniture-seater': { breadcrumb: FURN, title: 'Zentra 6 Seater Sofa Set', rows: [['Seating Capacity', '4']] },
  'furniture-assembly': { breadcrumb: FURN, title: 'Zentra Sofa', bullets: ['No assembly required, comes ready to use'], description: 'This sofa is easy to assemble in minutes with the tools included.' },
  'furniture-accessory-traps': { breadcrumb: ['Home & Kitchen', 'Furniture', 'Chair Covers'], title: 'Zentra Chair Cover for Dining Chairs', bullets: ['Stretchable chair cover'] },
  'electronics-compat': { breadcrumb: ELEC, title: 'Zentra Case for iPhone 15 Pro', rows: [['Compatible devices', 'iPhone 13, iPhone 14']] },
  'electronics-electrical': { breadcrumb: ['Electronics', 'Chargers'], title: 'Zentra Charger 1500W', rows: [['Wattage', '1200 Watts']] },
  'kitchen-warranty': { breadcrumb: KITCH, title: 'Zentra Mixer Grinder', rows: [['Warranty', '1 Year Manufacturer Warranty']], bullets: ['2 year warranty'] },
  'pack-words': { breadcrumb: APP, title: 'Zentra Shirt (Pack of 2)', variants: { style_name: { selected: 'Pack of 3', options: ['Pack of 2', 'Pack of 3'] } } },
  'colour-multi': { breadcrumb: APP, title: 'Zentra Blue Striped Shirt', child: 'Zentra Blue Striped Shirt', variants: { color_name: { selected: 'Multicolor', options: ['Multicolor', 'Blue'] } } },
  'negations-disclaimers': {
    breadcrumb: APP, title: "Zentra Men's Relaxed Fit Shirt",
    bullets: ['This is not a slim fit', 'Unlike slim fit jeans this stretches', 'Also available in slim and regular fit', 'Does not run small'],
    rows: [['Fit type', 'Relaxed'], ['Department', 'Men']]
  },
  'photo-colour-red': { breadcrumb: APP, title: "Zentra Men's Red Cotton Shirt", image: 'SYNTHNAVY02', rows: [['Colour', 'Red'], ['Department', 'Men']] },
  'photo-colour-blue': { breadcrumb: APP, title: "Zentra Men's Blue Cotton Shirt", image: 'SYNTHNAVY03', rows: [['Colour', 'Blue'], ['Department', 'Men']] },
  xss: { breadcrumb: APP, title: "Zentra <img src=x onerror=alert(1)> Men's Slim Fit Shirt <script>alert(2)</script>", child: "Zentra <img src=x onerror=alert(1)> Men's Slim Fit Shirt <script>alert(2)</script>", variants: { style_name: { selected: '<b>Relaxed</b>', options: ['<b>Relaxed</b>'] } }, rows: [['Fit type', '<i>Relaxed Fit</i>']] },
  'com-fit-conflict': { breadcrumb: APP_COM, title: "Zentra Men's Slim Fit Cotton Shirt", facts: [['Fit type', 'Relaxed'], ['Fabric type', '100% Cotton']], detailBullets: [['Department', 'mens']] },
  'com-size-system': { breadcrumb: SHOE_COM, title: "Zentra Men's Running Shoes, US 8", child: "Zentra Men's Running Shoes, US 8", variants: { size_name: { selected: 'UK 8', options: ['UK 7', 'UK 8', 'UK 9'] } }, detailBullets: [['Department', 'mens']] },
  'com-dimensions': { breadcrumb: FURN_COM, title: 'Zentra Dining Chair', bullets: ['Size: 90 x 60 x 75 cm'], overview: [['Brand', 'Zentra'], ['Product Dimensions', '47"D x 23"W x 30"H']] },
  // 0.3.2: a jeans page whose line name holds a colour word, an A+ fit guide and a brand-story module; the item title (cart) is in the variation data.
  'com-title-zones': {
    breadcrumb: ['Clothing, Shoes & Jewelry', 'Men', 'Clothing', 'Jeans'], byline: 'Visit the Aldoro Store', title: "Aldoro Gold Label Men's Athletic Taper Jeans", child: "Aldoro Gold Label Men's Athletic Taper Jeans, Indigo Moonrise, 32W x 30L",
    twister: { color_name: { selected: 'Indigo Moonrise (No Stretch)', options: ['Indigo Moonrise (No Stretch)', 'Black Rinse'] }, size_name: { selected: '32W x 30L', options: ['30W x 30L', '32W x 30L', '34W x 32L'] } },
    facts: [['Fit type', 'Straight']], detailBullets: [['Department', 'mens']],
    extra: '<div id="aplus"><div class="aplus-module"><h3>Find your fit</h3><p>Straight fit: sits at the waist. Bootcut: flares at the hem. Relaxed fit: room through the seat. Loose fit: roomy all over. Slim fit: close to the leg.</p></div><div class="aplus-module"><h3>From the Brand</h3><p>Shop Women\'s Workwear and more.</p></div></div>'
  },
  'com-consistent': {
    breadcrumb: APP_COM, title: "Zentra Men's Regular Fit Navy Blue Cotton Shirt, Short Sleeve, Pack of 2", image: 'SYNTHNAVY04',
    bullets: ['100% Cotton fabric for all day comfort', 'Regular fit with a classic cut', 'Pack of 2 shirts'],
    twister: { color_name: { selected: 'Navy Blue', options: ['Navy Blue', 'Gray'] }, size_name: { selected: 'Large', options: ['Small', 'Medium', 'Large', 'X-Large'] } },
    detailBullets: [['Department', 'mens'], ['Item model number', 'ZT-100']],
    overview: [['Brand', 'Zentra'], ['Color', 'Navy Blue'], ['Pattern', 'Solid'], ['Number of items', '2']],
    facts: [['Fabric type', '100% Cotton'], ['Care instructions', 'Machine Wash'], ['Fit type', 'Regular'], ['Sleeve type', 'Short Sleeve']]
  },
  'com-details-rows': {
    breadcrumb: ['Clothing, Shoes & Jewelry', 'Women', 'Clothing', 'Dresses'], title: "Zentra Women's Gray Cotton Dress",
    detailBullets: [['Department', 'womens'], ['Item model number', 'ZD-77']],
    overview: [['Brand', 'Zentra'], ['Color', 'Gray'], ['Material', 'Cotton'], ['Style', 'Casual'], ['Closure Type', 'Zipper']],
    infoTable: [['Fabric Type', '95% Cotton, 5% Elastane'], ['Care Instructions', 'Hand Wash Only']],
    facts: [['Closure type', 'Pull On']]
  },
  'com-unit-count': { breadcrumb: ['Home & Kitchen', 'Storage & Organization'], title: 'Zentra Hardware Organizer Kit', variants: { item_package_quantity: { selected: '1', options: ['1'] } }, overview: [['Brand', 'Zentra']], infoTable: [['Unit Count', '10.00 Count']] },  empty: { title: 'Zentra Mystery Item' }
};
