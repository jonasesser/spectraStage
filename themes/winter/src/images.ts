/**
 * Photo-real image layers for the "images" look of a scene: panoramas that go round the room
 * (mirrored tiles, so the seams always match and nothing is ever stretched), single cut-out
 * objects and the outline of a layer (where its ground is) so code can put things on it.
 *
 * Images load in the background; until one is ready the scene draws its drawn look. Each
 * image is scaled down once to the size it is drawn at (no huge bitmaps per frame).
 */
import { looksImages, type View } from './kit.ts';

interface Entry {
  img: HTMLImageElement;
  ready: boolean;
  failed: boolean;
  /** Pre-scaled copies by target height (px, rounded). */
  scaled: Map<number, HTMLCanvasElement>;
  profile?: Float32Array;
  lights?: Map<number, [number, number][]>;
}

const cache = new Map<string, Entry>();

function entry(url: string): Entry {
  let e = cache.get(url);
  if (e) return e;
  const img = new Image();
  img.decoding = 'async';
  e = { img, ready: false, failed: false, scaled: new Map() };
  const en = e;
  img.onload = () => {
    en.ready = true;
  };
  img.onerror = () => {
    en.failed = true;
  };
  img.src = url;
  cache.set(url, e);
  return e;
}

/** Start loading (call early, e.g. when the scene is created). */
export function preload(urls: string[]): void {
  for (const u of urls) entry(u);
}

/** True when every image is loaded. */
export function allReady(urls: string[]): boolean {
  return urls.every((u) => entry(u).ready);
}

/** True when an image could not be loaded (the scene then stays with its drawn look). */
export function anyFailed(urls: string[]): boolean {
  return urls.some((u) => entry(u).failed);
}

/**
 * The image scaled to `h` px height (aspect kept), cached in steps of 1/16 octave so a slowly
 * changing size does not re-scale every frame. Never scaled up (the GPU does that cheaply).
 */
function at(e: Entry, h: number, veil = ''): CanvasImageSource {
  const ih = e.img.naturalHeight;
  if (h >= ih * 0.8 && !veil) return e.img;
  const step = Math.pow(2, Math.round(Math.log2(Math.max(8, h)) * 16) / 16);
  const key = Math.round(Math.min(step, ih)) + (veil ? 100000 * (1 + veil.length) : 0);
  let c = e.scaled.get(key);
  if (!c) {
    if (e.scaled.size > 12) e.scaled.clear();
    c = document.createElement('canvas');
    const hh = Math.round(Math.min(step, ih));
    c.height = hh;
    c.width = Math.max(1, Math.round((hh * e.img.naturalWidth) / ih));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(e.img, 0, 0, c.width, c.height);
    if (veil) {
      // distance: a veil of night air over the object (only where it is)
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = veil;
      g.fillRect(0, 0, c.width, c.height);
    }
    e.scaled.set(key, c);
  }
  return c;
}

/** Natural aspect (w / h) of a loaded image. */
export function aspectOf(url: string): number {
  const e = entry(url);
  return e.ready ? e.img.naturalWidth / e.img.naturalHeight : 1;
}

/**
 * Where the ground of a cut-out layer is: for 0..1 across the image, the height (0 top .. 1
 * bottom) of the first solid pixel from the top.
 */
export function profileOf(url: string): Float32Array | null {
  const e = entry(url);
  if (!e.ready) return null;
  if (e.profile) return e.profile;
  const N = 512;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = 256;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(e.img, 0, 0, N, 256);
  const d = g.getImageData(0, 0, N, 256).data;
  const out = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    let y = 0;
    while (y < 255 && d[(y * N + x) * 4 + 3]! < 140) y++;
    out[x] = y / 255;
  }
  e.profile = out;
  return out;
}

/**
 * Spots on a cut-out object where lights can sit (solid pixels, inside its silhouette, not at
 * the very edge), as fractions of the image (x 0..1, y 0..1). Deterministic.
 */
export function lightSpots(url: string, n = 48): [number, number][] {
  const e = entry(url);
  if (!e.ready) return [];
  const have = e.lights?.get(n);
  if (have) return have;
  const W = 96;
  const H = Math.round((W * e.img.naturalHeight) / e.img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(e.img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3]! > 200;
  const out: [number, number][] = [];
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < n * 40 && out.length < n; k++) {
    const x = Math.floor(rnd() * W);
    const y = Math.floor((0.12 + rnd() * 0.8) * H);
    if (solid(x, y) && solid(x - 1, y) && solid(x + 1, y)) out.push([x / W, y / H]);
  }
  (e.lights ??= new Map()).set(n, out);
  return out;
}

