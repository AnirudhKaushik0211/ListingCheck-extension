import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePhoto, resetBackgroundState } from '../src/background.mjs';
import { fetchImage, MAX_IMAGE_BYTES } from '../src/image-fetch.mjs';

const U = (id) => `https://m.media-amazon.com/images/I/${id}._SL500_.jpg`;
const sender = (o = {}) => ({ id: 'ext-id', tab: { id: 7 }, url: 'https://www.amazon.in/dp/B0SYNTH001', ...o });
// A stub canvas that returns a 40 x 40 green square on white, whatever size is asked for.
class StubCanvas {
  constructor(w, h) { this.w = w; this.h = h; }
  getContext() {
    return {
      drawImage() {},
      getImageData: (x, y, w, h) => {
        const d = new Uint8ClampedArray(w * h * 4).fill(255);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (i > w * 0.3 && i < w * 0.7 && j > h * 0.3 && j < h * 0.7) d.set([30, 140, 60, 255], (j * w + i) * 4);
        return { data: d };
      }
    };
  }
}
const env = (o = {}) => ({
  runtimeId: 'ext-id', now: () => 1000,
  fetchImage: async () => ({ ok: true, blob: { size: 10 } }),
  createImageBitmap: async () => ({ width: 500, height: 500, close() { this.closed = true; } }),
  OffscreenCanvas: StubCanvas, ...o
});

test('sender checks come first and give no work', async () => {
  resetBackgroundState();
  let fetched = 0;
  const e = env({ fetchImage: async () => { fetched++; return { ok: false, error: 'fetch-failed' }; } });
  for (const s of [sender({ id: 'other' }), sender({ tab: undefined }), sender({ url: 'https://www.amazon.in/gp/cart/view.html' }), sender({ url: 'http://www.amazon.in/dp/B0SYNTH001' }), sender({ url: 'https://evil.example.com/dp/B0SYNTH001' }), null]) {
    assert.deepEqual(await handlePhoto({ type: 'lc-photo', url: U('SYNTH1') }, s, e), { ok: false, error: 'bad-sender' });
  }
  assert.equal(fetched, 0);
});
test('request shape and the url allowlist', async () => {
  resetBackgroundState();
  assert.equal((await handlePhoto({ type: 'other' }, sender(), env())).error, 'bad-request');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: 5 }, sender(), env())).error, 'bad-request');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: 'https://evil.example.com/a.jpg' }, sender(), env())).error, 'url-not-allowed');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: 'https://m.media-amazon.com/images/G/a.jpg' }, sender(), env())).error, 'url-not-allowed');
});
test('a good request returns colour shares only and closes the bitmap', async () => {
  resetBackgroundState();
  let bmp;
  const r = await handlePhoto({ type: 'lc-photo', url: U('SYNTH2') }, sender(), env({ createImageBitmap: async () => (bmp = { width: 500, height: 500, close() { this.closed = true; } }) }));
  assert.equal(r.ok, true);
  assert.equal(r.result.status, 'ok');
  assert.equal(r.result.families[0].family, 'green');
  assert.deepEqual(Object.keys(r.result).sort(), ['borderBg', 'clusters', 'families', 'fgShare', 'height', 'skinShare', 'status', 'width']);
  assert.equal(bmp.closed, true);
});
test('failures are passed on: fetch error, decode error, unsupported browser', async () => {
  resetBackgroundState();
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH3') }, sender(), env({ fetchImage: async () => ({ ok: false, error: 'too-large' }) }))).error, 'too-large');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH4') }, sender(), env({ createImageBitmap: async () => { throw new Error('bad'); } }))).error, 'decode-failed');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH5') }, sender(), env({ OffscreenCanvas: undefined }))).error, 'unsupported');
});
test('one in flight per tab, six per minute, and a cache by image id', async () => {
  resetBackgroundState();
  let release;
  const slow = env({ fetchImage: () => new Promise((res) => { release = () => res({ ok: true, blob: { size: 1 } }); }) });
  const first = handlePhoto({ type: 'lc-photo', url: U('SYNTH10') }, sender(), slow);
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH11') }, sender(), env())).error, 'busy');
  release();
  assert.equal((await first).ok, true);
  let calls = 0;
  const counting = env({ fetchImage: async () => { calls++; return { ok: true, blob: { size: 1 } }; } });
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH10') }, sender(), counting)).ok, true);
  assert.equal(calls, 0, 'cached image id needs no fetch');
  for (let i = 12; i < 17; i++) assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH' + i) }, sender(), counting)).ok, true);
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH99') }, sender(), counting)).error, 'busy');
  assert.equal((await handlePhoto({ type: 'lc-photo', url: U('SYNTH98') }, sender(), env({ now: () => 1000 + 61000 }))).ok, true);
});

// ---------- image-fetch ----------
const res = (o = {}) => ({ ok: true, headers: { get: (k) => ({ 'content-type': 'image/jpeg', 'content-length': '100', ...o.headers })[k] }, blob: async () => ({ size: 100, ...o.blob }), ...o.res });
test('fetch options are private and the response is checked', async () => {
  let seen;
  const ok = await fetchImage(U('SYNTH20'), async (u, init) => { seen = { u, init }; return res(); });
  assert.equal(ok.ok, true);
  assert.equal(seen.init.credentials, 'omit');
  assert.equal(seen.init.redirect, 'error');
  assert.equal(seen.init.referrerPolicy, 'no-referrer');
  assert.equal((await fetchImage('https://evil.example.com/a.jpg', async () => assert.fail('no fetch'))).error, 'url-not-allowed');
  assert.equal((await fetchImage(U('SYNTH21'), async () => res({ headers: { 'content-type': 'text/html' } }))).error, 'not-image');
  assert.equal((await fetchImage(U('SYNTH22'), async () => res({ headers: { 'content-length': String(MAX_IMAGE_BYTES + 1) } }))).error, 'too-large');
  assert.equal((await fetchImage(U('SYNTH23'), async () => res({ blob: { size: MAX_IMAGE_BYTES + 1 } }))).error, 'too-large');
  assert.equal((await fetchImage(U('SYNTH24'), async () => res({ res: { ok: false } }))).error, 'fetch-failed');
  assert.equal((await fetchImage(U('SYNTH25'), async () => { throw new Error('net'); })).error, 'fetch-failed');
});
test('a slow image times out', async () => {
  const r = await fetchImage(U('SYNTH26'), (u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))), 30);
  assert.equal(r.error, 'timeout');
});
