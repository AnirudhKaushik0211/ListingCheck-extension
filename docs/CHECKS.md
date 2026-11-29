# ListingCheck checks: rules and normalisation tables
**Design rule (owner, 0.3.0): never show the user UI they did not ask for just so the tool can validate.** Anything ListingCheck needs to read that the page only shows on a click (the size chart) must be read invisibly first. A brief flash is allowed only as a fallback, after the invisible ways have failed.

Every check reads one attribute from every source on the page, normalises the values and compares them. The result is one finding per attribute. Findings are framed as an **apparent inconsistency** or a **note**, never as an accusation. Seller data may be wrong, a listing may mix variants, and descriptions often describe another variant. None of this is an accuracy claim.

## How a finding reads (owner-approved, 0.3.0)
Every card is built by one formatter, `src/message.mjs`, in a short "X vs Y" form. The checks below decide the tier; the formatter only words it.
| Part | Form | Example |
|---|---|---|
| Headline | `Listing says '<value A>' (<source A>) — but '<value B>' (<source B>).` or `... — but <plain clause>.` | Listing says 'Slim fit' (Bullets) — but 'Regular' (Product details: Fit type). / Listing says 'UK 8' (Selected size) — but the size chart is in US sizes, with no conversion. / Customers say it runs small (62%) — but the listing gives no sizing advice. |
| Why | one plain line on why it matters for returns | Buyers may pick the wrong size. |
| Caveat | at most one, only when relevant | Description and A+ text may cover other variants. / Read from the main photo; lighting can shift colours. / From customer reviews, not the listing. / Some chart sizes may be out of stock. / Unit Count often counts the pieces in a set, not the packs sold. |
| Return risk | a small label | Return risk: High |
| Consistent | `✓ <Attribute>: consistent across <sources>.` | ✓ Fit: consistent across Title and Product details: Fit type. |
| Not checkable | `Can't check <attribute> — <reason>.` | Can't check fit — only one source states it. |
The symbol on the card (`!` apparent inconsistency, `i` note) and the badge words keep the tier. The generic sentence "This may have an explanation..." is gone. The "Why / rule used" section still carries each rule's full text. The message for every layer-matrix cell is pinned in `tests/snapshots/messages.json` (tests/messages.test.mjs). Saved "Wrong flag?" records store the headline as shown.
## Common rules

**Sources.** Variant selectors (selected colour, size, style, pattern, pack), product details rows, title, bullets, description, A+ content, breadcrumb, and a size chart table when present. Each source has a level: `variant` (details rows and selectors follow the selected child ASIN) or `product` (title, bullets, description, A+, breadcrumb, and the Generic name, Item name, Item type name and Product type rows). Description and A+ are *weak* sources.

**Tiers.**

| Tier | Meaning | Shown as |
|---|---|---|
| `inconsistent` | Two sources state values the check treats as exclusive | Apparent inconsistency |
| `note` | The sources differ in a way that may be legitimate | Note |
| `consistent` | At least two different sources gave comparable readings and all agree | Counted in "N attributes consistent" |
| `unchecked` | Not enough usable evidence, or the check does not apply | Under "Not checkable" |

**Generic decision (`decide`).** Readings are grouped by attribute and part. A group needs readings from at least two different sources. Each cross-source pair gets a relation: `same`, `compatible`, `adjacent` or `conflict`. Any conflict gives `inconsistent`, else any adjacent pair gives `note`, else `consistent`. Two weak sources (description against A+) demote a conflict to adjacent. A pair with one weak source keeps its relation and adds the caution "Descriptions sometimes cover other variants; check the product details."

