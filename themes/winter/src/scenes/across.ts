/**
 * Played in once, across the whole room: something takes off from the front wall, flies over the
 * audience and lands on the back wall (a golden comet, a present, snowballs), a wave of light runs
 * round all the walls, or lights from every wall gather into the logo.
 *
 * Things in the air are painted where the audience sees them: the room is folded back into 3D
 * (Stage → room), and every side draws what lies behind the flying thing, seen from the middle of
 * the room – on the front wall while it starts, over the ceiling, on the back wall when it lands.
 * Each wall also catches its light as it passes, so the flight is easy to follow even where
 * nothing is projected (no ceiling, no back wall: then it flies out and comes back to the front).
 */
import type { DrawState, SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, TAU } from '@spectrastage/engine';
import { facePoint, roomRay, type RoomFace, type RoomFold, type V3 } from '@spectrastage/shared';
import {
  blit,
  clamp01,
  easeInOut,
  easeOut,
  mod,
  mood,
  rgba,
  smooth,
  speedOf,
  view,
  type Mood,
  type View,
} from '../kit.ts';
import GIFT_NAVY from '../../assets/fx/gift_navy.webp';
import GIFT_BURGUNDY from '../../assets/fx/gift_burgundy.webp';
import GIFT_CHAMPAGNE from '../../assets/fx/gift_champagne.webp';
import { sized, use } from '../images.ts';
import { brandOf, drawBrandBlock } from './greeting.ts';
import { drawStar, starShape } from './tree.ts';

// ---------------------------------------------------------------------------
// 3D helpers
// ---------------------------------------------------------------------------

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const lerp3 = (a: V3, b: V3, u: number): V3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];

interface Room3 {
  fold: RoomFold;
  eye: V3;
  self: RoomFace | null;
  main: RoomFace;
  back: RoomFace | null;
  /** A back wall with a projector on it (else things come back to the front wall). */
  backReal: boolean;
  /** Height of the room. */
  top: number;
}

function room3(s: DrawState): Room3 | null {
  const w = s.world;
  if (!w?.room) return null;
  const fold = w.room;
  const main = fold.faces.find((f) => f.role === 'main');
  if (!main) return null;
  const self = fold.faces.find((f) => f.id === w.self.id) ?? null;
  const back =
    fold.faces
      .filter((f) => f.role === 'side' && dot(f.n, main.n) < -0.7)
      .sort((a, b) => dot(a.n, main.n) - dot(b.n, main.n))[0] ?? null;
  const real = new Set(w.surfaces.filter((x) => !x.id.startsWith('virtual:')).map((x) => x.id));
  const top = facePoint(main, main.rect.x, main.rect.y)[1];
  return { fold, eye: fold.center, self, main, back, backReal: !!back && real.has(back.id), top };
}

/** A point on a face (fractions of its width / height), a little in front of it. */
function onFace(f: RoomFace, fx: number, fy: number, out = 0.05): V3 {
  return add(facePoint(f, f.rect.x + f.rect.w * fx, f.rect.y + f.rect.h * fy), f.n, out);
}

/** Flight from the front wall to the back wall (or out into the room and back). */
function flightPath(r: Room3, seed: number, reverse = false): (u: number) => V3 {
  const jx = 0.3 + 0.4 * hash01(seed);
  const A = onFace(r.main, jx, 0.5);
  let B: V3;
  let depth = 0;
  if (r.backReal && r.back) B = onFace(r.back, 1 - jx, 0.5);
  else {
    B = onFace(r.main, 1 - jx, 0.55);
    depth = r.back ? Math.abs(dot(sub(onFace(r.back, 0.5, 0.5), A), r.main.n)) * 0.55 : 3;
  }
  const [S, E] = reverse ? [B, A] : [A, B];
  const lift = Math.max(0.3, r.top * 0.9 - (S[1] + E[1]) / 2);
  return (u) => {
    const k = Math.sin(Math.PI * u);
    return add(add(lerp3(S, E, u), [0, 1, 0], lift * k * (depth ? 0.35 : 1)), r.main.n, depth * k);
  };
}

