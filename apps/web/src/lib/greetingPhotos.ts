/**
 * Greeting photos of the guests (greeting wall) on a projector PC: loaded with the show's token.
 * The people are cut out (MediaPipe multi-class selfie segmentation – background removed, tight
 * around everybody on the photo) on the first projector PC that shows it; that PC hands the
 * cut-out to the server, so the others (and the export for the video) get it from there.
 * Until it is cut out – or when no person is found – the plain photo is used.
 */
import type * as Mp from '@mediapipe/tasks-vision';

type Entry = { img: CanvasImageSource; cut: boolean; aspect: number; at: number };

export type SegModel = 'multiclass' | 'light';
const segs: Partial<Record<SegModel, Promise<Mp.ImageSegmenter | null>>> = {};
/**
 * The segmenter: 'multiclass' (better edges, 16 MB – projector PCs) or 'light' (0.25 MB – phones).
 */
export function segmenter(model: SegModel = 'multiclass'): Promise<Mp.ImageSegmenter | null> {
  return (segs[model] ??= (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const files = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm');
      const make = (delegate: 'GPU' | 'CPU') =>
        vision.ImageSegmenter.createFromOptions(files, {
          baseOptions: {
            modelAssetPath:
              model === 'light'
                ? '/mediapipe/selfie_segmenter.tflite'
                : '/mediapipe/selfie_multiclass.tflite',
            delegate,
          },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      try {
        return await make('GPU');
      } catch {
        return await make('CPU');
      }
    } catch {
      return null;
    }
  })());
}

/**
 * The people of a photo without background, cropped tight around them (with a little margin).
 * Null when no person is found (or segmentation is not available).
 */