**Title zones (0.3.2).** Amazon apparel titles follow Brand + Department + Style name + Colour + Size + Special size type. The brand comes from the byline ("Visit the X Store", "Brand: X"), the Brand row and, as a fallback, the Manufacturer row, and is stripped from the start of the title (case and punctuation do not matter). Everything before the first department word (Men's, Mens, Women's, Womens, Boys, Girls, Unisex, Kids, Big Kids, Little Kids, Toddler, Baby, Juniors, Maternity) is the brand or line name when that word is in the first 60% of the title. With no department word, only the last half of the title (after the brand), or the text next to a size token such as "32W x 30L", "Medium" or "Size 10", is read for colour. A colour word in the brand or line name ("Gold Label", "Red Fern") is always ignored and gives no finding of any tier. A short list of brand and line names that contain colours (Gold Label, Red Tape, Blue Star, Black Diamond, Green Tea, Silver Jeans, White Stag) is masked as an extra safety net. Size and special size type are read from the title only after the brand (the end zone).
**Range mentions (0.3.2, every attribute).** A bullet, or the description or A+ content as a whole, that names two or more distinct values of one attribute (two fits, two colours, two materials) lists a range or collection: none of its values are used, and that attribute gets no finding from it ("range mention, ignored"). A fibre composition ("60% cotton, 40% polyester") is one claim, not a range. A+ content that carries a fit guide, comparison or collection module ("fit guide", "find your fit", "compare", "collection", "our fits") is ignored for conflicts. The description and A+ content are low-trust: a single value there raises an apparent inconsistency only when it is phrased about this product ("this jean", "these pants", "our slim fit jean"); otherwise the pair is at most a Low-risk note with the variant caution, and for gender it gives nothing. Fit names in the description or A+ content count as a range even as bare words ("Straight", "Slim", "Loose"). Image grids of fit labels are not read (text only).
**Collective mentions (0.3.2, every source including the title).** Values joined as alternatives in one phrase ("short or long sleeve", "short/long sleeve", "short & long sleeves", "slim or regular fit", "black/navy", "cotton or linen") are one collective mention, not a claim of either value. A shared head noun after the last value is spread over the values ("short or long sleeve" reads "short sleeve or long sleeve"). A collective mention supports a single value it lists (consistent); a single value outside the list is a Low-risk note, never an inconsistency. This applies to sleeve, fit, colour, material, closure, pattern and size type; gender already reads "Men's and Women's" as unisex.
**Parent and child titles (0.3.2).** The page title comes from the parent ASIN and describes the whole product family. For variant attributes it is never a comparison source: colour (when the page has a colour selector), size and size system (size selector), pack (pack selector), special size type (a dimension that names Plus, Petite, Tall and similar) and fit (where it is a variation dimension, such as `fit_type` or a style dimension of fits). The item title of the selected child ASIN, labelled "Item title (cart)", is read without touching the cart, from the page's embedded variation data for this ASIN, an Item name row, or the per-variant document title ("<title> at Amazon ... store", "Amazon.com: <title>: <store>") when it names the same product and differs from the page title. It is used, together with the details rows and the bullets, for variant attributes only. Without these sources a variant value in the page title gives no finding. Other attributes (material, product class, gender, care, warranty, and fit where it is not a dimension) keep using the page title.
**Whole-unit parsing (0.3.2, every free-text check).** Before a match is accepted, the clause is split into units: waist x inseam sizes ("29W x 30L", "29 x 30", "29Wx30L"), size + system ("US 10"), ranges ("6-12", "S-XXL"), numbers with units ("100%", "25g", "32 inch", "10.00 Count"), modifier compounds ("non-stretch", "sugar-free", "leather-look"), possessives ("women's"), model numbers and SKUs ("AB-29X"), and brand or line names from the guard list. A match that lies inside a larger unit is not a claim, and the phrase shown is widened to the whole unit and word. Matching uses word boundaries only. The parser is rule-based and local (`src/units.mjs`).
**Brand-level A+ modules (0.3.2).** A+ modules that describe the brand rather than this product are not read: `#aplusBrandStory_feature_div`, brand-story and carousel blocks, and modules headed "From the brand", "Brand story", "Our story", "Explore more", "Shop the collection", "Shop by category", "Our categories", "More from" or "Visit the store".
**Clause filters.** Free text is split into clauses. A clause is ignored when it is a question or matches the disclaimer list (`disclaimer`, `may contain`, `actual product`, `also available`, `available in`, `variant(s)`, `colour may vary`, `model is wearing`, `gift for`, `perfect gift`, `size chart`, `tolerance` and similar). A match is ignored when `not`, `no`, `never`, `without`, `doesn't`, `don't` appears in the 20 characters before it, or when `unlike`, `compared to`, `than`, `versus`, `instead of`, `similar to`, `looks like`, `feels like`, `better than` and similar appears before it in the clause. `non-`, `un-` and `anti-` directly before a material or pattern word also block it ("non-leather"). Phrases that carry their own negator ("no assembly required") are matched as whole phrases first.

**Category scoping.** Only checks that apply to the page category run.

| Check | Categories |
|---|---|
| fit-class, size-type, size-system, size-title, size-advice, size-chart, chart-coverage, chart-system, chart-special, chart-units, fit-feedback, gender-age | apparel, footwear |
| sleeve | apparel |
| closure | apparel, footwear |
| pattern, care | apparel, footwear, home |
| dimensions | furniture, home, kitchen |
| assembly | furniture, home |
| compat | electronics |
| electrical | electronics, kitchen, home |
| colour, material, pack, warranty, product-class | all |

The Amazon.com root "Clothing, Shoes & Jewelry" is dropped before the footwear row too, because "Shoes" in that root would make every apparel path footwear. The category comes from the breadcrumb in this order: footwear, apparel, furniture, electronics, kitchen, home, other. A path under "Furniture" is always furniture (so "Shoe Racks" is not footwear). The root "Home & Kitchen" is dropped before the kitchen and home rows, so a bedding path is home, not kitchen. With no breadcrumb the category comes from the title's head noun.

## Return risk table

Assigned only in `src/risk.mjs`. A test compares this table with the code.

| Attribute | Return risk |
|---|---|
| `fit-class` | High |
| `size-type` | High |
| `size-system` | High |
| `size-title` | High |
| `size-advice` | High |
| `size-chart` | High |
| `chart-coverage` | Medium |
| `chart-system` | High |
| `chart-special` | Medium |
| `chart-units` | Low |
| `fit-feedback` | High |
| `gender-age` | High |
| `dimensions` | High |
| `product-class` | High |
| `electrical` | High |
| `colour` | Medium |
| `material` | Medium |
| `pack` | Medium |
| `compat` | Medium |
| `care` | Low |
| `warranty` | Low |
| `pattern` | Low |
| `sleeve` | Low |
| `closure` | Low |
| `assembly` | Low |

Rationale: wrong size or fit is the largest single return reason for apparel and footwear, and gender and age group decide the size scale. Furniture and home items come back when they do not fit the space or seat fewer people. A class that differs from the breadcrumb is a "not as described" return. A wrong voltage or plug makes an electrical item unusable. Colour, material, pack and compatibility leave the item usable but different from expectation. Care, warranty, pattern, sleeve, closure and assembly are rarely the only reason for a return. Gender and age group, product class, electrical, sleeve, closure and assembly are the author's assignment and are easy to change in one table.

## Display rule

Findings with tier `inconsistent` or `note` are sorted by risk (High, Medium, Low), then tier (inconsistent first), then the fixed check order.

| Case | Condition | Badge | Panel |
|---|---|---|---|
| A | any High or Medium finding | counts of High and Medium only, e.g. `1 high-risk, 2 medium-risk inconsistencies` | High and Medium cards expanded; Low findings in a collapsed "Low-risk notes (N)"; then collapsed "Consistent attributes" and "Not checkable" |
| B | only Low findings | e.g. `2 low-risk notes` | Low cards listed normally; collapsed "Consistent attributes" and "Not checkable" |
| C | nothing found, some consistent | `✓ N attributes consistent` | short statement; collapsed groups |
| D | nothing | `Nothing checkable` | collapsed "Not checkable" with reasons |

