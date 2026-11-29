<div align="center">

# ListingCheck

**Flags product-listing contradictions that lead to returns, right on the page.**

<img src="docs/screenshots/fit-inconsistency.png" alt="ListingCheck panel on a synthetic product page: High return risk, the product details say Regular fit but the bullets say Slim fit" width="560">

`Return-risk ranked` · `Size chart & fit feedback` · `Nothing leaves your browser`

**[Website](https://anirudhkaushik0211.github.io/ListingCheck-extension/)** · **[Install](#install)** · **[What it checks](#what-it-checks)** · [Check rules](docs/CHECKS.md) · [Changelog](CHANGELOG.md)

Chrome and Edge · amazon.in and amazon.com · Latest: 0.3.2 · Screenshots use invented products.

</div>

## Who it helps
- **Shoppers:** avoid ordering the wrong size or fit.
- **Catalogue and listing-quality teams:** find attributes that disagree inside one listing.
- **Sellers:** audit your own listings before customers do.
- **Marketplace operations:** spot the listing defects that drive returns.
- **Researchers:** study how often listings contradict themselves.

## What it checks
Each finding carries a return-risk label: High, Medium or Low.

| Layer | Example finding | Return risk |
|---|---|---|
| Size and fit | Bullets say "Slim fit"; product details say "Regular" | High |
| Size chart | Size options offer 2XL; the chart does not list it | Medium |
| Customer fit feedback | Customers say it runs small (60%); the listing gives no sizing advice | High |
| Colour, and photo colour | Title says Navy Blue; details say Red. The main photo looks another colour (note) | Medium |
| Material | Title says 100% cotton; details say polyester | Medium |
| Dimensions | Title width differs from the details width | High |
| Pack and unit count | Title says Pack of 2; details say 3 items | Medium |
| Gender and age group | Title says Men; department says Women | High |
| Care | Title says machine washable; care row says dry clean only | Low |
| Compatibility | Title lists one model; details list another | Medium |
| Electrical | Voltage or plug type differs between sources | High |
| Warranty | Bullets and details give different warranty terms | Low |
| Product class | Breadcrumb says Shirts; title says a different class of product | High |

Every rule is in [docs/CHECKS.md](docs/CHECKS.md).

## How it works
1. **Reads the page.** Selected variant, title, bullets, product-details tables, description, A+ text and breadcrumb. Of the reviews it reads only Amazon's own fit summary.
2. **Compares attribute by attribute.** The size chart is read invisibly where possible.
3. **Shows a ranked panel.** Findings sit under a pill at the bottom right, with return risk, the matching phrases and a "Why / rule used" line.

<p>
<img src="docs/screenshots/size-chart-and-fit-feedback.png" alt="ListingCheck panel on a synthetic page: customers say it runs small, and the size options offer 2XL that the size chart does not list" width="270">
<img src="docs/screenshots/checks-consistent.png" alt="ListingCheck panel on a synthetic page: 7 attributes consistent, no apparent inconsistencies" width="270">
</p>

## Privacy
ListingCheck reads the page you are on. It downloads only the product's own images from Amazon's image server (for the colour check) and the size chart from the same page; nothing is sent anywhere else.

## Limits
- Text-based checks, plus a coarse photo colour. There is no image recognition.
- Size charts that are only an image are not read.
- Seller data may be wrong, so a finding says two parts of a listing disagree, not which is right.
- Findings are "apparent inconsistencies". No accuracy claim is made, so expect false alarms and misses.

## How it was made
Specified by Anirudh Kaushik (product, checks and tests); implemented with AI coding agents.

## Install
The extension is not on any store. You load it from a folder, in two minutes.
1. On this GitHub page click **Code**, then **Download ZIP**. Unzip it somewhere you will keep it (the browser reads the folder each time it starts).
2. Chrome: open `chrome://extensions`. Edge: open `edge://extensions`.
3. Switch on **Developer mode**.
4. Click **Load unpacked**.
5. Choose the `extension` folder inside the unzipped folder.
6. Open any product page on amazon.in or amazon.com. A pill appears bottom-right; click it to open the panel.

## For developers
Needs Node 24. `npm install` once, then `npm test` (unit and jsdom tests on synthetic pages) and `npm run test:e2e` (loads the extension in installed Edge and Chrome). All test pages are synthetic: invented brands and ASINs (`B0SYNTH...`). Licence: MIT, see [LICENSE](LICENSE).

## Version history
Latest: 0.3.2, which reads titles in Brand + Department + Style + Colour + Size order (colour words in brand or line names are ignored), ignores range and collective mentions, matches offered sizes against the size chart (not the reverse) and checks the selected size against the title. 0.3.1 added popup links to the project website and GitHub. 0.3.0 added automatic size-chart reading and customer fit feedback. The full list is in [CHANGELOG.md](CHANGELOG.md).

## More projects by Anirudh

- **ClaimCheck**: Checks food-label claims on Amazon.in against India's FSSAI rules. [GitHub](https://github.com/AnirudhKaushik0211/ClaimCheck-extension)
- **listing-mismatch**: Catches product listings whose photo contradicts the text. [Site](https://anirudhkaushik0211.github.io/listing-mismatch/)

---

Built by Anirudh Kaushik, Account Consultant at Amazon, working on catalogue quality. [LinkedIn](https://www.linkedin.com/in/anirudh-kaushik0211/)  
<sub>Personal project. Not affiliated with, endorsed by, or using any data from Amazon.</sub>