export async function cutOutPeople(
  src: ImageBitmap,
  model: SegModel = 'multiclass',
): Promise<HTMLCanvasElement | null> {
  const s = await segmenter(model);
  if (!s) return null;
  // the mask from a picture of at most 768 px
  const k = Math.min(1, 768 / Math.max(src.width, src.height));
  const mw = Math.max(8, Math.round(src.width * k));
  const mh = Math.max(8, Math.round(src.height * k));
  const small = document.createElement('canvas');
  small.width = mw;
  small.height = mh;
  small.getContext('2d')!.drawImage(src, 0, 0, mw, mh);
  const r = s.segment(small);
  // multiclass: mask 0 = background; light model: mask 0 = person
  const m0 = r.confidenceMasks?.[0]?.getAsFloat32Array();
  const bg = m0 && model === 'light' ? m0.map((v) => 1 - v) : m0;
  if (!bg) {
    r.close();
    return null;
  }
  const alpha = document.createElement('canvas');
  alpha.width = mw;
  alpha.height = mh;
  const ag = alpha.getContext('2d')!;
  const im = ag.createImageData(mw, mh);
  let n = 0;
  let x0 = mw;
  let y0 = mh;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < mw * mh; i++) {
    const p = 1 - bg[i]!;
    // soft edge between 0.35 and 0.65 confidence
    const a = Math.max(0, Math.min(1, (p - 0.35) / 0.3));
    im.data[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) {
      n++;
      const x = i % mw;
      const y = (i / mw) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  r.close();
  // nobody (or only a speck) on it: keep the photo as it is
  if (n < mw * mh * 0.03) return null;
  ag.putImageData(im, 0, 0);
  // full resolution (≤ 1600 px), mask scaled up smoothly, then cropped tight
  const K = Math.min(1, 1600 / Math.max(src.width, src.height));
  const W = Math.round(src.width * K);
  const H = Math.round(src.height * K);
  const full = document.createElement('canvas');
  full.width = W;
  full.height = H;
  const fg = full.getContext('2d')!;
  fg.drawImage(src, 0, 0, W, H);
  fg.globalCompositeOperation = 'destination-in';
  fg.imageSmoothingQuality = 'high';
  fg.drawImage(alpha, 0, 0, W, H);
  const m = 0.04;
  const cx0 = Math.max(0, Math.floor((x0 / mw - m) * W));
  const cy0 = Math.max(0, Math.floor((y0 / mh - m) * H));
  const cx1 = Math.min(W, Math.ceil(((x1 + 1) / mw + m) * W));
  const cy1 = Math.min(H, Math.ceil(((y1 + 1) / mh + m) * H));
  const out = document.createElement('canvas');
  out.width = Math.max(1, cx1 - cx0);
  out.height = Math.max(1, cy1 - cy0);
  out.getContext('2d')!.drawImage(full, cx0, cy0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function toBlob(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) =>
    c.toBlob(
      (b) => (b && b.type === 'image/webp' ? res(b) : c.toBlob((p) => res(p), 'image/png')),
      'image/webp',
      0.9,
    ),
  );
}

export class GreetingPhotos {
  private cache = new Map<string, Entry | 'loading' | 'failed'>();
  /** Loaded before the server had a cut-out: fetch it once it has. */
  private plain = new Set<string>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private token: () => string,
    /** Cut the people out here (projector PCs) – else only use cut-outs from the server. */
    private canCut: boolean,
  ) {}

  get = (id: string, cutOnServer: boolean, mayCut = true): Entry | null => {
    const c = this.cache.get(id);
    if (c === 'loading' || c === 'failed') return null;
    if (c) {
      c.at = performance.now();
      if (!c.cut && cutOnServer && this.plain.has(id)) {
        this.plain.delete(id);
        void this.fetch(id, true).then((e) => e && this.cache.set(id, e));
      }
      return c;
    }
    this.cache.set(id, 'loading');
    void this.load(id, cutOnServer, mayCut);
    this.trim();
    return null;
  };

  private async fetch(id: string, cut: boolean): Promise<Entry | null> {
    const res = await fetch(`/api/greetings/${encodeURIComponent(id)}/photo${cut ? '?cut=1' : ''}`, {
      headers: { authorization: `Bearer ${this.token()}` },
    }).catch(() => null);
    if (!res?.ok) return null;
    const bmp = await createImageBitmap(await res.blob()).catch(() => null);
    if (!bmp) return null;
    return { img: bmp, cut, aspect: bmp.width / Math.max(1, bmp.height), at: performance.now() };
  }

  private async load(id: string, cutOnServer: boolean, mayCut: boolean): Promise<void> {
    if (cutOnServer) {
      const e = await this.fetch(id, true);
      if (e) return void this.cache.set(id, e);
    }
    const e = await this.fetch(id, false);
    if (!e) {
      this.cache.set(id, 'failed');
      // try again a little later
      setTimeout(() => this.cache.get(id) === 'failed' && this.cache.delete(id), 20_000);
      return;
    }
    this.cache.set(id, e);
    if (!mayCut) return;
    if (!this.canCut) {
      this.plain.add(id);
      return;
    }
    // one at a time: segmentation is heavy
    this.queue = this.queue.then(async () => {
      const cut = await cutOutPeople(e.img as ImageBitmap).catch(() => null);
      if (!cut) return;
      this.cache.set(id, {
        img: cut,
        cut: true,
        aspect: cut.width / Math.max(1, cut.height),
        at: performance.now(),
      });
      const blob = await toBlob(cut);
      if (blob)
        await fetch(`/api/greetings/${encodeURIComponent(id)}/cut`, {
          method: 'PUT',
          headers: { authorization: `Bearer ${this.token()}`, 'content-type': blob.type },
          body: blob,
        }).catch(() => null);
    });
  }

  /** Keep the newest ~80 pictures in memory. */
  private trim(): void {
    const done = [...this.cache.entries()].filter((x): x is [string, Entry] => typeof x[1] === 'object');
    if (done.length <= 80) return;
    done.sort((a, b) => a[1].at - b[1].at);
    for (const [id] of done.slice(0, done.length - 80)) this.cache.delete(id);
  }
}

const per = new WeakMap<object, GreetingPhotos>();
export function greetingPhotosFor(conn: { authToken: string }, canCut: boolean): GreetingPhotos {
  let v = per.get(conn);
  if (!v) {
    v = new GreetingPhotos(() => conn.authToken, canCut);
    per.set(conn, v);
  }
  return v;
}
