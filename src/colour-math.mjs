// Colour maths in CIELAB (D65). Used by the photo analysis.
const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
/** sRGB 0..255 to [L, a, b]. */
export function rgbToLab(r, g, b) {
  const R = lin(r); const G = lin(g); const B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const fx = f(X); const fy = f(Y); const fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function labDist(p, q) {
  const dl = p[0] - q[0]; const da = p[1] - q[1]; const db = p[2] - q[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}
export const labChroma = (lab) => Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
