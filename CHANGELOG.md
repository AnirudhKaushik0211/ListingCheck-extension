# Changelog
## 0.3.2
Title parsing follows Brand + Department + Style + Colour + Size order; colour words in brand or line names are ignored. Owner-approved rule fixes from live amazon.com tests; no new permissions.
### Fixed
- Title parsing follows Brand + Department + Style + Colour + Size order; colour words in brand or line names are ignored. A jeans title whose line name contains "Gold" no longer reads as a gold item. The brand comes from the byline, the Brand row or the Manufacturer row; the title colour is read only after the department and style words (or, with no department word, in the last half of the title or next to a size). A short guard list of brand and line names with colour words is an extra safety net. Size and special size type are read from the title end zone.
- Variant attributes are checked against the selected item's own title, not the family title. The page title comes from the parent ASIN, so for colour, size, size system, special size type, pack and (where it is a variation dimension) fit it is not a source. The item title of the selected child ASIN ("Item title (cart)": the page's variation data, an Item name row, or the per-variant document title; the cart is never touched), the details rows and the bullets are. Without them a variant value in the page title gives no finding.
- Fashion colour names map by their colour word ("Indigo Moonrise" is blue; rinse, stonewash and dark, medium or light wash are denim blue); bracketed qualifiers such as "(No Stretch)" are ignored.
- Range mentions: a bullet, the description or the A+ content that names two or more values of one attribute (a fit guide listing Straight, Bootcut, Relaxed, Loose and Slim, even as bare words) lists a range and gives no finding for that attribute. A+ fit guide, comparison and collection modules are ignored for conflicts. A description or A+ value is low-trust: it raises an inconsistency only when it is phrased about this product ("this jean has a slim fit"); otherwise it is at most a Low note, and for gender nothing.
- Collective mentions: values joined as alternatives in one phrase, including the title ("Short or Long Sleeve", "Black/Navy", "Slim or Regular Fit"), are not a claim of either value. They support a single value they list; a value outside the list is a Low note.
- Brand-level A+ modules ("From the brand", brand story, category tiles and carousels) describe the brand, not this product, and are no longer read. A men's jean no longer shows a gender finding from a "Women's Workwear" tile.
- Whole-unit parsing: a match inside a larger unit is not a claim ("29" in "29W x 30L", "stretch" in "non-stretch", "Gold" in "Gold Label", a word inside a model number), and the phrase shown is the whole unit ("women's workwear", not "women's w").
### Changed
- The size chart check now matches offered sizes against the chart, not the reverse. Chart sizes that are not offered give no finding. Sizes are matched in the same system and label as the buyer sees them, with no conversion between systems or between letters and numbers; a chart without the listing's size system is High ("Listing says 'UK 8' (Selected size) — but the size chart lists only EU sizes.").
- Waist x inseam sizes ("29W x 30L", "29 x 30", "38/34", "W38 L34") are one label. They are matched against W x L chart labels, against a waist and inseam grid by axis, or against a waist-only chart by waist. A chart layout that is not understood gives "Can't check size chart sizes — size chart layout not understood." instead of a finding. Several missing sizes show three, then "(+N more)".
### Added
- Selected size and item title (`size-title`, High): the size in the selector must be the size the item title (cart) or a Size row names. A different size, or a size in another system, is an apparent inconsistency; a range ("Sizes 6-12") gives no finding.
## 0.3.1
The toolbar popup now links to the project website and GitHub, with the version number. No new permissions; no change to checks or rules.
### Added
- Popup links to the project website and GitHub: one small muted line under the feedback button, "Project website · Source on GitHub · v0.3.1". Links open in a new tab, only the two project URLs are allowed, and they work with the keyboard.
## 0.3.0
Automatic size-chart reading and customer fit feedback, on Amazon.in and Amazon.com. The three owner-approved rule fixes from 0.2.0 stay on both hosts.
Design rule (owner): never show the user UI they did not ask for just so the tool can validate. The size chart is read invisibly first; a brief flash is only a last-resort fallback.
### Added
- Automatic size-chart reading on apparel and footwear pages that have a size-chart table or link, after the main panel renders (the panel is updated in place; a page navigation cancels the work; under about 2 s added):
  - A (invisible): a chart the page already holds (a table in the page, also in a hidden pop-up preload, a template or a data attribute). If the page's own size-chart trigger carries a URL, one read-only GET of that exact URL, only to the page's own origin (`www.amazon.in` or `www.amazon.com`), no extra parameters, once per page. No new host permission.
  - B (invisible): the page's own pop-up is opened while everything it adds stays `visibility:hidden`, the table is read, the pop-up is closed with its own close control and inline styles, body classes, focus and scroll position are restored.
  - C (last resort): a normal open and immediate close. The whole visible window, from the click to the pop-up being gone, is capped at 440 ms and measured (a pop-up that ignores its close button is removed), same restoring. Only used when B opened something but found no chart.
  - Only a link or button that cannot navigate or submit is clicked. The selected size and variant are never touched.
