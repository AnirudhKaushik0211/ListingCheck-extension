// The only module with fetch(). It runs in the service worker and loads one image from Amazon's image server.
import { isAllowedImageUrl } from './image-allow.mjs';

export const FETCH_TIMEOUT_MS = 8000;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Resolves to { ok: true, blob } or { ok: false, error }. Never throws. */
export async function fetchImage(url, doFetch = (u, init) => globalThis.fetch(u, init), timeoutMs = FETCH_TIMEOUT_MS) {
  if (!isAllowedImageUrl(url)) return { ok: false, error: 'url-not-allowed' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await doFetch(url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: ctl.signal });
    if (!res || !res.ok) return { ok: false, error: 'fetch-failed' };
    const type = String(res.headers.get('content-type') || '').toLowerCase();
    if (!IMAGE_TYPES.some((t) => type.startsWith(t))) return { ok: false, error: 'not-image' };
    const len = parseInt(res.headers.get('content-length') || '0', 10);
    if (len > MAX_IMAGE_BYTES) return { ok: false, error: 'too-large' };
    const blob = await res.blob();
    if (blob.size > MAX_IMAGE_BYTES) return { ok: false, error: 'too-large' };
    return { ok: true, blob };
  } catch (e) {
    return { ok: false, error: ctl.signal.aborted ? 'timeout' : 'fetch-failed' };
  } finally {
    clearTimeout(timer);
  }
}