/** Ground height (0 top .. 1 bottom of the image) at fraction u across it. */
export function groundAt(p: Float32Array, u: number): number {
  const N = p.length;
  const x = Math.max(0, Math.min(N - 1, u * (N - 1)));
  const i = Math.floor(x);
  const f = x - i;
  return p[i]! * (1 - f) + p[Math.min(N - 1, i + 1)]! * f;
}

/**
 * The panorama's tiling round the walls: tiles keep the image's aspect; in room mode a whole,
 * even number of tiles fits the ring (the image is cropped a little, never stretched) and every
 * second tile is mirrored, so neighbouring tiles always meet seamlessly.
 */
export function tiling(v: View, url: string, hM: number): { tw: number; crop: number } {
  const natural = hM * aspectOf(url);
  if (!v.wrap) return { tw: natural, crop: 1 };
  let n = Math.ceil(v.wrap.w / natural);
  if (n % 2) n++;
  n = Math.max(2, n);
  const tw = v.wrap.w / n;
  return { tw, crop: tw / natural };
}

/** Where on a panorama (0..1 across one tile, mirrored on odd tiles) world x falls. */
export function panoU(v: View, url: string, hM: number, x: number, offset: number): number {
  const { tw, crop } = tiling(v, url, hM);
  const k = (x + offset) / tw;
  const i = Math.floor(k);
  const f = k - i;
  const u = (i & 1 ? 1 - f : f) * crop;
  return u;
}

/**
 * Draw a panorama layer across this surface: top at world y `top`, `hM` meters high, moved
 * sideways by `offset` meters (slow drift = parallax).
 */
export function panorama(
  g: CanvasRenderingContext2D,
  v: View,
  url: string,
  top: number,
  hM: number,
  offset: number,
  alpha = 1,
): boolean {
  const e = entry(url);
  if (!e.ready || alpha <= 0.003) return e.ready;
  const hPx = hM * v.ppm;
  const src = at(e, hPx);
  const sw0 = (src as HTMLCanvasElement).width;
  const sh = (src as HTMLCanvasElement).height;
  const { tw, crop } = tiling(v, url, hM);
  const sw = sw0 * crop;
  const k0 = Math.floor((v.r.x + offset) / tw) - 1;
  const k1 = Math.ceil((v.r.x + v.r.w + offset) / tw) + 1;
  const y = v.Y(top);
  g.globalAlpha = alpha;
  for (let k = k0; k <= k1; k++) {
    const x0 = v.X(k * tw - offset);
    const w = tw * v.ppm;
    if (x0 > v.r.w * v.ppm + 2 || x0 + w < -2) continue;
    // a hair of overlap hides the seam between tiles
    if (k & 1) {
      g.save();
      g.translate(x0 + w, y);
      g.scale(-1, 1);
      g.drawImage(src, 0, 0, sw, sh, -0.5, 0, w + 1, hPx);
      g.restore();
    } else g.drawImage(src, 0, 0, sw, sh, x0 - 0.5, y, w + 1, hPx);
  }
  g.globalAlpha = 1;
  return true;
}

/** Draw a cut-out object with its bottom centre at (x, y) px, `h` px high. */
export function object(
  g: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  h: number,
  alpha = 1,
  flip = false,
  veil = '',
): boolean {
  const e = entry(url);
  if (!e.ready || alpha <= 0.003 || h < 1) return e.ready;
  const src = at(e, h, veil);
  const w = (h * e.img.naturalWidth) / e.img.naturalHeight;
  g.globalAlpha = alpha;
  if (flip) {
    g.save();
    g.translate(x, y);
    g.scale(-1, 1);
    g.drawImage(src, -w / 2, -h, w, h);
    g.restore();
  } else g.drawImage(src, x - w / 2, y - h, w, h);
  g.globalAlpha = 1;
  return true;
}

/**
 * The loaded image when the running scene's look is "images", otherwise null (then the caller
 * draws its drawn version). Each image falls back on its own: a missing one only affects itself.
 */
export function use(url: string): HTMLImageElement | null {
  const e = entry(url);
  return looksImages() && e.ready && !e.failed ? e.img : null;
}

/** The image scaled down once for drawing it `h` px high. */
export function sized(url: string, h: number): CanvasImageSource {
  return at(entry(url), h);
}
