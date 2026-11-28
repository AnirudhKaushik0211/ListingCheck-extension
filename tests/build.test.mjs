import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';
import { BANNED, BANNED_ALLOWED_IN, buildAll, BUNDLES } from '../scripts/build.mjs';

function buildWith(mutate) {
  const dir = mkdtempSync(join(tmpdir(), 'lc-src-'));
  cpSync(join(ROOT, 'src'), dir, { recursive: true });
  mutate(dir);
  const out = mkdtempSync(join(tmpdir(), 'lc-out-'));
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/build.mjs'), '--out', out], { env: { ...process.env, LISTINGCHECK_SRC: dir }, encoding: 'utf8' });
  const written = readdirSync(out).length;
  rmSync(dir, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
  return { status: r.status, stderr: r.stderr, written };
}
const append = (file, text) => (dir) => writeFileSync(join(dir, file), readFileSync(join(dir, file), 'utf8') + '\n' + text + '\n');

test('every banned token fails the build and writes nothing', () => {
  for (const tok of BANNED.filter((t) => t !== 'fetch(')) {
    const r = buildWith(append('text.mjs', `export const injectedProbe = '${tok}';`));
    assert.equal(r.status, 1, tok);
    assert.match(r.stderr, /banned token/, tok);
    assert.equal(r.written, 0, tok);
  }
});
test('fetch( is allowed only in image-fetch and chart-read', () => {
  assert.deepEqual(BANNED_ALLOWED_IN, { 'fetch(': ['image-fetch', 'chart-read'] });
  const bad = buildWith(append('content.mjs', "export const probe = 'fetch(';"));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /fetch\(/);
  const bg = buildWith(append('background.mjs', "export const probe = 'fetch(';"));
  assert.equal(bg.status, 1);
  const ok = buildWith(() => {});
  assert.equal(ok.status, 0);
});
test('duplicate names and stray imports or exports fail the build', () => {
  assert.equal(buildWith(append('numbers.mjs', 'export const esc = 1;\nexport const esc2 = 2;\nexport const clip = 3;')).status, 1);
  const multi = buildWith(append('text.mjs', "import {\n  a } from './x.mjs';"));
  assert.equal(multi.status, 1);
  assert.equal(buildWith(append('text.mjs', 'export default 5;')).status, 1);
});
test('the committed bundles equal a fresh build', () => {
  const fresh = buildAll();
  for (const file of Object.keys(BUNDLES)) assert.equal(readFileSync(join(ROOT, 'extension', file), 'utf8'), fresh[file], file + ' is stale: run npm run build');
});
test('only the service worker and the content script (size-chart module) bundles contain fetch(', () => {
  for (const file of ['options.js', 'popup.js']) assert.ok(!readFileSync(join(ROOT, 'extension', file), 'utf8').includes('fetch('), file);
  assert.ok(readFileSync(join(ROOT, 'extension', 'background.js'), 'utf8').includes('fetch('));
  const content = readFileSync(join(ROOT, 'extension', 'content.js'), 'utf8');
  assert.equal(content.split('fetch(').length - 1, 1, 'exactly one fetch( in the content script');
  const sc = content.slice(content.indexOf('// ---- chart-read ----'), content.indexOf('// ---- fit-feedback ----'));
  assert.ok(sc.includes('fetch('), 'the one fetch( sits in the chart-read module');
});
test('the size-chart module may fetch only once and only with location.origin', () => {
  const twice = buildWith(append('chart-read.mjs', "export const probeTwo = 'fetch(';"));
  assert.equal(twice.status, 1);
  assert.match(twice.stderr, /chart-read: at most one fetch/);
  const noOrigin = buildWith((dir) => {
    const f = join(dir, 'chart-read.mjs');
    writeFileSync(f, readFileSync(f, 'utf8').replaceAll('location.origin', 'location.href'));
  });
  assert.equal(noOrigin.status, 1);
  assert.match(noOrigin.stderr, /location\.origin/);
});
test('no page-reading or markup-writing token in any bundle', () => {
  for (const file of Object.keys(BUNDLES)) {
    const js = readFileSync(join(ROOT, 'extension', file), 'utf8');
    for (const tok of BANNED.filter((t) => t !== 'fetch(')) assert.ok(!js.includes(tok), file + ' ' + tok);
  }
});
test('UI strings never say mismatch or fake', () => {
  for (const file of Object.keys(BUNDLES)) assert.ok(!/mismatch|fake/i.test(readFileSync(join(ROOT, 'extension', file), 'utf8')), file);
  for (const f of ['options.html', 'popup.html']) assert.ok(!/mismatch|fake/i.test(readFileSync(join(ROOT, 'extension', f), 'utf8')), f);
});
