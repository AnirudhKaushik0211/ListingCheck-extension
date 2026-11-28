// Content-script side of the photo request: sends one message, validates the reply. No network code here.
import { sizedImageUrl, isAllowedImageUrl } from './image-allow.mjs';
import { FAMILIES } from './colour-families.mjs';

export const PHOTO_PX = 500;
export const PHOTO_TIMEOUT_MS = 10000;
const KNOWN_STATUS = ['ok', 'busy-background', 'tiny-foreground', 'skin-dominated', 'too-small'];
const num01 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
/** The reply of the service worker, coerced to the PhotoAnalysis shape, or null when it cannot be trusted. */
export function validatePhoto(r) {
  if (!r || typeof r !== 'object' || !KNOWN_STATUS.includes(r.status)) return null;
  const families = (Array.isArray(r.families) ? r.families : []).slice(0, 12)
    .filter((f) => f && FAMILIES.includes(f.family)).map((f) => ({ family: f.family, share: num01(f.share) }));
  const clusters = (Array.isArray(r.clusters) ? r.clusters : []).slice(0, 6)
    .filter((c) => c && FAMILIES.includes(c.family) && Array.isArray(c.rgb) && c.rgb.length === 3)
    .map((c) => ({ family: c.family, share: num01(c.share), rgb: c.rgb.map((v) => Math.min(255, Math.max(0, Math.round(Number(v) || 0)))) }));
  return { status: r.status, width: Math.round(Number(r.width) || 0), height: Math.round(Number(r.height) || 0), fgShare: num01(r.fgShare), skinShare: num01(r.skinShare), borderBg: num01(r.borderBg), families, clusters };
}
/** Resolves to a PhotoAnalysis, or { status: <reason> } when the photo could not be analysed. Never rejects. */
export function requestPhoto(mainImage, chromeApi) {
  return new Promise((resolve) => {
    if (!mainImage) return resolve({ status: 'no-image' });
    const url = sizedImageUrl(mainImage.url, PHOTO_PX);
    if (!isAllowedImageUrl(url)) return resolve({ status: 'url-not-allowed' });
    if (!chromeApi || !chromeApi.runtime || typeof chromeApi.runtime.sendMessage !== 'function') return resolve({ status: 'unavailable' });
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => finish({ status: 'timeout' }), PHOTO_TIMEOUT_MS);
    try {
      chromeApi.runtime.sendMessage({ type: 'lc-photo', url }, (reply) => {
        const err = chromeApi.runtime.lastError;
        if (err || !reply) return finish({ status: 'unavailable' });
        if (!reply.ok) return finish({ status: typeof reply.error === 'string' ? reply.error.slice(0, 30) : 'unavailable' });
        const v = validatePhoto(reply.result);
        finish(v || { status: 'unavailable' });
      });
    } catch (e) { finish({ status: 'unavailable' }); }
  });
}
