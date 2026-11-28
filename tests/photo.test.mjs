import test from 'node:test';
import assert from 'node:assert/strict';
import { analysePixels } from '../src/photo-analyse.mjs';
import { decidePhoto } from '../src/checks/colour.mjs';
import { clampPhoto } from '../src/finding.mjs';
import { validatePhoto } from '../src/photo-client.mjs';
import { decodePng, downscale, encodePng, navyShirtPng, redChairPng, multiColourPng, whiteOnWhitePng, busyBackgroundPng, skinPng } from './helpers/png.mjs';

const analyse = (png) => {
  const img = decodePng(png);
  const small = downscale(img, 96);
  return analysePixels(small.rgba, small.width, small.height, { width: img.width, height: img.height });
};
const share = (res, f) => (res.families.find((x) => x.family === f) || { share: 0 }).share;

test('png helper round trips pixels', () => {
  const rgba = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 128, 7, 8, 9, 255, 10, 11, 12, 0]);
  const img = decodePng(encodePng(2, 2, rgba));
  assert.deepEqual([...img.rgba], [...rgba]);
});
test('navy shirt on white: blue family, white background excluded', () => {
  const r = analyse(navyShirtPng());
  assert.equal(r.status, 'ok');
  assert.equal(r.families[0].family, 'blue');
  assert.ok(share(r, 'blue') > 0.9);
  assert.equal(share(r, 'white'), 0, 'white must not appear in the family list');
  assert.ok(r.fgShare > 0.2 && r.fgShare < 0.6);
  assert.ok(r.borderBg > 0.9);
});
test('red chair on white: red family, white excluded', () => {
  const r = analyse(redChairPng());
  assert.equal(r.status, 'ok');
  assert.equal(r.families[0].family, 'red');
  assert.equal(share(r, 'white'), 0);
});
test('multi-colour item gives at least three families', () => {
  const r = analyse(multiColourPng());
  assert.equal(r.status, 'ok');
  const fams = r.families.filter((f) => f.share >= 0.15).map((f) => f.family).sort();
  assert.deepEqual(fams, ['blue', 'green', 'red']);
});
test('white on white is tiny foreground; busy background; skin dominated; too small', () => {
  assert.equal(analyse(whiteOnWhitePng()).status, 'tiny-foreground');
  assert.equal(analyse(busyBackgroundPng()).status, 'busy-background');
  assert.equal(analyse(skinPng()).status, 'skin-dominated');
  const tiny = analysePixels(new Uint8ClampedArray(40 * 40 * 4).fill(255), 40, 40, { width: 40, height: 40 });
  assert.equal(tiny.status, 'too-small');
});
test('transparent pixels count as background', () => {
  const w = 100; const h = 100; const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const x = i % w; const y = Math.floor(i / w); const inside = x > 30 && x < 70 && y > 30 && y < 70; px.set(inside ? [20, 120, 50, 255] : [0, 0, 0, 0], i * 4); }
  const r = analysePixels(px, w, h, { width: 500, height: 500 });
  assert.equal(r.status, 'ok');
  assert.equal(r.families[0].family, 'green');
});

const ok = (families, extra = {}) => ({ status: 'ok', families, skinShare: 0, ...extra });
test('decision: navy photo against stated red is a note, never an inconsistency', () => {
  const d = decidePhoto(['red'], ok([{ family: 'blue', share: 0.9 }]));
  assert.equal(d.tier, 'note');
  assert.match(d.headline, /Main photo looks blue/);
});
test('decision: agreement, adjacency, black vs blue', () => {
  assert.equal(decidePhoto(['blue'], ok([{ family: 'blue', share: 0.9 }])).tier, 'consistent');
  assert.equal(decidePhoto(['black'], ok([{ family: 'blue', share: 0.9 }])).tier, 'consistent', 'black is adjacent to blue');
  assert.equal(decidePhoto(['pink'], ok([{ family: 'red', share: 0.9 }])).tier, 'consistent');
  assert.equal(decidePhoto(['green'], ok([{ family: 'red', share: 0.9 }])).tier, 'note');
});
test('decision: unchecked reasons', () => {
  assert.equal(decidePhoto(['multi'], ok([{ family: 'blue', share: 1 }])).reason, 'multi-colour');
  assert.equal(decidePhoto([], ok([{ family: 'blue', share: 1 }])).reason, 'multi-colour');
  assert.equal(decidePhoto(['white'], ok([{ family: 'blue', share: 1 }])).reason, 'white-on-white');
  assert.equal(decidePhoto(['beige'], ok([{ family: 'blue', share: 1 }], { skinShare: 0.2 })).reason, 'skin-ambiguous');
  assert.equal(decidePhoto(['red'], ok([{ family: 'blue', share: 0.1 }, { family: 'green', share: 0.1 }])).reason, 'diffuse');
  assert.equal(decidePhoto(['red'], { status: 'busy-background' }).reason, 'busy-background');
  assert.equal(decidePhoto(['red'], null).reason, 'no-image');
});
test('the clamp turns a forged photo inconsistency into a note', () => {
  const forged = { check: 'photo-colour', attr: 'colour', tier: 'inconsistent', headline: 'Apparent inconsistency: photo', details: [], evidence: [], cautions: [] };
  const c = clampPhoto(forged);
  assert.equal(c.tier, 'note');
  assert.equal(clampPhoto({ ...forged, check: 'colour' }).tier, 'inconsistent');
});
test('reply validation coerces and rejects', () => {
  assert.equal(validatePhoto(null), null);
  assert.equal(validatePhoto({ status: 'weird' }), null);
  const v = validatePhoto({ status: 'ok', fgShare: 5, families: [{ family: 'blue', share: 2 }, { family: 'nope', share: 1 }], clusters: [{ family: 'red', share: 0.5, rgb: [300, -4, 7] }] });
  assert.equal(v.fgShare, 1);
  assert.deepEqual(v.families, [{ family: 'blue', share: 1 }]);
  assert.deepEqual(v.clusters[0].rgb, [255, 0, 7]);
});