When all groups share a tier the tier word is said once (`1 high-risk, 2 medium-risk inconsistencies`); when tiers differ each group carries its own (`1 high-risk inconsistency, 1 medium-risk note`).

## 1. Fit (`fit-class`)

Sources: selected option of a fit selector (style, fit type), the `Fit type` / `Fit` row, title, bullets, description, A+, Generic name and Item name rows.

| Class | Phrases |
|---|---|
| skinny | skinny, super skinny, drainpipe |
| slim | slim, slimmer |
| tailored | tailored, tailor-made |
| regular | regular, classic, standard, straight, true |
| relaxed | relaxed, loose, comfort, comfy, easy, baggy, roomy |
| oversized | oversized, over-sized, oversize, boxy |

In free text a term counts only as `<term> fit`, `<term> cut` or `<term> fitting`, except the bare words `relaxed`, `loose`, `oversized`. Bare "regular" counts only in a Fit row or a fit selector. So "regular wash" and "slim wallet" are not fits.

Selector disambiguation: a selector dimension whose options contain `plus`, `petite`, `tall`, `big & tall`, `maternity` or `extended` is a size-type dimension and gives no fit reading. Otherwise a dimension with `slim`, `skinny`, `relaxed`, `loose`, `oversized` or `tailored` among its options is a fit dimension; only its *selected* option is a claim.

| Pair | Relation |
|---|---|
| same class | same |
| skinny / slim, relaxed / oversized | adjacent |
| tailored with slim, regular or skinny | adjacent |
| every other pair | conflict |

## 2. Special size type (`size-type`)

Sources: size-type selector, `Special size type` / `Size type` / `Size category` rows, title, bullets, description, A+.

| Class | Phrases |
|---|---|
| regular | "regular", "standard" (selector or row only) |
| plus | plus, extended, curvy, xl+ ; free text: "plus size", "extended sizes" |
| petite | petite |
| tall | tall (free text: "tall size", "tall fit") |
| big_tall | big & tall, big and tall |
| maternity | maternity, pregnancy |

Relations: same is same; plus with big_tall, and tall with big_tall, are adjacent; every other different pair conflicts. Extra rule (apparel only): when any source reads `plus` and the size list has at least 3 parseable sizes and none is above the usual range (alpha 3XL or larger, or a bare number of 40 or more), the result is a note ("the listed sizes stop at XXL").

## 3. Size system (`size-system`)

Sources: selected size, size option list (when no size is selected), `Size` / `Size system` / `Size standard` / `Size map` rows, title, bullets, description. Only sizes that name a system count: `UK 8`, `8 UK`, `US 9`, `EU 42`, `UK/India 8`, `IND 8`. Bare numbers and alpha sizes carry no system on Amazon.in.

