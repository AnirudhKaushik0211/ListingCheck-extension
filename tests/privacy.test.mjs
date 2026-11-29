import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';
import { FIXTURES } from './helpers/fixtures.mjs';
import { pageHtml } from './helpers/page.mjs';

const tracked = () => {
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', 'ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
  return r.stdout.split('\n').map((s) => s.trim()).filter((f) => f && /\.(?:mjs|js|json|html|css|md|txt)$/.test(f) && !f.startsWith('package-lock'));
};
test('no real ASIN-like identifier in any tracked or untracked-unignored file', () => {
  for (const f of tracked()) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const m of text.matchAll(/\bB0[A-Z0-9]{8}\b/g)) assert.match(m[0], /^B0SYNTH/, `${f}: ${m[0]}`);
  }
});
test('the only image-server URLs are the allowlist, the manifest, the CSP and synthetic ids', () => {
  const allowed = new Set(['extension/manifest.json', 'src/image-allow.mjs', 'extension/content.js', 'extension/background.js']);
  for (const f of tracked()) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const m of text.matchAll(/media-amazon\.com\/images\/I\/([A-Za-z0-9._%,+-]*)/g)) {
      const id = m[1];
      if (allowed.has(f) || f.endsWith('.md')) continue;
      assert.ok(id === '' || id.startsWith('SYNTH') || id.startsWith('$'), `${f}: ${m[0]}`);
    }
  }
});
test('committed fixtures equal the generator output', () => {
  for (const [name, desc] of Object.entries(FIXTURES)) assert.equal(readFileSync(join(ROOT, 'tests/fixtures/synthetic', name + '.html'), 'utf8'), pageHtml(desc) + '\n', name);
});
test('the live smoke report is never inside the repository', () => {
  const files = tracked();
  assert.ok(!files.some((f) => /live-smoke.*\.(?:md|json)$/.test(f)));
  const script = readFileSync(join(ROOT, 'scripts/live-smoke.mjs'), 'utf8');
  assert.match(script, /refuses to write/i);
});
