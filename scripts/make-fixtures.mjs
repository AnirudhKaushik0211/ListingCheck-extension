// Writes tests/fixtures/synthetic/*.html from tests/helpers/fixtures.mjs. Synthetic pages only (invented brands, ASINs B0SYNTH...).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIXTURES } from '../tests/helpers/fixtures.mjs';
import { pageHtml } from '../tests/helpers/page.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tests', 'fixtures', 'synthetic');
mkdirSync(out, { recursive: true });
for (const [name, desc] of Object.entries(FIXTURES)) writeFileSync(join(out, name + '.html'), pageHtml(desc) + '\n');
console.log(`fixtures: wrote ${Object.keys(FIXTURES).length} pages to ${out}`);
