// Service worker: one message type. Loads the main product image, decodes it, and replies with colour shares only.
import { isProductPage } from './urls.mjs';
import { isAllowedImageUrl, imageIdOf } from './image-allow.mjs';
import { analysePixels } from './photo-analyse.mjs';
import { fetchImage } from './image-fetch.mjs';

const WORK_SIZE = 96;
const MAX_PER_MINUTE = 6;
const LRU_MAX = 30;
const bg = { inflight: new Set(), times: new Map(), cache: new Map() };
export function resetBackgroundState() { bg.inflight.clear(); bg.times.clear(); bg.cache.clear(); }

function senderOk(sender, runtimeId) {
  if (!sender || sender.id !== runtimeId || !sender.tab || typeof sender.url !== 'string') return false;
  try {
    const u = new URL(sender.url);
    return u.protocol === 'https:' && isProductPage(u.hostname, u.pathname, u.search);
  } catch (e) { return false; }
}
/** env = { runtimeId, fetchImage, createImageBitmap, OffscreenCanvas, now }. Returns { ok, result } or { ok: false, error }. */
export async function handlePhoto(msg, sender, env) {
  if (!senderOk(sender, env.runtimeId)) return { ok: false, error: 'bad-sender' };
  if (!msg || msg.type !== 'lc-photo' || typeof msg.url !== 'string') return { ok: false, error: 'bad-request' };
  if (!isAllowedImageUrl(msg.url)) return { ok: false, error: 'url-not-allowed' };
  const tab = sender.tab.id;
  const id = imageIdOf(msg.url);
  if (bg.cache.has(id)) { const hit = bg.cache.get(id); bg.cache.delete(id); bg.cache.set(id, hit); return { ok: true, result: hit }; }
  const now = env.now ? env.now() : Date.now();
  const recent = (bg.times.get(tab) || []).filter((t) => now - t < 60000);
  if (bg.inflight.has(tab) || recent.length >= MAX_PER_MINUTE) return { ok: false, error: 'busy' };
  bg.times.set(tab, [...recent, now]);
  bg.inflight.add(tab);
  let bitmap = null;
  try {
    const got = await env.fetchImage(msg.url);
    if (!got.ok) return { ok: false, error: got.error };
    if (typeof env.OffscreenCanvas === 'undefined' || typeof env.createImageBitmap === 'undefined') return { ok: false, error: 'unsupported' };
    bitmap = await env.createImageBitmap(got.blob);
    const scale = WORK_SIZE / Math.max(bitmap.width, bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * Math.min(1, scale) || 1)); const h = Math.max(1, Math.round(bitmap.height * Math.min(1, scale) || 1));
    const canvas = new env.OffscreenCanvas(w, h);
    const c2d = canvas.getContext('2d', { willReadFrequently: true });
    c2d.drawImage(bitmap, 0, 0, w, h);
    const data = c2d.getImageData(0, 0, w, h).data;
    const result = analysePixels(data, w, h, { width: bitmap.width, height: bitmap.height });
    bg.cache.set(id, result);
    if (bg.cache.size > LRU_MAX) bg.cache.delete(bg.cache.keys().next().value);
    return { ok: true, result };
  } catch (e) {
    console.debug('[ListingCheck] photo', 'decode-failed');
    return { ok: false, error: 'decode-failed' };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    bg.inflight.delete(tab);
  }
}
export function initBackground() {
  const c = globalThis.chrome;
  if (!c || !c.runtime || !c.runtime.onMessage) return;
  c.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'lc-photo') return false;
    const env = { runtimeId: c.runtime.id, fetchImage, createImageBitmap: typeof globalThis.createImageBitmap === 'function' ? (blob) => globalThis.createImageBitmap(blob) : undefined, OffscreenCanvas: globalThis.OffscreenCanvas };
    handlePhoto(msg, sender, env).then((r) => { try { sendResponse(r); } catch (e) { /* the tab went away */ } }, () => { try { sendResponse({ ok: false, error: 'decode-failed' }); } catch (e) { /* gone */ } });
    return true;
  });
}
