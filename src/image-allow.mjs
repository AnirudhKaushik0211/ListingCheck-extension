// Allowlist for the one image the extension may download: the main product photo on Amazon's image server.
// Used by the page reader, the content script and the service worker.
export const IMAGE_URL_RE = /^https:\/\/m\.media-amazon\.com\/images\/I\/[A-Za-z0-9%._+,\-]+\.(?:jpg|jpeg|png|webp)$/;
export function isAllowedImageUrl(u) {
  return typeof u === 'string' && u.length <= 300 && IMAGE_URL_RE.test(u);
}
const SIZE_TOKEN_RE = /\._([A-Za-z0-9_,]+)_\.(jpg|jpeg|png|webp)$/;
/** Rewrites a size token (._SL1000_., ._SX679_., ._AC_SY300_SX300_.) to ._SL<px>_.; a URL with no size token is left unchanged. */
export function sizedImageUrl(u, px) {
  if (typeof u !== 'string') return u;
  const m = SIZE_TOKEN_RE.exec(u);
  if (!m) return u;
  return u.slice(0, m.index) + '._SL' + Math.round(px) + '_.' + m[2];
}
/** The file name before the first dot: the image id. */
export function imageIdOf(u) {
  return (String(u).split('/').pop() || '').split('.')[0];
}