**Amazon.com (0.2.0).** A bare number in the selected size or in a `Size` row is read as a US size, so "10" against a title that says "UK 10" is a conflict. Alpha sizes still carry no system. US shoe sizes may carry a group word and a width letter: `US Men's 10.5`, `10.5 M US`, `9 W US`, `Big Kid 5.5`, `Little Kid 13`, `Toddler 9`; half sizes are read. US apparel sizes (`XS` to `XXL`, numeric `0` to `24`, `32W x 30L`, `32x30`) are read as sizes, and the size words `Small`, `Medium`, `Large`, `X-Large`, `XX-Large` are turned into letter sizes (on Amazon.com pages only) so the size chart comparison works. `US 10` against `UK 9` (men's) and `EU 44` against `US 10` are compatible by the offsets below.

| Pair | Relation |
|---|---|
| same system (India counts as UK) | same |
| a clause on the page names both systems ("UK 8 / US 9") | compatible |
| different systems, same number, no stated conversion | conflict |
| different numbers within the usual offsets: US = UK + 1 (men) or + 2 (women); EU = UK + 34 (men) or + 33 (women); tolerance 1 | compatible |
| different systems, other numbers, or a system-only reading | adjacent |

Not implemented in v1: the design's rule 4 (an alpha size in one source against a bare number in another gives a note when there is no size chart). It was dropped as too noisy.

## 3a. Selected size and item title (`size-title`, 0.3.2)
The size in the size selector must be the size named by the item title of the selected child ASIN ("Item title (cart)", see Parent and child titles) and by a Size row. The page title comes from the parent ASIN and is not used. A different size in the same system ("US 10" against "US 9") or a size in another system ("US 10" against "UK 9") is an apparent inconsistency, High risk: sizes are not converted, because buyers cannot see that equivalence. Labels match when they differ only in spelling (XL = X-Large, XXL = 2XL, "32W x 30L"). A letter size counts only as a whole comma or dash segment ("..., Navy, Medium"), so "Large Logo Tee" is not a size. A title that names a range or several sizes ("Sizes 6-12", "S-XXL", "US 8 or 9") lists the range and gives no finding. No item title or Size row, or no size in them: not checkable. Message: "Listing says 'US 10' (Size selector) — but 'UK 9' (Item title (cart))."
## 4. Size advice (`size-advice`)

Sources: bullets, description, A+, title.

| Class | Phrases (regex families) |
|---|---|
| runs-small | runs small, fits small/snug/tight, size up, order a size up, go a size up, take a size up |
| runs-large | runs large/big, fits large/loose/bigger, size down, order a size down |
| true | true to size, fits as expected, fits perfectly |

Clauses that are conditional ("if you are between sizes, size up", "for a looser fit", "if you prefer") are ignored, as are negated and compared wording ("does not run small", "runs smaller than ordinary brands"). Any runs-small or runs-large reading is a **note** (High risk: the label does not match the fit). A `true` reading from another source against it is an apparent inconsistency. `true` alone gives no finding.

## 5. Size chart against size options (`size-chart`)

Compares chart sizes (first column of a size-chart table) with the offered sizes of the size selector (XXL = 2XL). Both need at least 3 entries. Offered sizes missing from the chart are an apparent inconsistency. Matching is forward only (0.3.2): the chart is the brand's full size list and the selector shows only this listing's sizes, so chart sizes that are not offered give no finding. Otherwise consistent. An alpha chart against numeric options is "not checkable: system differs". A missing chart is "not checkable: no size chart table". A chart that exists only as an image is not read.

## 6. Gender and age group (`gender-age`)

Sources: `Department`, `Target gender`, `Gender`, `Target audience`, `Age group`, `Age range` rows; the breadcrumb (a segment that starts with the group); title (any group word); bullets and description (only `for <group>` and `<group>'s <noun>`).

| Class | Words |
|---|---|
| men | men, men's, mens, man, male, gents, gentlemen |
| women | women, women's, womens, woman, ladies, lady, female |
| unisex | unisex, gender neutral; men and women together |
| boys / girls | boy(s), girl(s); boys and girls together read as kids |
| kids | kid(s), children, child, toddler (unisex with child reads as kids) |
| baby | baby, babies, infant, newborn |

| Pair | Relation |
|---|---|
| same | same |
| kids with boys or girls | compatible |
| unisex with any single group | adjacent |
| baby with kids, boys or girls | adjacent |
| men/women with each other, or with boys/girls/kids/baby; boys with girls | conflict |

"Gift for her" style wording is removed by the clause filter.

## 7. Colour (`colour`)

One finding that combines the stated colour name and the main photo.

| Family | Names |
|---|---|
| black | black, jet, ebony, onyx |
| white | white, ivory, snow, off white |
| grey | grey, gray, silver, charcoal, slate, graphite, gunmetal, steel grey |
| brown | brown, tan, chocolate, coffee, espresso, walnut, cognac, mocha, chestnut, bronze, cocoa, wenge, teak |
| beige | beige, cream, khaki, taupe, sand, camel, nude, natural |
| red | red, maroon, burgundy, wine, crimson, cherry, scarlet |
| orange | orange, rust, coral, peach, terracotta |
| yellow | yellow, mustard, gold, golden, lemon |
| green | green, olive, emerald, lime, sage, mint, forest, bottle green, mehendi |
| blue | blue, navy, navy blue, teal, turquoise, cyan, aqua, cobalt, denim, indigo, azure, sky blue, royal blue |
| purple | purple, violet, lavender, plum, lilac, mauve |
| pink | pink, rose, rose gold, magenta, fuchsia, blush |
| multi | multi, multicolour, assorted, mixed, rainbow, multiple |

Multi-word names match first. `natural` and `nude` count only in a swatch or Colour row. A colour word followed by `table`, `mug`, `glass`, `maker`, `oil`, `juice`, `tea`, `lamp` and similar is not a colour ("Coffee Table", "Wine Glass"); `cherry`, `rose`, `walnut` before `wood` are not colours; "ice cream" is not cream.

Fashion colour names map by their colour-bearing word: "Indigo Moonrise" is blue; rinse, stonewash, dark wash, medium wash and light wash are denim blue; charcoal is grey; khaki and camel are beige; tan is brown. A bracketed qualifier such as "(No Stretch)" is ignored.
Sources: selected swatch (or the twister script as a fallback), `Colour` row, the title colour zone only (0.3.2: after the brand, department and style words, the first comma or dash segment that names a colour, never the brand or line name; see Title zones; on a page with a colour selector the item title (cart) is read this way and the page title is not used), bullets that say `colour: <name>` (strong) and bullets that contain the word colour, shade or hue next to a colour name (weak, a note at most).

Relation: sets that share a family are same. Disjoint sets with a neighbouring pair (white~beige, beige~brown, grey~black, red~pink, red~orange, orange~yellow, yellow~beige, purple~pink, blue~green, blue~purple) are adjacent. Multi-colour against one colour is adjacent. Anything else is a conflict, except that weak readings never conflict.

**Photo colour (local, no model).** The main image is loaded by the service worker (only `https://m.media-amazon.com/images/I/*`), drawn at 96 px, and analysed as follows. Pixels with alpha below 128, or with L at least 90 and chroma at most 10 in CIELAB (near-white), are background. If fewer than half the border pixels are background the photo has a busy background and is not compared. If under 8% of pixels (or under 200) remain it is a tiny foreground. Skin-tone pixels (YCbCr 77..127 / 133..173 plus an RGB test) are removed; if too few remain the photo is skin-dominated. The rest (at most 4000 samples) is clustered with k-means in Lab (k up to 6, farthest-point start, 12 iterations); each cluster maps to the nearest of 12 prototype colours (chroma under 10 maps to black, grey or white by lightness); shares are summed per family.

Decision: the stated colour is the first of the swatch, the Colour row or the title. If it names two or more families it is treated as multi-colour and not compared; white is not compared (white on white); beige, brown, orange and pink are not compared when skin share is 10% or more. The dominant set is the top 3 families with a share of at least 15%. If the stated family, or a neighbouring family, is in it the photo agrees. Otherwise the result is a note: "Main photo looks blue (62%); the listing says red." with the caution that the photo can show another variant. The tier is clamped to `note` in one place (`clampPhoto`): the photo never produces an inconsistency.

## 8. Material (`material`)

Sources: `Material`, `Material type`, `Material composition`, `Fabric`, `Fabric type`, `Outer material`, `Upper material`, `Inner/Lining material`, `Sole material`, `Frame/Seat/Top/Base/Leg/Cover/Filling material` rows, title, bullets, description, A+.

**Parts.** A reading belongs to a part: from the row label, or from a part noun right after the material ("leather upper", "rubber sole", "metal legs") or before `of/from` ("sole made of rubber"). Only the same part is compared. In apparel and footwear the main material, upper, outer and shell are one part; the sole, lining and so on are separate. In furniture, kitchen and home `main` is compared only with `main`.

| Family | Class | Phrases |
|---|---|---|
| leather | genuine (strong) | genuine leather, real leather, full grain, top grain, pure leather, cow leather, cowhide, buffalo leather, suede, nubuck |
| leather | synthetic (strong) | PU leather, faux leather, synthetic leather, vegan leather, artificial leather, leatherette, pleather, PVC leather, rexine, imitation leather, leather-look |
| leather | bare | leather |
| wood | engineered (strong) | engineered wood, MDF, particle board, HDHMR, MDP, pre-laminated board, laminated board, composite wood, processed wood, plywood |
| wood | solid (strong) | solid wood, solid sheesham, sheesham, teak wood, mango wood, acacia wood, solid oak, rubberwood, rosewood |
| wood | bare | wood, wooden |
| metal | stainless (strong) | stainless steel, SS 304, SS 202, inox |
| metal | other | mild steel, steel, aluminium, iron, brass, copper, zinc, metal |
| polymer | classes | ABS, polypropylene, polycarbonate, PVC, PU, EVA, TPR, rubber, plastic |
| fibre | each fibre | cotton (and denim), polyester, nylon, viscose, rayon, wool, acrylic, elastane, spandex, lycra, linen, silk, modal, bamboo, jute |
| other | one class each | glass, ceramic or porcelain, marble or granite, foam |

Words followed by `finish`, `look`, `print`, `coated`, `polish` and similar ("wood finish") are not materials.

| Pair (same part) | Relation |
|---|---|
| same class | same |
| leather bare with genuine | compatible |
| leather genuine with synthetic | conflict |
| leather bare with synthetic | adjacent |
| synthetic leather with PU or PVC | compatible |
| wood bare with solid or engineered | compatible |
| wood solid with engineered | conflict |
| steel bare with stainless or mild steel; metal bare with any metal | compatible |
| two different non-bare metals | conflict |
| sole part: rubber, TPR, EVA, PU, PVC, plastic among themselves | compatible |
| other different polymers | adjacent |
| different fibres, when neither source also names the other | conflict |
| different families | compatible when either source names both families; conflict when one reading is strong and both sources are details rows, selectors or the title; otherwise adjacent |

**Composition.** Components are read as `60% Cotton` or `Cotton 60%`, with part labels `Outer:`, `Shell:`, `Body:`, `Lining:`, `Filling:`. The same fibre with shares that differ by more than 1 point across sources, "100% X" against a blend ("cotton blend", "poly cotton") or against a composition without X are apparent inconsistencies. A fibre listed twice with different shares in one composition is an apparent inconsistency. Shares of one part that do not add up to 100 (within 1) are a note; so is a single component below 100%.

## 9. Pack size (`pack`)

Sources: title, bullets, the `Number of items`, `Unit count`, `Item package quantity`, `Number of pieces` and `Quantity` rows (plain counts only; "500 Gram" is not a count), and the selected variant.

| Pattern | Kind |
|---|---|
| pack of N, N-pack, combo of N, N sets/units/nos, N x 100 g, 100 g x N | pack |
| set of N (N below 6) | pack |
| set of N (N of 6 or more), N pcs, N pieces, N count | pieces |
| `Number of items`, `Quantity` rows | either |
| `Number of pieces` row | pieces |
| `Unit count` row | unitcount (see below) |
| `Item package quantity` row | pack |

**Unit Count (0.2.0).** On Amazon the `Unit Count` row often counts the pieces in a set (screws in a kit, a 10-piece set) and not the number of products sold, so it is never the cause of an apparent inconsistency. When it differs from another count (selected pack, title, bullets, rows) the pair is a note: "Unit Count often counts the pieces in a set rather than the number of products sold." Equal counts are still consistent. An inconsistency appears only when the title, bullets or selected variant themselves give different pack or set counts (for example title "Pack of 2" against selected "Pack of 3"); the headline then quotes those two sources, and the Unit Count note stays in the details. The live smoke of 0.1.0 showed "Selected pack says 1, Unit Count says 10.00 Count" as an inconsistency; 0.2.0 makes it a note. This is an owner-approved rule fix that applies to both amazon.in and amazon.com.

Number words (one to twenty, dozen, half dozen, single, twin, triple, quad) become digits. "3 in 1" is not a pack. `pair`: for socks, earrings, ear studs, gloves, cufflinks, stockings, anklets and mittens "N pairs" is 2N items; for other items it is N pairs and differs from a plain count only as a note.

Relation: equal counts same; a `unitcount` reading against a different count adjacent; pair against a plain count adjacent; `either` against `pack` conflict, against `pieces` adjacent; same kind with different counts conflict; pack against pieces adjacent.

## 10. Dimensions and seating (`dimensions`)

Seating: `N seater`, `3+1+1 seater` (sum), `seats N`, `seating capacity N`, `N person`, and the `Seating Capacity` / `Number of seats` rows. A clause with `with N chairs/stools/pouf/ottoman/cushions` is skipped. Different counts conflict.

Dimensions: `L x W x H` triples with a unit (mm, cm, m, inch, ft, and the quote mark as in `20"D x 19.6"W x 32.2"H`; a trailing unit applies to all three; axis letters allowed), single labelled axes, and the dimension rows. Triples are compared as sorted lists in centimetres, within 5% (at least 1 cm). The same numbers within 2% in different units (cm against inches) are an apparent inconsistency with an extra sentence. Clauses containing mattress, cushion, seat height/depth/width, drawer, inner, internal, inside, compartment, clearance, gap, leg height or arm are skipped. Readings without a unit are not compared.

**Amazon.com weights (0.2.0).** Only on Amazon.com pages, the `Item Weight`, `Product Weight` and `Weight` rows and free text such as "weight: 2 lbs" or "weighs 12 oz" are read as weights, converted to grams (1 lb = 453.6 g, 1 oz = 28.35 g, kg and g as written) and compared within 5%. Different weights are an apparent inconsistency. Package, packaging, shipping, gross and net weights are ignored. Amazon.in pages read no weights, as in 0.1.0.

## 11. Product class (`product-class`)

Sources: the last one or two breadcrumb segments, the `Item Type Name`, `Generic Name`, `Product type` and `Item name` rows, and the title's head noun. The head phrase is the title cut at the first of ` for `, ` with `, ` in `, ` by `, a dash, a comma, a pipe, a bracket or ` + `. The head noun is the rightmost product noun that is not preceded by a number ("4 chairs"). Nouns joined by `cum`, `and`, `&`, `+` or placed side by side are all kept ("Sofa Cum Bed").

| Dept | Group | Leaf classes (nouns) |
|---|---|---|
| footwear | footwear | shoes, sandals (floaters, flip flops, slides, slippers), boots, heels, flats |
| apparel | tops | tshirt (tee, t-shirt), polo (polo shirt), henley (henley shirt), shirt, kurta, top, sweater, jacket |
| apparel | bottoms | jeans, trousers, shorts, leggings |
| apparel | dresses | dress, saree, lehenga |
| apparel | innerwear | socks, innerwear |
| furniture | seating | chair, sofa, stool, bench |
| furniture | tables | table (dining, coffee, side, study, desk, console) |
| furniture | beds | bed (bed frame, platform bed), mattress |
| furniture | storage | wardrobe, shelf (rack, shoe rack), cabinet |
| kitchen | cookware | cookware, drinkware, storage, appliance |
| electronics | accessories | cable, charger, case, audio |
| home | decor | lamp (table lamp, light), curtain, cushion, rug, bedsheet, decor |

**Synonyms and risk.** Words in one leaf are the same class and give no finding: polo = polo shirt, tee = t-shirt = tshirt, henley = henley shirt, sneaker = sneakers = trainers, sofa = couch, bed frame = bed. A polo or henley named anywhere in the head phrase counts as that class ("Polo Shirts Casual Collared Shirt" is a polo). Classes in the same group (henley and t-shirt, shoes and sandals, chair and stool) are siblings: a note with **Low** return risk. Only classes in different groups (chair and table, sofa and bed, shirt and trousers, shoe and wardrobe) are an apparent inconsistency with **High** return risk.

**Accessory heads:** cover, cushion, lamp, rack, stand, holder, organiser, mat, pad, polish, cleaner, brush, spray, cream, laces, insole, horn, bag, box, tree, hanger, protector, leg(s), wheel(s), caster(s), slider(s), cap(s). When the rightmost noun is an accessory head the class is "accessory of <modifier>": "Chair Cover" is a cover for a chair, "Table Legs" are legs of a table. Whole phrases in the leaf table win ("table lamp" is a lamp, "shoe rack" is a shelf, "cushion cover" is a cushion).

| Pair | Relation |
|---|---|
| class sets intersect | same |
| both main classes, same group (shoes and sandals) | adjacent |
| both main classes, different groups (chairs and tables, sofa and bed) | conflict |
| an accessory whose modifier is the other class | adjacent |
| an accessory against an unrelated class | conflict |
| two accessories with the same head | same; otherwise adjacent |
| either side empty or unknown | skipped |

## 12. Electrical (`electrical`)

Sources: `Voltage`, `Input/Operating/Rated voltage`, `Wattage`, `Power`, `Power consumption`, `Rated power`, `Output wattage`, `Plug type` rows, title, bullets, description. Voltage: single values and ranges; overlapping intervals (within 5%) are same, disjoint are conflict. Wattage: within 5% same, else conflict (kW is 1000 W). Kinds: `input` (input, rated, consumption), `output` (output, charging), else unspecified; pairs of two different known kinds are not compared; an unspecified reading against a kinded one that differs is adjacent. Plug: 2-pin against 3-pin conflicts.

## 13. Compatibility (`compat`)

Sources: `Compatible devices`, `Compatible with`, `Compatible phone models`, `Compatibility`, `Model compatibility`, `Designed for` rows against models named in the title and bullets after `for`, `compatible with`, `fits`, `designed for`. Models are read from a bounded brand list (iPhone, iPad, MacBook, AirPods, Galaxy, OnePlus, Redmi, Realme, OPPO, vivo, POCO, Pixel, Moto, Samsung, Xiaomi, Mi, Nothing) plus number and suffix (Pro, Pro Max, Plus, Ultra, Lite, FE, Mini, Max); `iPhone 13/14/15` expands. A title model missing from the row while the row lists other models of that brand is an apparent inconsistency; if the row names no model of that brand it is a note. Universal, all smartphones, most phones, all devices and Android cover every model. Connector sets (Lightning, USB-C, micro-USB, MagSafe) that are disjoint between title and row conflict.

## 14. Care (`care`)

Each source gives allowed and forbidden methods (machine wash, hand wash, dry clean, wipe). `hand wash only` allows hand wash and forbids machine wash and dry clean; `dry clean only` forbids machine and hand wash; `do not machine wash` and `do not dry clean` forbid. A method allowed by one source and forbidden by another conflicts. Two sources with different allowed methods, neither saying "only", are adjacent.

## 15. Warranty (`warranty`)

Reads `N year(s)/month(s) warranty`, `warranty period: N years`, `lifetime warranty`, `no warranty` and a bare length in a Warranty row, converted to months, per part (main, battery, accessories, adapter, charger, motor, compressor, panel, cable, pump). Clauses with extended, optional, additional, "if you register" or "available" are ignored. Different lengths for the same part conflict.

## 16. Assembly (`assembly`)

| Class | Phrases |
|---|---|
| ready | no assembly required, without assembly, ready to use, pre-assembled, fully assembled, comes assembled, assembly: not required |
| required | assembly required, requires assembly, self assembly, DIY assembly, easy to assemble, easy assembly, some assembly, knock-down, flat-pack, "not pre-assembled" |
| service | free installation, installation by the technician/company/seller, carpenter will assemble, free assembly |

Plus the `Assembly required` row (Yes or No). Ready against required conflicts; service is compatible with required and adjacent to ready.

## 17. Sleeve, closure and pattern (`sleeve`, `closure`, `pattern`)

**Sleeve** (apparel): full (full, long), half (half, short, cap), three_quarter (3/4, elbow length), sleeveless (sleeveless, tank top, no sleeves), vague ("regular/standard/normal sleeve", from a row only). Full, half and sleeveless conflict with each other; three_quarter is adjacent to full and half and conflicts with sleeveless; a vague row value against an explicit length is adjacent.

**Closure** (apparel and footwear): zip, button, lace_up, slip_on, velcro, buckle, snap, drawstring. Free text must be explicit (`lace-up`, `slip-on`, `velcro`, `zip-up`, `zip closure`, `button-down`, `button closure`, `buckle closure`, `drawstring`). Lace-up, slip-on and velcro conflict with each other; zip with button, and buckle with slip-on, are adjacent. Any other difference conflicts only when a row names one closure and the text names another with the word closure or fastening; otherwise it is adjacent.

**Pattern** (apparel, footwear, home): solid (solid colour/pattern/design/print, solid before a garment noun, plain), striped, checked (checked, checks, plaid, gingham, tartan, houndstooth), floral, polka_dot, geometric, animal, printed (printed, print, graphic, motif, tie-dye, paisley, camouflage). `solid` before wood, steel, metal and similar is not a pattern; a clause that is solid and mentions contrast, collar, cuff, trim, piping, logo or chest ignores its stripe or print words; `check` as a verb is not a pattern. Solid conflicts with any pattern; striped and checked are adjacent; printed is compatible with floral, polka_dot, geometric and animal; other different patterns conflict.

**Waist x inseam sizes (0.3.2).** When most offered sizes are waist x inseam labels ("29W x 30L", "29 x 30", "38/34", "W38 L34"), each is one label and is never split into a bare waist. Layouts: most chart labels are W x L labels with more than one inseam: an offered size is covered by its exact label (cosmetic spelling only), a waist the chart lists under other lengths is not flagged (the other lengths may sit in a second table), and only a waist missing from every label is reported; W x L labels that all carry one inseam, or labels that are waist numbers: the waist must be listed, and the inseam must be on the chart's inseam axis (an Inseam column or the numbers across the top of a waist x inseam grid) when that axis has at least two values; a waist-only chart ignores the length. Any other layout: not checkable, "size chart layout not understood"; a failed parse never flags offered sizes. The message quotes the offered labels as shown, at most three and then "(+N more)" (the full list is under "Why / rule used"): "Size options offer '40W x 34L', '42W x 34L' (+1 more) — but the size chart has no waist 40, 42." Only the sizes the selector visibly lists are offered sizes (greyed-out unavailable options included); values that exist only in the page's variation data are not.
## 18. Size chart read automatically (0.3.0): `chart-coverage`, `chart-system`, `chart-special`, `chart-units`
Apparel and footwear pages only, when the page has a size-chart table or a size-chart link or button. The chart is read after the main panel has rendered and the panel is updated in place; a page navigation cancels the work. Added time stays under about 2 s. The option "Read size charts automatically" (options page, default on) switches strategies A2, B and C off; a table already in the page is then still compared by the size chart check of section 5.
**Reading, invisible first.**
| Strategy | What it does | Visible to the user |
|---|---|---|
| A | Reads a chart the page already holds: a table in the DOM (also inside a hidden pop-up preload, a `template`, or HTML in a `data-a-popover` or `data-a-modal` attribute). If the page's own size-chart trigger carries a URL, one read-only GET of that exact URL, only to `location.origin`, no extra parameters, once per URL per page. | No |
| B | Clicks the page's own size-chart trigger while a MutationObserver keeps everything the click adds `visibility:hidden` and `pointer-events:none` (set before the browser paints), reads the table, closes the pop-up with its own close control (Escape as a fallback) and restores the inline styles, body and html classes, focus and scroll position. | No |
| C | The same click and read without hiding, then an immediate close and the same restoring. Used only when B opened something but found no chart, and only within the time budget. The whole window from the click to the pop-up being gone is capped at 440 ms (waits at most 280 ms for the chart, then at most 100 ms for the pop-up's own close; a pop-up that is still open is removed), measured and reported as isibleMs, so any flash is shorter than 500 ms. The time budget for starting C is 1.5 s after the read began. | A brief flash |
The trigger is clicked only when a click cannot navigate or submit (a `javascript:` or `#` link, a button outside a form, or an element with `a-popover` or `a-modal` actions). Carousel tabs named "Size Chart" are not triggers. The selected size and variant are never touched. The report says which strategy read the chart.
**What is parsed.** Size labels (first column, or the header row of a two-axis chart that has sizes across the top and measurements down the side), measurement types (chest, waist, hip, inseam, foot length, shoulder, sleeve, neck, length), units from the headers (`(in)`, `(cm)`), the size system from the chart title or header (US, UK, EU, IN or India; a shoe chart with "US Size" and "EU Size" columns names both) and the special size type from the title and labels. Labels such as Large, X-Large and XXL are read as L, XL and 2XL. A chart that exists only as an image is listed under Not checkable as "Can't check size chart sizes — size chart is an image; not read."; there is no OCR.
**Checks.**
| Check | Result |
|---|---|
| `chart-coverage` (Medium) | Forward matching only (0.3.2): each offered size must appear in the chart in the same size system and label as the buyer sees it. An offered size missing from the chart: note. Chart sizes that are not offered give no finding (out-of-stock or unlisted sizes are normal). Normalisation is cosmetic only (case, spacing, hyphens, XL = X-Large = Extra Large, 2XL = XXL). There is no conversion between letter sizes and numbers (an offered M against a chart of numbers only is a note) or between systems: a UK size is covered only by a UK label or a UK column next to EU, and an offered size in a system the chart does not show at all is reported once, by `chart-system`. Fewer than 2 offered sizes of one kind: not checkable. |
| `chart-system` (High) | The chart's system (US, UK, EU, IN) differs from every size system the listing states (selected size, size rows, title, bullets; a bare number on Amazon.com is US): apparent inconsistency, "Listing says 'UK 8' (Selected size) — but the size chart lists only EU sizes." Why it matters: buyers can't tell which chart row fits them. Sizes are not converted between systems (0.3.2), even when the listing states a conversion. A chart that lists the listing's system in any column is consistent. |
| `chart-special` (Medium) | The listing states Petite, Plus, Tall or Big and Tall and the chart is labelled Regular or another type: note. The same type: consistent. A chart with no size-type label: not checkable. |
| `chart-units` (Low) | The chart is in inches only and the listing states its body measurements (chest, waist, hip, length, inseam, foot) in centimetres only, or the reverse: note. Package and item dimension rows are ignored. |
When the chart was read, the 0.2.0 `size-chart` check stands down so a page never shows two verdicts for the same chart. When reading is off, unread or the page has no chart, `size-chart` works as before on any table it finds.
## 19. Customer fit feedback (`fit-feedback`, 0.3.0)
Reads Amazon's own summary of what customers say about the fit, on either host. Individual reviews, questions and answers are never read. Three places, in this order: the fit histogram (text such as "Runs small 62%" or "62% say it runs small", outside any review), the "Fit to Size Sentiment" row of the product facts (for example "Runs Slightly Large", "fits true to size"), and the fit sentence of the "Customers say" summary (the panel `rh_controls_aspect_N` whose header reads "N customers mention fit"; only the sentence that starts "Customers"). Live pages checked: Amazon.com shows the sentiment row and the "Customers say" fit panel; the percentage histogram was not seen on the live pages inspected, so it is read by its text pattern. A summary sentence with hedging ("mixed opinions", "some ... others") is mixed and not compared. A sentence with no size direction is not compared.
| Customers say | Listing's size advice | Result |
|---|---|---|
| Runs small or runs large (a stated % is shown) | none | Note: "Customers say it runs small (62%) — but the listing gives no sizing advice." with the caveat "From customer reviews, not the listing." |
| Runs small or large | says another fit, or the opposite direction | Note naming the listing's wording |
| Runs small | "size up" or "runs small" | Consistent: "✓ Customer fit feedback: listing advises sizing up (...), matching customer feedback that it runs small (62%)." |
| Runs large | "size down" or "runs large" | Consistent, same pattern with sizing down |
| True to size | none, or "true to size" | Consistent, no finding (supports the listing) |
| True to size (the one Medium case of this layer) | advises sizing up or down ("size up", "runs small, order one size bigger") | Medium-risk note (not High): "Listing advises sizing up (Bullets) - but customers say it fits true to size." with the caveat "From customer reviews, not the listing." |
| Mixed, unclear or nothing found | any | Not checkable |
The headline starts "Customers say" and the caveat reads "From customer reviews, not the listing.", so it is never mistaken for a listing statement. The finding is never an apparent inconsistency.
## Amazon.com (0.2.0)
ListingCheck runs on `www.amazon.com`, `amazon.com` and `m.amazon.com` as well as the three Amazon.in hosts. Other Amazon countries (co.uk, de, ca and so on) and the retired `smile.amazon.com` are not matched.
**Product pages and excluded paths.** The same product forms (`/dp/`, `/<slug>/dp/`, `/gp/product/`, `/gp/aw/d/`, `?asin=`) and the same excluded paths (cart, checkout, buy, sign-in `ap`, your-account, orders, `gp/css`, wishlist, registry, search `/s`, deals, goldbox, bestsellers, product-reviews) on every host. The manifest patterns and the in-script guard are kept equal by `tests/manifest.test.mjs` over a shared URL table.
**Details areas read.** Product details bullets (`#detailBullets_feature_div`, `#detailBulletsWrapper_feature_div`), the Product information tables (`#productDetails_techSpec_section_1`, `#productDetails_detailBullets_sections1` and the others listed for Amazon.in), the Product overview (`#productOverview_feature_div`) and the product-facts expander (`#productFactsDesktopExpander`). Row names seen on live Amazon.com pages and used by the checks: Department, Color, Material, Fabric type, Care instructions, Closure type, Outer material, Sole material, Inner material, Product Dimensions, Item Weight, Item model number, Brand, Style. Invisible left-to-right and right-to-left marks around labels and values are removed.
**Selectors.** Live inline twisters label swatches with `.swatch-title-text-display` (read since 0.3.0 on both sites; `.swatch-title-text` is still read). `#variation_color_name`, `#variation_size_name`, `#native_dropdown_selected_size_name` and the inline twister (`inline-twister-expanded-dimension-text-color_name` and `size_name`).
**Spelling.** Colour rows and labels read `Color` and `Colour`; gray and grey are one colour; center and centre, fiber and fibre, jewelry and jewellery do not change a class, material or category.
**Units.** Inches, feet, pounds and ounces are converted to metric before comparing (tolerance 5%, at least 1 cm for lengths). Weight comparison applies to Amazon.com only.
**Gender and age.** Men's, Women's, Boys, Girls, Unisex, Big Kids, Little Kids, Toddler and Baby. Boys or Girls with Kids are compatible; Unisex with a single group is a note; Baby with Kids is a note.
**Image host.** The main image of an Amazon.com product page is on `m.media-amazon.com` (the `landingImage`, `data-old-hires` and `hiRes` values were checked on three live pages). `images-na.ssl-images-amazon.com` also appears in Amazon.com page source but not as the main image, so it is not allowed and the host permission is unchanged.
**Warranty, care and assembly.** The phrase lists already cover US English ("1-year limited warranty", "machine washable", "assembly required").
## Known limits

Text only plus a coarse photo colour. English pages only. Size charts that are images are not read (no OCR). The size chart is read only when the page has a chart table or a size-chart link; the customer fit summary only when Amazon has loaded it into the page. Variant-level rows and parent-level text can legitimately differ. The twister fallback for the selected colour is best effort. Selector and row names come from ClaimCheck's proven reader and the page structure as documented; gaps found in the live smoke test become defects for v2.
