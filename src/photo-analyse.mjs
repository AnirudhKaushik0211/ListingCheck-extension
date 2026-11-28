// Dominant colours of a product photo, on the device, with no model. Pure function over RGBA pixels (already downscaled to about 96 px).
// Steps: drop transparent and near-white background, drop skin tones, k-means in CIELAB, map clusters to colour families.
import { FAMILIES, PROTOTYPES } from './colour-families.mjs';
import { rgbToLab, labDist, labChroma } from './colour-math.mjs';

export const PHOTO_STATUSES = ['ok', 'busy-background', 'tiny-foreground', 'skin-dominated', 'too-small'];
const MAX_SAMPLE = 4000;
const MAX_ITER = 12;
const PROTO_LAB = FAMILIES.map((f) => [f, rgbToLab(...PROTOTYPES[f])]);

export function familyOfLab(lab) {
  if (labChroma(lab) < 10) return lab[0] < 28 ? 'black' : lab[0] < 80 ? 'grey' : 'white';
  let best = null; let bd = Infinity;
  for (const [f, p] of PROTO_LAB) { const d = labDist(lab, p); if (d < bd) { bd = d; best = f; } }
  return best;
}
const isSkin = (r, g, b) => {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15;
};
function kmeans(samples, k) {
  const med = [0, 1, 2].map((c) => { const v = samples.map((s) => s.lab[c]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
  let first = samples[0]; let fd = Infinity;
  for (const s of samples) { const d = labDist(s.lab, med); if (d < fd) { fd = d; first = s; } }
  const centres = [first.lab.slice()];
  const nearest = new Array(samples.length).fill(Infinity);
  while (centres.length < k) {
    let pick = -1; let pd = -1;
    samples.forEach((s, i) => {
      const d = labDist(s.lab, centres[centres.length - 1]);
      if (d < nearest[i]) nearest[i] = d;
      if (nearest[i] > pd) { pd = nearest[i]; pick = i; }
    });
    if (pd <= 0.5) break;
    centres.push(samples[pick].lab.slice());
  }
  const assign = new Array(samples.length).fill(-1);
  for (let it = 0; it < MAX_ITER; it++) {
    let changed = false;
    samples.forEach((s, i) => {
      let b = 0; let bd = Infinity;
      centres.forEach((c, j) => { const d = labDist(s.lab, c); if (d < bd) { bd = d; b = j; } });
      if (assign[i] !== b) { assign[i] = b; changed = true; }
    });
    const sums = centres.map(() => [0, 0, 0, 0]);
    samples.forEach((s, i) => { const a = sums[assign[i]]; a[0] += s.lab[0]; a[1] += s.lab[1]; a[2] += s.lab[2]; a[3] += 1; });
    sums.forEach((a, j) => { if (a[3]) centres[j] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
    if (!changed) break;
  }
  return { centres, assign };
}
/** rgba: Uint8ClampedArray, width, height of the working image; orig: { width, height } of the decoded bitmap. */
export function analysePixels(rgba, width, height, orig) {
  const base = { width, height, fgShare: 0, skinShare: 0, borderBg: 0, families: [], clusters: [] };
  if (orig && Math.max(orig.width || 0, orig.height || 0) < 100) return { ...base, status: 'too-small' };
  const total = width * height;
  const isBg = new Uint8Array(total);
  const labs = new Array(total);
  let bgCount = 0;
  for (let i = 0; i < total; i++) {
    const r = rgba[i * 4]; const g = rgba[i * 4 + 1]; const b = rgba[i * 4 + 2]; const a = rgba[i * 4 + 3];
    if (a < 128) { isBg[i] = 1; bgCount++; continue; }
    const lab = rgbToLab(r, g, b);
    labs[i] = lab;
    if (lab[0] >= 90 && labChroma(lab) <= 10) { isBg[i] = 1; bgCount++; }
  }
  let ring = 0; let ringBg = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= 3 && y >= 3 && x < width - 3 && y < height - 3) { x = width - 4; continue; }
      ring++; if (isBg[y * width + x]) ringBg++;
    }
  }
  base.borderBg = ring ? ringBg / ring : 0;
  base.fgShare = total ? (total - bgCount) / total : 0;
  if (base.borderBg < 0.5) return { ...base, status: 'busy-background' };
  if (base.fgShare < 0.08 || total - bgCount < 200) return { ...base, status: 'tiny-foreground' };
  const usable = [];
  let skin = 0;
  for (let i = 0; i < total; i++) {
    if (isBg[i]) continue;
    const r = rgba[i * 4]; const g = rgba[i * 4 + 1]; const b = rgba[i * 4 + 2];
    if (isSkin(r, g, b)) { skin++; continue; }
    usable.push({ lab: labs[i], rgb: [r, g, b] });
  }
  base.skinShare = skin / (total - bgCount);
  if (usable.length < 200) return { ...base, status: 'skin-dominated' };
  const stride = Math.max(1, Math.ceil(usable.length / MAX_SAMPLE));
  const sample = usable.filter((_, i) => i % stride === 0);
  const bins = new Set(sample.map((s) => (s.rgb[0] >> 5) * 64 + (s.rgb[1] >> 5) * 8 + (s.rgb[2] >> 5)));
  const { centres, assign } = kmeans(sample, Math.min(6, bins.size));
  const shares = centres.map(() => ({ n: 0, rgb: [0, 0, 0] }));
  sample.forEach((s, i) => { const c = shares[assign[i]]; c.n++; c.rgb[0] += s.rgb[0]; c.rgb[1] += s.rgb[1]; c.rgb[2] += s.rgb[2]; });
  const clusters = [];
  const byFamily = new Map();
  centres.forEach((c, j) => {
    const n = shares[j].n;
    if (!n) return;
    const family = familyOfLab(c);
    const share = n / sample.length;
    clusters.push({ family, share, rgb: shares[j].rgb.map((v) => Math.round(v / n)) });
    byFamily.set(family, (byFamily.get(family) || 0) + share);
  });
  const families = [...byFamily.entries()].map(([family, share]) => ({ family, share })).sort((a, b) => b.share - a.share);
  clusters.sort((a, b) => b.share - a.share);
  return { ...base, status: 'ok', families, clusters: clusters.slice(0, 6) };
}