/** Where the audience sees a room point on this side (stage meters) and how much bigger. */
function seen(r: Room3, P: V3): { x: number; y: number; k: number } | null {
  if (!r.self) return null;
  const d = sub(P, r.eye);
  const dl = len(d);
  if (dl < 0.05) return null;
  const hit = roomRay(r.fold, r.eye, d);
  if (!hit || hit.face.id !== r.self.id) return null;
  return { x: hit.x, y: hit.y, k: Math.min(6, len(sub(hit.p, r.eye)) / dl) };
}

/** The light a flying thing casts on this side as it passes (stage meters, distance). */
function cast(r: Room3, P: V3): { x: number; y: number; d: number } | null {
  const f = r.self;
  if (!f) return null;
  const rel = sub(P, f.o);
  const d = dot(rel, f.n);
  if (d < 0) return null;
  const lx = dot(rel, f.ax);
  const ly = dot(rel, f.ay);
  if (lx < -1 || ly < -1 || lx > f.rect.w + 1 || ly > f.rect.h + 1) return null;
  return { x: f.rect.x + lx, y: f.rect.y + ly, d };
}

function castGlow(g: CanvasRenderingContext2D, v: View, r: Room3, P: V3, color: string, a: number): void {
  const c = cast(r, P);
  if (!c || c.d < 0.15) return;
  blit(g, 'glow', color, v.X(c.x), v.Y(c.y), v.ppm * (0.4 + c.d * 0.45), (a * 1.4) / (1 + c.d * 0.45));
}

/** Sparks flying out from a point (px), `p` 0..1. */
function burst(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  R: number,
  p: number,
  m: Mood,
  seed: number,
  n = 60,
  gravity = 0.3,
): void {
  if (p <= 0 || p >= 1) return;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const h = (k: number) => hash01(seed * 31 + i * 7919 + k * 104729);
    const a = h(1) * TAU;
    const sp = 0.4 + h(2) * 0.6;
    const e = easeOut(p);
    const px = x + Math.cos(a) * R * sp * e;
    const py = y + Math.sin(a) * R * sp * e + gravity * R * p * p;
    const col = m.lights[i % m.lights.length]!;
    blit(
      g,
      h(3) < 0.2 ? 'star' : 'dot',
      col,
      px,
      py,
      R * (h(3) < 0.2 ? 0.08 : 0.03),
      (1 - p) * (0.6 + 0.4 * Math.sin(p * 20 + i)),
    );
  }
  g.globalCompositeOperation = 'source-over';
}