- Parsing: size labels (rows, or a two-axis chart with sizes across the top), measurement types (chest, waist, hip, inseam, foot length and others), units (cm or inches) and the size system (US, UK, EU, IN) from the chart title or header.
- Four size-chart checks: `chart-coverage` (Medium: offered sizes missing from the chart, or chart sizes not offered: note), `chart-system` (High: chart system differs from the listing's without a conversion: apparent inconsistency), `chart-special` (Medium: Petite, Plus or Tall against the chart's labels: note), `chart-units` (Low: chart units not converted against the listing's: note). A chart that is only an image gives "Size chart is an image; not read" (no OCR).
- Customer fit feedback (`fit-feedback`, High): reads Amazon's own fit summary (fit histogram text, the "Fit to Size Sentiment" row, the fit sentence of "Customers say"). "Runs small" or "Runs large" with no sizing advice, or advice that differs, is a note ("Customers say it runs small (62%); the listing gives no sizing advice. This is customer feedback, not a listing statement."); the listing's own "size up" advice matching is consistent; "True to size" is consistent, unless the listing advises sizing up or down: that contradiction is a Medium-risk note ("Listing advises sizing up (Bullets) - but customers say it fits true to size."). Individual reviews are never read.
- Option "Read size charts automatically" (default on) in the options page.
- Build: `fetch(` is now allowed in exactly one more module, `chart-read`, once, and only together with `location.origin`; any other use fails the build.
- Tests: chart parsing and strategy tests (invisible open: styles, focus and scroll restored), check tests for each outcome, content-script integration, a new layer matrix (5 layers x 2 hosts x 4 cases, in tests/layer-matrix-v3.test.mjs), and end-to-end scenarios in Edge and Chrome (tests/e2e/size-chart.e2e.mjs).
### Fixed
- Size options on live inline twisters (`.swatch-title-text-display`) were not read on either site, so the size layers had no size options on real pages. "3X-Large" and "4X-Large" are now 3XL and 4XL.
### Changed
- Owner-approved message format for every finding, built in one place (`src/message.mjs`): "Listing says '<A>' (<source A>) — but '<B>' (<source B>).", one line on why it matters for returns, at most one specific caveat (description or A+ only, photo colour, customer feedback, out-of-stock chart sizes, Unit Count), the Return risk as a small label. Consistent: "✓ <Attribute>: consistent across <sources>." Not checkable: "Can't check <attribute> — <reason>." The generic "This may have an explanation..." sentence is removed. Snapshot tests pin the message of every layer-matrix cell on both hosts (tests/snapshots/messages.json).
- When the chart was read automatically, the 0.2.0 `size-chart` check stands down so a page never shows two verdicts for one chart. When reading is off, or nothing was read, it works as before.
- The test counts changed: 24 attributes (was 19); version 0.3.0.
### Privacy and permissions
No new permission and no new host. The content script's only network request is the optional same-origin GET above; it reads the product's size chart from the same Amazon page and nothing is sent anywhere else. The options page switch turns all size-chart reading beyond the page's own text off.
### Limits
Image charts are not read. The fit summary is read only when Amazon has loaded it into the page; the percentage histogram is matched by its text because it was not present on the live pages inspected.

## 0.2.0
Adds Amazon.com. Apart from the three owner-approved rule fixes below, which apply to both sites, Amazon.in behaviour is unchanged from 0.1.0.
### Added
- Runs on `www.amazon.com`, `amazon.com` and `m.amazon.com` product pages, with the same product URL forms and the same excluded paths (cart, checkout, buy, sign-in, account, orders, `gp/css`, wishlist, registry, search, deals, goldbox, bestsellers, reviews) as Amazon.in. Other Amazon countries are not matched.
- Amazon.com details areas: Product details bullets, Product information tables, Product overview and the product-facts expander; invisible direction marks in labels and values are removed.
- US sizes: a bare size number on Amazon.com is read as US; US shoe sizes with group words and width letters ("US Men's 10.5", "10 M US", "Big Kid 5.5"); size words ("Large", "X-Large") become letter sizes for the size chart comparison.
- Units: inch quote marks in dimensions (`20"D x 19"W x 32"H`); item weight in lb, oz, kg and g compared within 5% on Amazon.com.
- Category: the Amazon.com root "Clothing, Shoes & Jewelry" no longer makes every apparel page footwear.
- Tests: 64 Amazon.com URL rows (positive and negative) plus 7 rows for other Amazon hosts that must not match, Amazon.com unit and jsdom tests, a layer coverage matrix (20 layers, 2 hosts, 4 cases each) and Amazon.com end-to-end pages in Edge and Chrome.
### Rule fixes on both sites (owner-approved)
These three defect fixes apply to Amazon.in and Amazon.com alike. The same false alarms occurred on Amazon.in (for example the 0.1.0 live smoke 'Selected pack says 1, Unit Count says 10.00 Count'). Nothing else changes on Amazon.in.
- Pack size: the Unit Count row is never the cause of an apparent inconsistency. It often counts pieces in a set, so a different count is a note. See docs/CHECKS.md, section 9.
- Product class: synonyms are one class (polo = polo shirt, tee = t-shirt, sneaker = trainers, sofa = couch, bed frame = bed). Sibling classes (henley and t-shirt, shoes and sandals) are a note with Low return risk; only a clear cross-class conflict (chair and table, shirt and trousers) is High.
### Changed
- Layer matrix pages carry no unrelated findings; the matrix asserts the exact clean badge for consistent cells.
- Name "ListingCheck for Amazon"; the live smoke script takes `--site` and `--asins` and lists which layers fired on real pages.
### Privacy and permissions
No new permission. The content script now also matches the three Amazon.com hosts. The image host stays `https://m.media-amazon.com/images/I/*` only: live Amazon.com pages serve their main image from it.

## 0.1.0

First build. A new local extension for Chrome and Edge (Manifest V3) that flags apparent inconsistencies inside one Amazon.in listing.

### Added

- Nineteen checks: fit class, special size type, size system, size advice, size chart against size options, gender and age group, dimensions and seating capacity, product class, electrical specs, colour name (with the main photo), material and composition, pack size, accessory compatibility, care instructions, warranty, pattern, sleeve, closure, assembly. Rules and normalisation tables are in `docs/CHECKS.md`.
- Return risk labels (High, Medium, Low) from one table. The badge counts High and Medium findings when any exist, Low findings otherwise, `✓ N attributes consistent` when nothing is found, and `Nothing checkable` when nothing could be compared.
- Page reader for the title, bullets, product details tables and expanders, description, A+ text, breadcrumb, variant selectors, size-chart table and main image.
- Negation, comparison, disclaimer, question and gift-wording filters. Benefit of the doubt: neighbouring classes and vague wording are notes, one source is never a verdict, weak description and A+ evidence carries a variant caution.
- Local main-photo colour check (k-means in CIELAB on a 96 px copy, near-white background and skin tones removed). It can produce a note and never an inconsistency.
- Shadow DOM badge and panel, "Wrong flag?" local feedback and a JSON export (`listingcheck-feedback/1`), an options page with one setting (check the main photo colour).
- Build with a banned-token check (`innerHTML`, `fetch(` outside the image module and others), unit and jsdom tests on synthetic fixtures, PNG-based photo tests, real Edge and Chrome end-to-end tests, and a read-only live smoke script that writes its report outside the repository.

### Privacy and permissions

Nothing leaves the browser except loading the product's own main image from Amazon's image server for the colour check. Permissions: `storage` and the host `https://m.media-amazon.com/images/I/*`. No `offscreen` permission: the service worker decodes the image with `createImageBitmap` and `OffscreenCanvas`.

### Known limits

- Text only plus a coarse photo colour; no on-device image classifier (v2 may revisit it).
- English pages only. Image-only size charts are not read.
- The design's rule for an alpha size against a bare number without a size chart is not implemented (too noisy).
- Weak colour mentions in bullets count only when the clause names a colour, shade or hue.
- Selector names for the twister and the size-chart fallback are best effort until checked on live pages.
- "Set of N" with N of 6 or more reads as a count of pieces, not of packs.
- The category rule drops the root "Home & Kitchen" before matching kitchen and home, and treats any "Furniture" path as furniture.