function lineTo(g: CanvasRenderingContext2D, pts: [number, number][], color: string, w: number): void {
  if (pts.length < 2) return;
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

/** Clear the picture (the scene plays over the running one when it keeps it). */
function clear(g: CanvasRenderingContext2D, s: DrawState): void {
  g.clearRect(0, 0, s.w, s.h);
}

// ---------------------------------------------------------------------------
// Golden comet
// ---------------------------------------------------------------------------

const C_CHARGE = 2;
const C_FLY = 3.4;

export const cometAcross: SceneModule = canvasScene('cometAcross', (g, s, f) => {
  clear(g, s);
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  const r = room3(s);
  if (!r) return;
  const path = flightPath(r, v.seed);
  const R0 = 0.22;
  // charging on the front wall: sparks spiral into a growing light
  if (t < C_CHARGE + 0.3) {
    const A = path(0);
    const p = seen(r, A);
    if (p) {
      const c = clamp01(t / C_CHARGE);
      const x = v.X(p.x);
      const y = v.Y(p.y);
      blit(g, 'glow', m.main, x, y, v.ppm * (0.3 + 1.4 * c), 0.8 * c);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) {
        const h = (k: number) => hash01(v.seed + i * 131 + k * 7);
        const rr = v.ppm * 1.8 * (1 - mod(c * 1.4 + h(1), 1));
        const a = h(2) * TAU + t * 3;
        blit(
          g,
          'dot',
          m.lights[i % m.lights.length]!,
          x + Math.cos(a) * rr,
          y + Math.sin(a) * rr,
          v.ppm * 0.04,
          c,
        );
      }
      g.globalCompositeOperation = 'source-over';
      blit(g, 'star', m.hi, x, y, v.ppm * R0 * 4 * c, c);
    }
  }
  // the flight, with a tail
  const u = (t - C_CHARGE) / C_FLY;
  if (u >= 0 && u <= 1) {
    const e = easeInOut(u);
    const P = path(e);
    castGlow(g, v, r, P, m.main, 1);
    const tail: [number, number][] = [];
    for (let k = 14; k >= 0; k--) {
      const q = seen(r, path(Math.max(0, easeInOut(u - k * 0.012))));
      if (q) tail.push([v.X(q.x), v.Y(q.y)]);
    }
    g.globalCompositeOperation = 'lighter';
    lineTo(g, tail, rgba(m.main, 0.25), v.ppm * 0.12);
    lineTo(g, tail, rgba(m.hi, 0.7), v.ppm * 0.03);
    g.globalCompositeOperation = 'source-over';
    const p = seen(r, P);
    if (p) {
      const rad = v.ppm * R0 * p.k;
      blit(g, 'glow', m.main, v.X(p.x), v.Y(p.y), rad * 4, 0.9);
      blit(g, 'star', m.hi, v.X(p.x), v.Y(p.y), rad * 2.5, 1, t * 2);
      // sparks shed along the way
      for (let i = 0; i < 12; i++) {
        const h = (k: number) => hash01(v.seed + i * 977 + k * 13);
        const back = path(Math.max(0, easeInOut(u - 0.02 - h(1) * 0.12)));
        const q = seen(r, add(back, [0, -0.3 * h(2), 0]));
        if (q)
          blit(
            g,
            'dot',
            m.lights[i % m.lights.length]!,
            v.X(q.x),
            v.Y(q.y),
            v.ppm * 0.03 * q.k,
            0.8 * (1 - h(1)),
          );
      }
    }
  }
  // impact: a ring, sparks and a big star that fades
  const it = t - C_CHARGE - C_FLY;
  if (it >= 0 && it < 4) {
    const p = seen(r, path(1));
    if (p) {
      const x = v.X(p.x);
      const y = v.Y(p.y);
      const ring = easeOut(clamp01(it / 1.2));
      g.strokeStyle = rgba(m.hi, (1 - ring) * 0.9);
      g.lineWidth = v.ppm * 0.03;
      g.beginPath();
      g.arc(x, y, v.ppm * 2.2 * ring, 0, TAU);
      g.stroke();
      burst(g, x, y, v.ppm * 2.4, clamp01(it / 2.6), m, v.seed, 70);
      drawStar(
        g,
        x,
        y,
        v.ppm * 0.45 * (0.6 + 0.4 * easeOut(clamp01(it / 0.6))),
        1 - smooth(1.8, 4, it),
        m,
        t,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// A present thrown across the room – it opens on the back wall with the greeting
// ---------------------------------------------------------------------------

const GIFTS = [GIFT_NAVY, GIFT_BURGUNDY, GIFT_CHAMPAGNE];

function present(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  m: Mood,
  open: number,
  pick = 0,
): void {
  // the photo present (look "images"); it swells and fades as it bursts open
  const url = GIFTS[Math.floor(Math.abs(pick)) % GIFTS.length]!;
  const img = use(url);
  if (img) {
    const hh = r * 2.5 * (1 + open * 0.35);
    const ww = (hh * img.naturalWidth) / img.naturalHeight;
    blit(g, 'glow', m.main, x, y, r * 3, 0.45);
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = 1 - open;
    g.drawImage(sized(url, hh), -ww / 2, -hh * 0.58, ww, hh);
    g.restore();
    return;
  }
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const w = r * 1.6;
  blit(g, 'glow', m.main, 0, 0, r * 3, 0.5);
  g.fillStyle = rgba(m.deep, 0.55);
  g.fillRect(-w / 2, -w / 2, w, w);
  g.strokeStyle = rgba(m.hi, 0.95);
  g.lineWidth = Math.max(1.5, r * 0.07);
  g.strokeRect(-w / 2, -w / 2, w, w);
  // ribbon cross
  g.strokeStyle = rgba(m.main, 1);
  g.lineWidth = Math.max(2, r * 0.16);
  g.beginPath();
  g.moveTo(0, -w / 2);
  g.lineTo(0, w / 2);
  g.moveTo(-w / 2, 0);
  g.lineTo(w / 2, 0);
  g.stroke();
  // lid + bow (lifts off when it opens)
  g.translate(0, -w / 2 - open * r * 1.5);
  g.rotate(-open * 0.6);
  g.fillStyle = rgba(m.deep, 0.7);
  g.fillRect(-w * 0.56, -r * 0.25, w * 1.12, r * 0.25);
  g.strokeStyle = rgba(m.hi, 0.95);
  g.lineWidth = Math.max(1.5, r * 0.07);
  g.strokeRect(-w * 0.56, -r * 0.25, w * 1.12, r * 0.25);
  g.strokeStyle = rgba(m.main, 1);
  g.lineWidth = Math.max(2, r * 0.12);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.ellipse(sd * r * 0.32, -r * 0.45, r * 0.32, r * 0.18, sd * 0.5, 0, TAU);
    g.stroke();
  }
  g.restore();
}

const G_FLY = 3.2;

export const giftAcross: SceneModule = canvasScene('giftAcross', (g, s, f) => {
  clear(g, s);
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  const r = room3(s);
  if (!r) return;
  const path = flightPath(r, v.seed + 5);
  const R0 = 0.32;
  const start = 1;
  if (t < start) {
    const p = seen(r, path(0));
    if (p) {
      const a = smooth(0, 0.6, t);
      present(g, v.X(p.x), v.Y(p.y), v.ppm * R0 * (0.7 + 0.3 * a), Math.sin(t * 8) * 0.08 * a, m, 0, v.seed);
    }
  }
  const u = (t - start) / G_FLY;
  if (u >= 0 && u <= 1) {
    const P = path(easeInOut(u));
    castGlow(g, v, r, P, m.main, 0.8);
    const p = seen(r, P);
    if (p) present(g, v.X(p.x), v.Y(p.y), v.ppm * R0 * p.k, u * TAU * 2.2, m, 0, v.seed);
  }
  const it = t - start - G_FLY;
  if (it >= 0) {
    const p = seen(r, path(1));
    if (p) {
      const x = v.X(p.x);
      const y = v.Y(p.y);
      const away = smooth(5.5, 7, it);
      if (it < 1.1) present(g, x, y, v.ppm * R0, 0, m, easeOut(clamp01(it / 0.8)), v.seed);
      burst(g, x, y - v.ppm * R0, v.ppm * 2.2, clamp01(it / 2.2), m, v.seed + 3, 80, -0.2);
      // the greeting rises out of it on the wall where it landed
      const face = r.self;
      if (face) {
        const unit = Math.min(face.rect.h, face.rect.w * 0.8) * v.ppm * 0.75;
        drawBrandBlock(
          g,
          brandOf(s),
          m,
          v.X(face.rect.x + face.rect.w / 2),
          v.Y(face.rect.y + face.rect.h * 0.42),
          unit,
          face.rect.w * v.ppm * 0.75,
          clamp01((it - 1.1) / 3),
          1 - away,
          t,
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Snowballs – thrown to and fro, they burst where they land
// ---------------------------------------------------------------------------

const THROW = 2.3;

export const snowballs: SceneModule = canvasScene('snowballs', (g, s, f) => {
  clear(g, s);
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  const r = room3(s);
  if (!r) return;
  for (let k = 0; k < 5; k++) {
    const t0 = k * THROW * 0.8;
    const lt = t - t0;
    if (lt < 0 || lt > THROW + 2.2) continue;
    const path = flightPath(r, v.seed + k * 17, r.backReal && k % 2 === 1);
    const u = lt / THROW;
    if (u <= 1) {
      const P = path(u);
      castGlow(g, v, r, P, m.snow, 0.5);
      const p = seen(r, P);
      if (p) {
        const rad = v.ppm * 0.12 * p.k;
        blit(g, 'glow', m.snow, v.X(p.x), v.Y(p.y), rad * 2.6, 0.5);
        g.fillStyle = rgba(m.snow, 0.95);
        g.beginPath();
        g.arc(v.X(p.x), v.Y(p.y), rad, 0, TAU);
        g.fill();
        g.strokeStyle = rgba(m.main, 0.6);
        g.lineWidth = Math.max(1, rad * 0.08);
        g.stroke();
      }
    } else {
      // splat: a white star of snow, crumbs sliding down the wall
      const p = seen(r, path(1));
      if (!p) continue;
      const it = lt - THROW;
      const x = v.X(p.x);
      const y = v.Y(p.y);
      const a = 1 - smooth(1.2, 2.2, it);
      const R = v.ppm * 0.35 * easeOut(clamp01(it / 0.25));
      g.fillStyle = rgba(m.snow, 0.85 * a);
      g.beginPath();
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * TAU;
        const rr = R * (0.55 + 0.45 * hash01(v.seed + k * 31 + i));
        g.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
      }
      g.closePath();
      g.fill();
      for (let i = 0; i < 14; i++) {
        const h = (n: number) => hash01(v.seed + k * 977 + i * 31 + n);
        const ang = h(1) * TAU;
        const d = R * (1 + h(2) * 1.6) * easeOut(clamp01(it / 0.4));
        blit(
          g,
          'dot',
          m.snow,
          x + Math.cos(ang) * d,
          y + Math.sin(ang) * d + it * it * v.ppm * 0.6 * h(3),
          v.ppm * 0.04,
          a,
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// A wave of light running round all the walls (and over floor and ceiling)
// ---------------------------------------------------------------------------

export const lightWave: SceneModule = canvasScene('lightWave', (g, s, f) => {
  clear(g, s);
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  const cx = v.main.x + v.main.w / 2;
  const half = v.wrap ? v.wrap.w / 2 : v.walls.w / 2 + 2;
  const waves = [
    { t0: 0, col: m.main },
    { t0: 2.6, col: m.hi },
  ];
  g.globalCompositeOperation = 'lighter';
  for (const w of waves) {
    const lt = t - w.t0;
    if (lt < 0 || lt > 5) continue;
    const d = easeInOut(clamp01(lt / 4.2)) * half;
    const a = smooth(0, 0.4, lt) * (1 - smooth(4.2, 5, lt));
    const band = 0.6;
    if (v.role === 'main' || v.role === 'side') {
      for (const sd of [-1, 1]) {
        for (const x of v.xs(cx + sd * d, band * 2)) {
          const gr = g.createLinearGradient(v.X(x - band), 0, v.X(x + band), 0);
          gr.addColorStop(0, rgba(w.col, 0));
          gr.addColorStop(0.5, rgba(w.col, 0.55 * a));
          gr.addColorStop(1, rgba(w.col, 0));
          g.fillStyle = gr;
          g.fillRect(v.X(x - band), v.Y(v.walls.y), band * 2 * v.ppm, v.walls.h * v.ppm);
          for (let i = 0; i < 26; i++) {
            const h = (n: number) => hash01(v.seed + i * 131 + n * 7 + (sd > 0 ? 0 : 999));
            const y = v.walls.y + h(1) * v.walls.h;
            const xx = x + (h(2) - 0.5) * band * 1.4;
            blit(
              g,
              h(3) < 0.25 ? 'star' : 'dot',
              m.lights[i % m.lights.length]!,
              v.X(xx),
              v.Y(y),
              v.ppm * (h(3) < 0.25 ? 0.14 : 0.04),
              a * (0.5 + 0.5 * Math.sin(t * 9 + i)),
            );
          }
        }
      }
    } else {
      // floor and ceiling: the wave crosses from the front edge to the back
      const depthP = clamp01(d / half);
      const y = v.role === 'ground' ? v.r.y + depthP * v.r.h : v.r.y + v.r.h - depthP * v.r.h;
      const gr = g.createLinearGradient(0, v.Y(y - band), 0, v.Y(y + band));
      gr.addColorStop(0, rgba(w.col, 0));
      gr.addColorStop(0.5, rgba(w.col, 0.5 * a));
      gr.addColorStop(1, rgba(w.col, 0));
      g.fillStyle = gr;
      g.fillRect(0, v.Y(y - band), s.w, band * 2 * v.ppm);
    }
  }
  g.globalCompositeOperation = 'source-over';
});

// ---------------------------------------------------------------------------
// Lights from every wall gather into the logo (or a star) on the main wall
// ---------------------------------------------------------------------------

const shapeCache = new WeakMap<object, [number, number][]>();

/** Points (0..1, 0..1 of the logo box) where the logo is not transparent / not background. */
function logoPoints(img: CanvasImageSource, aspect: number): [number, number][] {
  const hit = shapeCache.get(img as object);
  if (hit) return hit;
  const W = 120;
  const H = Math.max(8, Math.round(W / aspect));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const out: [number, number][] = [];
  if (g) {
    g.drawImage(img, 0, 0, W, H);
    try {
      const d = g.getImageData(0, 0, W, H).data;
      const bg = [d[0]!, d[1]!, d[2]!, d[3]!];
      const opaque = bg[3]! > 200;
      for (let y = 0; y < H; y += 2)
        for (let x = 0; x < W; x += 2) {
          const i = (y * W + x) * 4;
          const on = opaque
            ? Math.abs(d[i]! - bg[0]!) + Math.abs(d[i + 1]! - bg[1]!) + Math.abs(d[i + 2]! - bg[2]!) > 90
            : d[i + 3]! > 120;
          if (on) out.push([x / W, y / H]);
        }
    } catch {
      /* unreadable picture: no points */
    }
  }
  // keep it to a sensible number of lights
  const max = 900;
  const res = out.length > max ? out.filter((_, i) => i % Math.ceil(out.length / max) === 0) : out;
  shapeCache.set(img as object, res);
  return res;
}

function starPoints(): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const a0 = -Math.PI / 2 + (k / 10) * TAU;
    const a1 = -Math.PI / 2 + ((k + 1) / 10) * TAU;
    const r0 = k % 2 ? 0.2 : 0.5;
    const r1 = k % 2 ? 0.5 : 0.2;
    for (let i = 0; i < 30; i++) {
      const u = i / 30;
      pts.push([
        0.5 + Math.cos(a0) * r0 * (1 - u) + Math.cos(a1) * r1 * u,
        0.5 + Math.sin(a0) * r0 * (1 - u) + Math.sin(a1) * r1 * u,
      ]);
    }
  }
  return pts;
}
const STAR_PTS = starPoints();
let sweepCanvas: HTMLCanvasElement | null = null;

export const logoReveal: SceneModule = canvasScene('logoReveal', (g, s, f) => {
  clear(g, s);
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  const b = brandOf(s);
  const logo = b.logo;
  const pts = logo ? logoPoints(logo.img, logo.aspect) : STAR_PTS;
  const aspect = logo ? logo.aspect : 1;
  const M = v.main;
  const boxH = Math.min(M.h * 0.42, (M.w * 0.7) / aspect);
  const boxW = boxH * aspect;
  const bx = M.x + M.w / 2 - boxW / 2;
  const by = M.y + M.h * 0.42 - boxH / 2;
  const fadeOut = smooth(12, 14, t);
  g.globalCompositeOperation = 'lighter';
  pts.forEach(([px, py], i) => {
    const h = (k: number) => hash01(v.seed + i * 7919 + k * 104729);
    const tx = bx + px * boxW;
    const ty = by + py * boxH;
    const sx = v.walls.x + h(1) * v.walls.w;
    const sy = v.walls.y + h(2) * v.walls.h;
    const dx = v.wrap ? mod(tx - sx + v.wrap.w / 2, v.wrap.w) - v.wrap.w / 2 : tx - sx;
    const fly = easeInOut(clamp01((t - 0.8 - h(3) * 2.5) / 3.5));
    // on the way out they burst away from the middle
    const out = easeOut(clamp01((t - 11.5 - h(4) * 0.8) / 2.2));
    const ox = (tx - (M.x + M.w / 2)) * out * 3;
    const oy = (ty - (M.y + M.h * 0.42)) * out * 3 + out * out * 1.5;
    const x = sx + dx * fly + ox;
    const y = sy + (ty - sy) * fly - Math.sin(fly * Math.PI) * v.walls.h * 0.15 + oy;
    const a = smooth(0, 1, t - h(3)) * (1 - out) * (logo ? 1 - 0.75 * smooth(6.5, 8, t) : 1);
    if (a <= 0.01) return;
    for (const xx of v.xs(x, 0.3))
      blit(
        g,
        'dot',
        m.lights[i % m.lights.length]!,
        v.X(xx),
        v.Y(y),
        v.ppm * 0.045,
        a * (0.6 + 0.4 * Math.sin(t * 5 + i)),
      );
  });
  g.globalCompositeOperation = 'source-over';
  if (v.role !== 'main') return;
  const show = smooth(6.5, 8, t) * (1 - fadeOut);
  if (logo && show > 0) {
    blit(g, 'glow', m.main, v.X(bx + boxW / 2), v.Y(by + boxH / 2), boxW * v.ppm * 0.8, 0.4 * show);
    // the logo with a light sweeping over it (only over the logo itself)
    const lw = Math.max(2, Math.round(boxW * v.ppm));
    const lh = Math.max(2, Math.round(boxH * v.ppm));
    if (!sweepCanvas) sweepCanvas = document.createElement('canvas');
    if (sweepCanvas.width !== lw || sweepCanvas.height !== lh) {
      sweepCanvas.width = lw;
      sweepCanvas.height = lh;
    }
    const q = sweepCanvas.getContext('2d')!;
    q.globalCompositeOperation = 'source-over';
    q.clearRect(0, 0, lw, lh);
    q.drawImage(logo.img, 0, 0, lw, lh);
    const sw = clamp01((t - 8.2) / 1.6);
    if (sw > 0 && sw < 1) {
      const x = lw * (sw * 1.4 - 0.2);
      const gr = q.createLinearGradient(x - lw * 0.15, 0, x + lw * 0.15, 0);
      gr.addColorStop(0, rgba(m.hi, 0));
      gr.addColorStop(0.5, rgba(m.main, 0.85));
      gr.addColorStop(1, rgba(m.hi, 0));
      q.globalCompositeOperation = 'source-atop';
      q.fillStyle = gr;
      q.fillRect(0, 0, lw, lh);
    }
    g.globalAlpha = show;
    g.drawImage(sweepCanvas, v.X(bx), v.Y(by));
    g.globalAlpha = 1;
  } else if (!logo && show > 0) {
    const cx = v.X(bx + boxW / 2);
    const cy = v.Y(by + boxH / 2);
    starShape(g, cx, cy, boxH * v.ppm * 0.5);
    g.strokeStyle = rgba(m.hi, show);
    g.lineWidth = v.ppm * 0.02;
    g.stroke();
  }
  // the title below
  const ta = smooth(8, 9.5, t) * (1 - fadeOut);
  if (ta > 0 && b.title) {
    const unit = Math.min(M.h, M.w * 0.8) * v.ppm;
    drawBrandBlock(
      g,
      { ...b, logo: null, footer: '', subtitle: '' },
      m,
      v.X(M.x + M.w / 2),
      v.Y(by + boxH) + unit * 0.3,
      unit * 0.8,
      M.w * v.ppm * 0.8,
      1,
      ta,
      t,
      false,
    );
  }
});
