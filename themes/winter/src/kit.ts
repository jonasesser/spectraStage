/**
 * Shared building blocks of the winter theme: colour moods, pre-rendered light sprites (fast:
 * thousands of soft lights per frame are plain drawImage calls), the window of a surface into the
 * shared world (stage meters) and the world-wide snowfall.
 *
 * Everything is a pure function of (time, world seed, params, size) – several projectors that
 * show parts of the same world draw exactly the same flakes, lights and lines.
 */
import { createRng, type BBox } from '@spectrastage/shared';
import type { DrawState } from '@spectrastage/engine';
import { hash01, memo, TAU } from '@spectrastage/engine';
import { photoFlake } from './flakes.ts';

// ---------------------------------------------------------------------------
// Params & colours
// ---------------------------------------------------------------------------

export function num(s: DrawState, key: string, d: number): number {
  const v = s.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

export function bool(s: DrawState, key: string, d: boolean): boolean {
  const v = s.params[key];
  return typeof v === 'boolean' ? v : d;
}

export function str(s: DrawState, key: string, d: string): string {
  const v = s.params[key];
  return typeof v === 'string' ? v : d;
}

export interface Mood {
  /** Night background, top and bottom (kept very dark: dark = no light on the wall). */
  bgTop: string;
  bgBottom: string;
  /** Main line / light colour (gold, silver …). */
  main: string;
  /** Brighter highlight of it. */
  hi: string;
  /** Second, deeper colour. */
  deep: string;
  /** A small accent (used sparingly). */
  accent: string;
  /** Snow and stars. */
  snow: string;
  /** Bokeh colours. */
  lights: string[];
}

export const MOODS: Record<string, Mood> = {
  gold: {
    bgTop: '#010208',
    bgBottom: '#06101f',
    main: '#e9c37a',
    hi: '#fff1d2',
    deep: '#a77a32',
    accent: '#f6dca0',
    snow: '#f4f7ff',
    lights: ['#ffd78a', '#ffe9be', '#f3b765', '#fff4dc', '#e7c17c'],
  },
  silver: {
    bgTop: '#010309',
    bgBottom: '#061224',
    main: '#cfe0ff',
    hi: '#ffffff',
    deep: '#6f8fc8',
    accent: '#9fc4ff',
    snow: '#ffffff',
    lights: ['#cfe0ff', '#ffffff', '#9fc4ff', '#e3ecff', '#b9d0ff'],
  },
  warm: {
    bgTop: '#030104',
    bgBottom: '#120a10',
    main: '#ffd29a',
    hi: '#fff4e4',
    deep: '#c2733a',
    accent: '#d8424f',
    snow: '#fff8f0',
    lights: ['#ffcf8f', '#fff0d8', '#ffb36b', '#e8545f', '#ffe1b0'],
  },
  blue: {
    bgTop: '#00030c',
    bgBottom: '#03183a',
    main: '#e9c37a',
    hi: '#ffffff',
    deep: '#2d5fb5',
    accent: '#7fb2ff',
    snow: '#eef5ff',
    lights: ['#7fb2ff', '#ffffff', '#e9c37a', '#a9cbff', '#ffe3a8'],
  },
};

const moodMix = new Map<string, Mood>();

function blendMood(a: Mood, b: Mood, k: number): Mood {
  return {
    bgTop: mix(a.bgTop, b.bgTop, k),
    bgBottom: mix(a.bgBottom, b.bgBottom, k),
    main: mix(a.main, b.main, k),
    hi: mix(a.hi, b.hi, k),
    deep: mix(a.deep, b.deep, k),
    accent: mix(a.accent, b.accent, k),
    snow: mix(a.snow, b.snow, k),
    lights: a.lights.map((c, i) => mix(c, b.lights[i % b.lights.length]!, k)),
  };
}

/**
 * The colour mood: the scene's own – or, when the guests wished for another one, gliding over
 * to it (in small steps, so the light sprites stay few).
 */
export function mood(s: DrawState): Mood {
  const own = str(s, 'mood', 'gold');
  const w = s.greetings?.weather().mood;
  if (!w) return MOODS[own] ?? MOODS.gold!;
  const from = w.from || own;
  const to = w.to || own;
  const k = Math.round(w.k * 24) / 24;
  if (k <= 0 || from === to) return MOODS[k >= 1 ? to : from] ?? MOODS.gold!;
  if (k >= 1) return MOODS[to] ?? MOODS.gold!;
  const key = `${from}|${to}|${k}`;
  let m = moodMix.get(key);
  if (!m) {
    m = blendMood(MOODS[from] ?? MOODS.gold!, MOODS[to] ?? MOODS.gold!, k);
    if (moodMix.size > 400) moodMix.clear();
    moodMix.set(key, m);
  }
  return m;
}

export function speedOf(s: DrawState): number {
  return num(s, 'speed', 1);
}

/** rgba() from #rrggbb. */
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}

export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(((x >> sh) & 255) * (1 - t) + ((y >> sh) & 255) * t);
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
}

/** The colour with more (k > 0) or less (k < 0) saturation, same brightness. */
export function saturate(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mx = Math.max(...c);
  const avg = (c[0]! + c[1]! + c[2]!) / 3;
  const o = c.map((x) => x + (x - avg) * k);
  // keep the brightest channel where it was
  const omx = Math.max(...o);
  const f = omx > 0 ? mx / omx : 1;
  const q = o.map((x) => Math.round(Math.max(0, Math.min(255, x * f))));
  return `#${((1 << 24) | (q[0]! << 16) | (q[1]! << 8) | q[2]!).toString(16).slice(1)}`;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOut = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const mod = (a: number, n: number) => ((a % n) + n) % n;

// ---------------------------------------------------------------------------
// Sprites (pre-rendered once per colour)
// ---------------------------------------------------------------------------

export type SpriteKind = 'dot' | 'bokeh' | 'flake' | 'star' | 'glow' | 'core';
/** Sprite sizes: each light is drawn from the smallest sprite that is at least as large as it is
 * on the wall, so even a big light on a 4K projector is never an upscaled (blurry) bitmap. */
const SPRITE_TIERS = [32, 64, 128, 256, 512] as const;
const SPRITE_PX = 128;
const sprites = new Map<string, HTMLCanvasElement>();
let spritePixels = 0;

/** Smooth bell-shaped falloff as gradient stops (no visible rings or shelves). */
function bell(gr: CanvasGradient, color: string, a: number, from = 0, to = 1, steps = 10): void {
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const e0 = Math.exp(-4.6);
    gr.addColorStop(from + (to - from) * u, rgba(color, (a * (Math.exp(-u * u * 4.6) - e0)) / (1 - e0)));
  }
}

/** A light sprite (square, centred), `px` wide. */
export function sprite(kind: SpriteKind, color: string, px: number = SPRITE_PX): HTMLCanvasElement {
  const key = `${kind}|${color}|${px}`;
  let c = sprites.get(key);
  if (c) return c;
  if (spritePixels > 28_000_000 || sprites.size > 1400) {
    sprites.clear();
    spritePixels = 0;
  }
  c = document.createElement('canvas');
  c.width = c.height = px;
  spritePixels += px * px;
  const g = c.getContext('2d')!;
  const m = px / 2;
  const SPRITE_PX_ = px;
  if (kind === 'core') {
    // a crisp point of light: small white-hot centre, the colour around it, short soft edge
    const gr = g.createRadialGradient(m, m, 0, m, m, m);
    gr.addColorStop(0, rgba('#ffffff', 1));
    gr.addColorStop(0.16, rgba(mix(color, '#ffffff', 0.55), 0.98));
    gr.addColorStop(0.34, rgba(color, 0.72));
    gr.addColorStop(0.52, rgba(color, 0.26));
    gr.addColorStop(0.7, rgba(color, 0.07));
    gr.addColorStop(0.86, rgba(color, 0.015));
    gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, px, px);
    sprites.set(key, c);
    return c;
  }
  if (kind === 'dot' || kind === 'glow') {
    const gr = g.createRadialGradient(m, m, 0, m, m, m);
    if (kind === 'dot') {
      // a small bright core in a soft bell-shaped halo (no flat shelf that adds up to a blob)
      gr.addColorStop(0, rgba('#ffffff', 1));
      gr.addColorStop(0.07, rgba(mix(color, '#ffffff', 0.5), 0.97));
      gr.addColorStop(0.16, rgba(color, 0.62));
      bell(gr, color, 0.3, 0.24, 1, 10);
    } else {
      bell(gr, color, 0.5, 0, 1, 14);
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, SPRITE_PX_, SPRITE_PX_);
  } else if (kind === 'bokeh') {
    // an out-of-focus light as a real lens draws it: an evenly lit disc, a little brighter
    // towards a crisp (anti-aliased) rim, a faint ring inside it and the light slightly
    // off-centre – no flat, cut-out circle
    const R = m * 0.94;
    g.save();
    g.beginPath();
    g.arc(m, m, R, 0, TAU);
    g.clip();
    const gr = g.createRadialGradient(m - R * 0.12, m - R * 0.14, 0, m, m, R);
    gr.addColorStop(0, rgba(color, 0.5));
    gr.addColorStop(0.55, rgba(color, 0.52));
    gr.addColorStop(0.8, rgba(color, 0.6));
    gr.addColorStop(0.92, rgba(mix(color, '#ffffff', 0.3), 0.85));
    gr.addColorStop(0.975, rgba(color, 0.55));
    gr.addColorStop(1, rgba(color, 0.15));
    g.fillStyle = gr;
    g.fillRect(0, 0, px, px);
    // the faint "onion" ring of real lenses
    const rg = g.createRadialGradient(m, m, R * 0.5, m, m, R * 0.66);
    rg.addColorStop(0, rgba(color, 0));
    rg.addColorStop(0.5, rgba(color, 0.06));
    rg.addColorStop(1, rgba(color, 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, px, px);
    g.restore();
    // a soft bloom just outside the rim
    const og = g.createRadialGradient(m, m, R * 0.9, m, m, m);
    og.addColorStop(0, rgba(color, 0.1));
    og.addColorStop(1, rgba(color, 0));
    g.fillStyle = og;
    g.beginPath();
    g.arc(m, m, m, 0, TAU);
    g.arc(m, m, R, 0, TAU, true);
    g.fill();
  } else if (kind === 'flake') {
    // an ice crystal (stellar dendrite): six fine arms, each with three pairs of side branches
    // that get shorter towards the tip, a small hexagonal plate in the middle, crisp strokes on
    // a faint glow
    const gr = g.createRadialGradient(m, m, 0, m, m, m);
    bell(gr, color, 0.28, 0, 1, 10);
    g.fillStyle = gr;
    g.fillRect(0, 0, SPRITE_PX_, SPRITE_PX_);
    const R = m * 0.9;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = rgba(color, 0.95);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const P = (d: number, side: number, len: number): [number, number] => {
        const ba = a + side * 1.05;
        return [m + ca * d + Math.cos(ba) * len, m + sa * d + Math.sin(ba) * len];
      };
      // the arm: a bit thicker at the root
      g.lineWidth = SPRITE_PX_ * 0.03;
      g.beginPath();
      g.moveTo(m, m);
      g.lineTo(m + ca * R * 0.55, m + sa * R * 0.55);
      g.stroke();
      g.lineWidth = SPRITE_PX_ * 0.02;
      g.beginPath();
      g.moveTo(m + ca * R * 0.5, m + sa * R * 0.5);
      g.lineTo(m + ca * R, m + sa * R);
      g.stroke();
      g.lineWidth = SPRITE_PX_ * 0.016;
      for (const [d, len] of [
        [0.34, 0.2],
        [0.56, 0.24],
        [0.76, 0.15],
      ] as const)
        for (const sd of [-1, 1]) {
          const [bx, by] = P(R * d, 0, 0);
          const [ex, ey] = P(R * d, sd, R * len);
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(ex, ey);
          g.stroke();
        }
    }
    // hexagonal plate
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      const x = m + Math.cos(a) * R * 0.16;
      const y = m + Math.sin(a) * R * 0.16;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
    g.fillStyle = rgba(color, 0.5);
    g.fill();
    g.lineWidth = SPRITE_PX_ * 0.012;
    g.stroke();
    const cg = g.createRadialGradient(m, m, 0, m, m, R * 0.12);
    cg.addColorStop(0, rgba('#ffffff', 0.95));
    cg.addColorStop(1, rgba(color, 0));
    g.fillStyle = cg;
    g.fillRect(m - R * 0.12, m - R * 0.12, R * 0.24, R * 0.24);
  } else {
    // twinkling star: bright core with four long, needle-fine rays (tapered, fading) and four
    // shorter diagonal ones – the way a bright light looks through a lens
    const gr = g.createRadialGradient(m, m, 0, m, m, m * 0.3);
    gr.addColorStop(0, rgba('#ffffff', 1));
    gr.addColorStop(0.18, rgba(mix(color, '#ffffff', 0.5), 0.85));
    bell(gr, color, 0.5, 0.3, 1, 8);
    g.fillStyle = gr;
    g.fillRect(0, 0, SPRITE_PX_, SPRITE_PX_);
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * TAU;
      const len = (k % 2 ? 0.42 : 0.98) * m;
      const wd = (k % 2 ? 0.012 : 0.018) * SPRITE_PX_;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const lg = g.createLinearGradient(m, m, m + ca * len, m + sa * len);
      lg.addColorStop(0, rgba('#ffffff', 0.95));
      lg.addColorStop(0.2, rgba(mix(color, '#ffffff', 0.4), 0.55));
      lg.addColorStop(0.55, rgba(color, 0.16));
      lg.addColorStop(1, rgba(color, 0));
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(m - sa * wd, m + ca * wd);
      g.quadraticCurveTo(m + ca * len * 0.3 - sa * wd * 0.35, m + sa * len * 0.3 + ca * wd * 0.35, m + ca * len, m + sa * len);
      g.quadraticCurveTo(m + ca * len * 0.3 + sa * wd * 0.35, m + sa * len * 0.3 - ca * wd * 0.35, m + sa * wd, m - ca * wd);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  sprites.set(key, c);
  return c;
}

/** Draw a sprite centred at (x, y) with radius r (px). */
export function blit(
  g: CanvasRenderingContext2D,
  kind: SpriteKind,
  color: string,
  x: number,
  y: number,
  r: number,
  alpha = 1,
  rot = 0,
): void {
  if (r <= 0.2 || alpha <= 0.003) return;
  g.globalAlpha = Math.min(1, alpha);
  const d = r * 2;
  const px = SPRITE_TIERS.find((p) => p >= d) ?? 512;
  const img = sprite(kind, color, kind === 'flake' || kind === 'star' ? Math.max(64, px) : px);
  if (rot) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.drawImage(img, -r, -r, d, d);
    g.restore();
  } else g.drawImage(img, x - r, y - r, d, d);
  g.globalAlpha = 1;
}

/**
 * One point of light the way a camera sees it: a crisp, small core (`r` px) and a faint, wide
 * bloom around it. Many of them side by side stay separate points – never a washed-out blob.
 * Draw with 'lighter' compositing.
 */
export function light(
  g: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  r: number,
  alpha = 1,
  bloom = 1,
): void {
  if (alpha <= 0.003 || r <= 0.05) return;
  if (bloom > 0) blit(g, 'glow', color, x, y, r * 7 * Math.sqrt(bloom), alpha * 0.16 * Math.min(1, bloom));
  blit(g, 'core', color, x, y, Math.max(1.2, r * 1.9), alpha);
}

/**
 * A line of light: the crisp line itself with a soft glow that falls off smoothly (several faint,
 * ever narrower strokes – no visible band edge). `path` builds the path (beginPath included).
 */
export function glowStroke(
  g: CanvasRenderingContext2D,
  path: () => void,
  color: string,
  hi: string,
  lw: number,
  alpha = 1,
  glow = 1,
): void {
  if (alpha <= 0.003) return;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const op = g.globalCompositeOperation;
  g.globalCompositeOperation = 'lighter';
  path();
  if (glow > 0)
    for (const f of [7, 5.2, 3.8, 2.7, 1.9]) {
      g.strokeStyle = rgba(color, 0.035 * alpha * glow);
      g.lineWidth = lw * f;
      g.stroke();
    }
  g.globalCompositeOperation = op;
  g.strokeStyle = rgba(color, 0.95 * alpha);
  g.lineWidth = lw;
  g.stroke();
  g.strokeStyle = rgba(hi, 0.6 * alpha);
  g.lineWidth = Math.max(0.6, lw * 0.35);
  g.stroke();
}

/**
 * A tapered, fading trail behind a moving light: from the head (`w` px wide) it narrows to a
 * fine point at the tail and fades out, with a soft glow around it. `pts` run from the head
 * to the tail (at least two points; any curve).
 */
export function streak(
  g: CanvasRenderingContext2D,
  pts: [number, number][],
  w: number,
  color: string,
  hi: string,
  alpha = 1,
): void {
  if (pts.length < 2 || alpha <= 0.003 || w <= 0) return;
  const n = pts.length;
  const [hx, hy] = pts[0]!;
  const [tx, ty] = pts[n - 1]!;
  // cumulative length for the taper
  const acc = [0];
  for (let i = 1; i < n; i++)
    acc.push(acc[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const L = acc[n - 1]! || 1;
  const band = (width: number, a: number, c0: string, c1: string) => {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a0 = pts[Math.max(0, i - 1)]!;
      const a1 = pts[Math.min(n - 1, i + 1)]!;
      let dx = a1[0] - a0[0];
      let dy = a1[1] - a0[1];
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const u = acc[i]! / L;
      // thick near the head, then a long, slender taper
      const hw = (width / 2) * Math.pow(1 - u, 1.6);
      left.push([pts[i]![0] - dy * hw, pts[i]![1] + dx * hw]);
      right.push([pts[i]![0] + dy * hw, pts[i]![1] - dx * hw]);
    }
    const gr = g.createLinearGradient(hx, hy, tx, ty);
    gr.addColorStop(0, rgba(c0, a));
    gr.addColorStop(0.08, rgba(c1, a * 0.85));
    gr.addColorStop(0.35, rgba(c1, a * 0.35));
    gr.addColorStop(0.7, rgba(c1, a * 0.08));
    gr.addColorStop(1, rgba(c1, 0));
    g.fillStyle = gr;
    g.beginPath();
    // round cap at the head
    const ang = Math.atan2(pts[0]![1] - pts[1]![1], pts[0]![0] - pts[1]![0]);
    g.arc(hx, hy, width / 2, ang - Math.PI / 2, ang + Math.PI / 2);
    for (const [x, y] of right) g.lineTo(x, y);
    for (let i = left.length - 1; i >= 0; i--) g.lineTo(left[i]![0], left[i]![1]);
    g.closePath();
    g.fill();
  };
  const op = g.globalCompositeOperation;
  g.globalCompositeOperation = 'lighter';
  // the glow: several faint, ever narrower bands add up to a soft falloff without visible edges
  for (const f of [5.5, 4.4, 3.5, 2.8, 2.2, 1.7]) band(w * f, 0.045 * alpha, color, color);
  band(w, 0.85 * alpha, hi, color);
  band(w * 0.38, alpha, '#ffffff', hi);
  g.globalCompositeOperation = op;
}

// ---------------------------------------------------------------------------
// The shared world
// ---------------------------------------------------------------------------

export type Role = 'main' | 'side' | 'ground' | 'ceiling';

export interface View {
  /** This surface's window into the world (stage meters, y down). */
  r: BBox;
  ppm: number;
  role: Role;
  /** Index among surfaces of the same role. */
  idx: number;
  /** The main wall (the centrepiece lives here). */
  main: BBox;
  /** All walls together (main + side walls). */
  walls: BBox;
  /** Room mode: the walls go around, `w` meters after `x` the world repeats. */
  wrap: { x: number; w: number } | null;
  /** Shared seed (same on every surface and PC). */
  seed: number;
  /** World meters → pixels of this surface. */
  X(x: number): number;
  Y(y: number): number;
  /** The x positions (world) under which something at x shows here (room mode wraps). */
  xs(x: number, rad: number): number[];
}

// The look of the running world scene ("images" or "drawn"): effects and figures follow it.
let lookImages = true;
export function looksImages(): boolean {
  return lookImages;
}

export function view(s: DrawState): View {
  // only scenes with the switch set it (overlays without it follow the world scene)
  const lk = s.params.look;
  if (typeof lk === 'string') lookImages = lk !== 'drawn';
  const w = s.world;
  const ppm = s.ppm > 0 ? s.ppm : 100;
  const fallback: BBox = { x: 0, y: 0, w: s.w / ppm, h: s.h / ppm };
  const r = w?.self.rect ?? fallback;
  const role: Role = (w?.self.role as Role | undefined) ?? (s.kind === 'floor' ? 'ground' : 'main');
  const wallsList =
    w?.surfaces.filter((x) => x.role === 'main' || x.role === 'side').map((x) => x.rect) ?? [];
  const main =
    w?.surfaces.find((x) => x.role === 'main')?.rect ?? (role === 'main' ? r : (wallsList[0] ?? r));
  const walls = wallsList.length
    ? (() => {
        const x0 = Math.min(...wallsList.map((q) => q.x));
        const y0 = Math.min(...wallsList.map((q) => q.y));
        const x1 = Math.max(...wallsList.map((q) => q.x + q.w));
        const y1 = Math.max(...wallsList.map((q) => q.y + q.h));
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      })()
    : r;
  const wrap = w?.wrap && w.wrap.w > 0.5 ? w.wrap : null;
  return {
    r,
    ppm,
    role,
    idx: w?.self.roleIndex ?? 0,
    main,
    walls,
    wrap,
    seed: (w?.seed ?? s.seed) >>> 0,
    X: (x) => (x - r.x) * ppm,
    Y: (y) => (y - r.y) * ppm,
    xs(x, rad) {
      if (!wrap) return x + rad > r.x && x - rad < r.x + r.w ? [x] : [];
      const out: number[] = [];
      const base = x - Math.floor((x - r.x + rad) / wrap.w) * wrap.w;
      for (let k = 0; k < 3; k++) {
        const xx = base + k * wrap.w;
        if (xx - rad < r.x + r.w && xx + rad > r.x) out.push(xx);
      }
      return out;
    },
  };
}

/** Night background, continuous over the walls (by world height). */
export function background(g: CanvasRenderingContext2D, s: DrawState, v: View, m: Mood, level = 1): void {
  g.fillStyle = '#000';
  g.fillRect(0, 0, s.w, s.h);
  if (level <= 0) return;
  const k = num(s, 'glow', 0.5) * level;
  if (k <= 0.01) return;
  if (v.role === 'ground' || v.role === 'ceiling') {
    const gr = g.createRadialGradient(s.w / 2, s.h / 2, 0, s.w / 2, s.h / 2, Math.max(s.w, s.h) * 0.75);
    gr.addColorStop(0, rgba(m.bgBottom, k));
    gr.addColorStop(1, rgba(m.bgTop, k));
    g.fillStyle = gr;
  } else {
    const gr = g.createLinearGradient(0, v.Y(v.walls.y), 0, v.Y(v.walls.y + v.walls.h));
    gr.addColorStop(0, rgba(m.bgTop, k));
    gr.addColorStop(1, rgba(m.bgBottom, k));
    g.fillStyle = gr;
  }
  g.fillRect(0, 0, s.w, s.h);
}

/** Twinkling stars in the upper part of the walls (or everywhere on the ceiling), world-fixed. */
export function stars(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  m: Mood,
  t: number,
  perM2 = 1.2,
  upTo = 0.55,
): void {
  const all = v.role === 'ceiling';
  const top = all ? v.r.y : v.walls.y;
  const span = all ? v.r.h : v.walls.h * upTo;
  const cw = 1;
  const x0 = Math.floor(v.r.x / cw) - 1;
  const x1 = Math.ceil((v.r.x + v.r.w) / cw) + 1;
  const px = Math.max(1.2, v.ppm * 0.012);
  for (let c = x0; c <= x1; c++) {
    const key = v.wrap ? mod(c, Math.max(1, Math.round(v.wrap.w / cw))) : c;
    const n = Math.round(perM2 * span * cw * (0.5 + 0.5 * s.quality));
    for (let i = 0; i < n; i++) {
      const h = (k: number) => hash01(v.seed * 31 + key * 7919 + i * 104729 + k * 15485863 + (all ? 777 : 0));
      const x = c * cw + h(1) * cw;
      const y = top + h(2) * span;
      if (y < v.r.y || y > v.r.y + v.r.h || x < v.r.x - 0.1 || x > v.r.x + v.r.w + 0.1) continue;
      const tw = 0.45 + 0.55 * Math.sin(t * (0.6 + h(3) * 1.8) + h(4) * TAU);
      const big = h(5) > 0.93;
      const fade = all ? 1 : 1 - smooth(span * 0.6, span, y - top);
      if (big) blit(g, 'star', m.hi, v.X(x), v.Y(y), px * 7, 0.55 * tw * fade);
      else blit(g, 'dot', m.snow, v.X(x), v.Y(y), px * (1.6 + h(6) * 1.6), (0.3 + 0.5 * tw) * fade);
    }
  }
}

// ---------------------------------------------------------------------------
// Snow over the whole world
// ---------------------------------------------------------------------------

interface Flake {
  x: number;
  y: number;
  /** Fall speed m/s. */
  v: number;
  /** Radius m. */
  r: number;
  sway: number;
  sf: number;
  ph: number;
  /** 0 far, 1 mid, 2 near (bokeh). */
  layer: number;
  crystal: boolean;
}

function cellFlakes(seed: number, key: number, n: number, cw: number): Flake[] {
  const rng = createRng((seed ^ Math.imul(key + 1013, 2654435761)) >>> 0);
  return Array.from({ length: n }, () => {
    const lr = rng();
    const layer = lr < 0.55 ? 0 : lr < 0.93 ? 1 : 2;
    return {
      x: rng() * cw,
      y: rng(),
      v: layer === 0 ? 0.18 + rng() * 0.12 : layer === 1 ? 0.32 + rng() * 0.2 : 0.55 + rng() * 0.25,
      r: layer === 0 ? 0.006 + rng() * 0.009 : layer === 1 ? 0.016 + rng() * 0.014 : 0.05 + rng() * 0.05,
      sway: 0.05 + rng() * 0.22,
      sf: 0.25 + rng() * 0.6,
      ph: rng() * TAU,
      layer,
      crystal: layer === 1 && rng() < 0.3,
    };
  });
}

export interface SnowOpts {
  /** Floor: draw the growing snow blanket (off when the floor is already a snow picture). */
  blanket?: boolean;
  /** 0..2 (1 = gentle steady snowfall). */
  amount: number;
  /** Sideways drift (-1..1). */
  wind: number;
  color: string;
  /** Brightness 0..1. */
  alpha?: number;
  /** Include the big blurred flakes close to the eye. */
  near?: boolean;
  /** Look of the flakes: soft dots, ice crystals or little stars. */
  style?: 'soft' | 'crystal' | 'star';
  /** Snow comes and goes: none at first, slowly more, now and then it stops for a while. */
  flow?: boolean;
}

/**
 * The calm course of the snow over a scene (0..1): a light flurry at first, full after ~1.5 min;
 * then every ~7 min it eases off to a few flakes for a while and picks up again.
 */
/** How much snow has fallen after t seconds (seconds of full snowfall). */
export function snowFallen(t: number, flow: boolean): number {
  if (!flow) return t;
  let f = 0;
  for (let x = 0; x < t; x += 5) f += snowFlow(x) * Math.min(5, t - x);
  return f;
}

export function snowFlow(t: number): number {
  // a light flurry from the first seconds on, full after ~1.5 min; the pauses keep a few flakes
  const start = 0.3 * smooth(0, 6, t) + 0.7 * smooth(10, 90, t);
  const P = 420;
  const k = mod(t - 130, P);
  const rest =
    t < 130 ? 1 : k < 230 ? 1 : k < 300 ? 1 - smooth(230, 300, k) : k < 350 ? 0 : smooth(350, 420, k);
  return start * (0.22 + 0.78 * rest);
}

/** Falling snow on walls, settling flakes on the floor, flakes coming down from the ceiling. */
export function snow(g: CanvasRenderingContext2D, s: DrawState, v: View, t: number, oIn: SnowOpts): void {
  if (v.role === 'main') weatherNote(g, s);
  const o = oIn.flow ? { ...oIn, amount: oIn.amount * snowFlow(t) } : oIn;
  if (v.role === 'ground') return groundSnow(g, s, v, t, oIn, 0.45 + 0.55 * s.quality);
  if (o.amount <= 0.01) return;
  const alpha = o.alpha ?? 1;
  const q = 0.45 + 0.55 * s.quality;
  if (v.role === 'ceiling') return ceilingSnow(g, s, v, t, o, q);
  const top = v.walls.y - 0.4;
  const span = v.walls.h + 0.8;
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w)) : 0;
  const cw = v.wrap ? v.wrap.w / ring : 1;
  const margin = 0.4 + Math.abs(o.wind) * span * 0.35;
  const c0 = Math.floor((v.r.x - margin) / cw);
  const c1 = Math.ceil((v.r.x + v.r.w + margin) / cw);
  // flakes for the most snow there can be; the amount decides how many show (an amount that
  // changes makes flakes appear / go one by one – never a jump)
  const want = SNOW_DENSITY * Math.min(MAX_SNOW, o.amount) * q * span * cw;
  const perCell = Math.ceil(SNOW_DENSITY * MAX_SNOW * q * span * cw);
  const cache = memo(s, `snow:${perCell}:${cw.toFixed(3)}:${v.seed}`, () => new Map<number, Flake[]>());
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c;
    let list = cache.get(key);
    if (!list) {
      list = cellFlakes(v.seed, key, perCell, cw);
      cache.set(key, list);
    }
    for (let fi = 0; fi < list.length && fi < want + 1; fi++) {
      const f = list[fi]!;
      const show = Math.min(1, want - fi);
      if (show <= 0) break;
      if (f.layer === 2 && o.near === false) continue;
      const yy = top + mod(f.y * span + f.v * t, span);
      const prog = (yy - top) / span;
      const x = c * cw + f.x + Math.sin(t * f.sf + f.ph) * f.sway + o.wind * prog * span * 0.35;
      if (x < v.r.x - 0.3 || x > v.r.x + v.r.w + 0.3 || yy < v.r.y - 0.3 || yy > v.r.y + v.r.h + 0.3)
        continue;
      const fade = smooth(0, 0.06, prog) * (1 - smooth(0.92, 1, prog)) * show;
      const px = v.X(x);
      const py = v.Y(yy);
      const rad = Math.max(0.8, f.r * v.ppm);
      const style = o.style ?? 'crystal';
      if (f.layer === 2) {
        // close to the eye: out of focus – or a big crystal / star turning slowly
        // a flake right in front of the lens: a large, very soft disc of light (no hard rim)
        if (style === 'soft') blit(g, 'glow', o.color, px, py, rad * 1.8, 0.3 * alpha * fade);
        else if (f.sf > 0.6)
          // most near flakes pass out of focus: a large, soft, faint disc in front of the scene
          blit(g, 'glow', o.color, px, py, rad * 2.2, 0.5 * alpha * fade);
        else if (style === 'star' || !photoFlake(g, f.ph * 7, px, py, rad * 1.5, 0.75 * alpha * fade, t * 0.25 + f.ph))
          blit(
            g,
            style === 'star' ? 'star' : 'flake',
            o.color,
            px,
            py,
            rad * 1.5,
            0.55 * alpha * fade,
            t * 0.25 + f.ph,
          );
      } else if (f.layer === 1 && style !== 'soft' && (style === 'star' || f.crystal)) {
        const r = Math.max(3.5, rad * 2.2);
        if (style === 'star') {
          const tw = 0.6 + 0.4 * Math.sin(t * 3 + f.ph * 5);
          blit(g, 'star', o.color, px, py, r * 1.3, 0.9 * tw * alpha * fade, f.ph);
        } else if (!photoFlake(g, f.ph * 7, px, py, r * 1.1, 0.9 * alpha * fade, t * 0.4 + f.ph))
          blit(g, 'flake', o.color, px, py, r, 0.9 * alpha * fade, t * 0.4 + f.ph);
      } else if (f.layer === 0 && f.crystal && rad > 3) {
        if (!photoFlake(g, f.ph * 7, px, py, rad * 1.7, 0.8 * alpha * fade, t * 0.3 + f.ph))
          blit(g, 'flake', o.color, px, py, rad * 1.6, 0.8 * alpha * fade, t * 0.3 + f.ph);
      } else
        // a small round flake, lit softly – crisp edge, no halo blob
        blit(g, 'core', o.color, px, py, Math.max(1.4, rad * 1.7), (f.layer ? 0.85 : 0.55) * alpha * fade);
    }
  }
}

/** Value noise in world meters (smooth, 0..1). */
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (i: number, j: number) => hash01(seed + i * 374761393 + j * 668265263);
  const u = fx * fx * (3 - 2 * fx);
  const w = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
  return a + (b - a) * w;
}

const COVER_STAGES = 6;

/**
 * Stages of the snow cover on a floor (from a dusting to a closed blanket): pictures computed once
 * (world-fixed noise, deeper towards the wall where the drifts on the wall end).
 */
function coverStages(s: DrawState, v: View): HTMLCanvasElement[] {
  return memo(s, `cover:${v.seed}`, () => {
    // soft by nature: computed small and drawn scaled up (smooth edges, no blocks)
    const W = Math.max(8, Math.min(220, Math.round(v.r.w * 24)));
    const H = Math.max(8, Math.min(220, Math.round(v.r.h * 24)));
    const val = new Float32Array(W * H);
    // the edge at the main wall: the floor laid out below the main wall touches it at its top
    const wallY = v.main.y + v.main.h;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = v.r.x + ((i + 0.5) / W) * v.r.w;
        const y = v.r.y + ((j + 0.5) / H) * v.r.h;
        // mostly: deepest at the wall, thinner towards the room; a little unevenness on top
        const fromWall = Math.min(1, Math.abs(y - wallY) / Math.max(1, v.r.h));
        const n =
          0.55 * vnoise(x * 1.1 + 0.37, y * 1.3 + 0.11, v.seed) +
          0.3 * vnoise(x * 2.7 - y * 0.9, y * 2.9 + x * 0.8, v.seed + 7) +
          0.15 * vnoise(x * 5.3 + y * 2.1, y * 5.9 - x * 1.7, v.seed + 13);
        val[j * W + i] = 0.55 * (1 - fromWall) + 0.45 * n;
      }
    // light from the front-left: the slope of the snow surface brightens or darkens it
    const shade = new Float32Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const at = (ii: number, jj: number) =>
          val[Math.min(H - 1, Math.max(0, jj)) * W + Math.min(W - 1, Math.max(0, ii))]!;
        const dx = at(i + 1, j) - at(i - 1, j);
        const dy = at(i, j + 1) - at(i, j - 1);
        shade[j * W + i] = Math.max(0, Math.min(1, 0.6 + 2.2 * (-dx * 0.6 + dy * 0.8)));
      }
    return Array.from({ length: COVER_STAGES }, (_, st) => {
      const thr = 1 - ((st + 1) / COVER_STAGES) * 1.0;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      const im = g.createImageData(W, H);
      for (let p = 0; p < W * H; p++) {
        const a = Math.max(0, Math.min(1, (val[p]! - thr) / 0.3));
        const sm = a * a * (3 - 2 * a);
        // soft relief: a little lighter on top of the bumps, bluish in the hollows
        const lit = shade[p]!;
        im.data[p * 4] = Math.round(200 + 50 * lit);
        im.data[p * 4 + 1] = Math.round(212 + 40 * lit);
        im.data[p * 4 + 2] = 255;
        im.data[p * 4 + 3] = Math.round(sm * (95 + 55 * lit));
      }
      g.putImageData(im, 0, 0);
      return c;
    });
  });
}

/** How far the snow blanket on the floor has grown (0 bare … 1 closed). */
export function snowCover(t: number, o: SnowOpts): number {
  const amount = Math.min(MAX_SNOW, o.amount);
  return Math.min(1, (snowFallen(t, !!o.flow) * Math.min(1.5, amount)) / 190);
}

/**
 * On the floor the snow comes down and stays: every flake drifts in with the wind, settles with a
 * little glint and lies where it landed; between them a blanket builds up (patches that grow
 * together, deepest along the wall where the drifts on the wall continue). Now and then a breath
 * of wind blows a thin veil of powder over it. Everything follows the snow that has fallen, so
 * nothing ever jumps, and no snow yet means a bare floor.
 */
function groundSnow(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  t: number,
  o: SnowOpts,
  q: number,
): void {
  const amount = Math.min(MAX_SNOW, o.amount);
  if (amount <= 0.01) return;
  const A = o.alpha ?? 1;
  const flow = !!o.flow;
  // how much has fallen so far (seconds of full snowfall at amount 1)
  const fallen = snowFallen(t, flow) * amount;
  const rate = Math.max(0.04, (flow ? snowFlow(t) : 1) * amount);
  const area = v.r.w * v.r.h;

  // the blanket
  const cover = o.blanket === false ? 0 : snowCover(t, o);
  if (cover > 0.003) {
    const stages = coverStages(s, v);
    const pos = cover * COVER_STAGES;
    const k = Math.floor(pos);
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    if (k > 0) {
      g.globalAlpha = A;
      g.drawImage(stages[Math.min(COVER_STAGES - 1, k - 1)]!, 0, 0, s.w, s.h);
    }
    if (k < COVER_STAGES && pos - k > 0.01) {
      g.globalAlpha = A * (pos - k);
      g.drawImage(stages[k]!, 0, 0, s.w, s.h);
    }
    g.restore();
  }

  // a breath of wind: thin veils of powder drift over the blanket (every ~40 s, for ~12 s)
  if (cover > 0.25) {
    const gust = Math.max(0, Math.sin((t / 40) * TAU - 1.2));
    const gk = Math.pow(gust, 3) * (cover - 0.25);
    if (gk > 0.01) {
      const dir = o.wind >= 0 ? 1 : -1;
      for (let i = 0; i < Math.round(30 * q); i++) {
        const h = (kk: number) => hash01(v.seed * 29 + i * 7919 + kk * 104729 + v.idx * 41);
        const len = 0.5 + h(3) * 1.1;
        const x = v.r.x + mod(h(1) * v.r.w + dir * t * (0.35 + 0.3 * h(4)), v.r.w + len) - len;
        const y = v.r.y + h(2) * v.r.h;
        const gr = g.createLinearGradient(v.X(x), 0, v.X(x + len), 0);
        const c = rgba(o.color, 0.22 * gk * A * (0.5 + h(5)));
        gr.addColorStop(0, rgba(o.color, 0));
        gr.addColorStop(dir > 0 ? 0.8 : 0.2, c);
        gr.addColorStop(1, rgba(o.color, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(v.X(x + len / 2), v.Y(y), (len / 2) * v.ppm, v.ppm * (0.025 + 0.03 * h(6)), 0, 0, TAU);
        g.fill();
      }
    }
  }

  // single flakes: drift in, settle with a glint, then lie still (fading into the blanket)
  const perSec = (1.6 * area) / 4; // landings per second of full snowfall
  const total = Math.floor(fallen * perSec);
  const keep = Math.round(650 * q);
  const first = Math.max(0, total - keep);
  const landDur = 1.6;
  const st = o.style ?? 'crystal';
  const wdir = o.wind >= 0 ? 1 : -1;
  for (let i = first; i < total + Math.ceil(rate * perSec * landDur); i++) {
    const h = (kk: number) => hash01(v.seed * 13 + i * 7919 + kk * 104729 + v.idx * 31);
    // how far this flake is on its way down (1 = lies) – in fallen-snow units, so it follows the flow
    const p = Math.min(1, (fallen - i / perSec) / (rate * landDur) + 1);
    if (p <= 0) continue;
    const age = (total - i) / keep; // 0 newest … 1 oldest kept
    const kind = st === 'soft' || h(5) < 0.55 ? 'dot' : st === 'star' ? 'star' : 'flake';
    const lx = v.r.x + h(1) * v.r.w;
    const ly = v.r.y + h(2) * v.r.h;
    const base = v.ppm * (0.018 + h(3) * 0.016) * (kind === 'dot' ? 1.5 : 2.4);
    if (p < 1) {
      // coming down: bigger and softer (closer to the eye), sliding in with the wind, slowing down
      const e = 1 - Math.pow(1 - p, 2);
      const off = (1 - e) * (0.5 + 0.4 * h(7));
      const x = lx - wdir * off * 0.8;
      const y = ly - off * 0.35;
      blit(
        g,
        'dot',
        o.color,
        v.X(x),
        v.Y(y),
        base * (1 + 1.6 * (1 - e)),
        A * (0.25 + 0.6 * e) * Math.min(1, p * 4),
      );
      continue;
    }
    // just landed: a short glint
    const since = (fallen - i / perSec) / rate;
    const glint = since < 0.6 ? 1 - since / 0.6 : 0;
    const a = A * (0.6 + 0.35 * h(4)) * (1 - 0.75 * age) * (1 - 0.5 * cover);
    if (a <= 0.02 && glint <= 0) continue;
    if (kind !== 'flake' || !photoFlake(g, h(8) * 7, v.X(lx), v.Y(ly), base * 1.05, a, h(6) * 6))
      blit(g, kind, o.color, v.X(lx), v.Y(ly), base, a, h(6) * 6);
    if (glint > 0) blit(g, 'star', '#ffffff', v.X(lx), v.Y(ly), base * 2.2, A * 0.7 * glint);
  }
}

/** Looking up: flakes come down towards the eye – they appear small and grow outwards. */
function ceilingSnow(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  t: number,
  o: SnowOpts,
  q: number,
): void {
  const n = 7 * Math.min(MAX_SNOW, o.amount) * q * v.r.w * v.r.h;
  const cx = v.r.x + v.r.w / 2;
  const cy = v.r.y + v.r.h / 2;
  const life = 4;
  for (let i = 0; i < n; i++) {
    const h = (k: number) => hash01(v.seed * 17 + i * 7919 + k * 104729 + v.idx * 37);
    const p = mod(t / life + h(1), 1);
    const cyc = Math.floor(t / life + h(1));
    const hh = (k: number) => hash01(v.seed + i * 257 + cyc * 7919 + k * 15485863);
    const sx = v.r.x + hh(2) * v.r.w;
    const sy = v.r.y + hh(3) * v.r.h;
    const grow = p * p;
    const x = sx + (sx - cx) * grow * 0.5;
    const y = sy + (sy - cy) * grow * 0.5;
    const rad = v.ppm * (0.008 + grow * 0.05);
    const a = smooth(0, 0.2, p) * (1 - smooth(0.75, 1, p)) * Math.min(1, n - i);
    const st = o.style ?? 'crystal';
    const kind = st === 'soft' ? (grow > 0.6 ? 'bokeh' : 'dot') : st === 'star' ? 'star' : 'flake';
    blit(
      g,
      kind,
      o.color,
      v.X(x),
      v.Y(y),
      rad * (kind === 'dot' || kind === 'bokeh' ? 1.4 : 2),
      a * 0.7 * (o.alpha ?? 1),
      hh(6) * 6 + t * 0.3,
    );
  }
}

/** Flakes per m² of wall at amount 1 (gentle), and the most there can be. */
const SNOW_DENSITY = 15;
const MAX_SNOW = 3;

/** The snow options from the common scene params (times what the guests wished for). */
export function snowOf(s: DrawState, m: Mood, scale = 1): SnowOpts {
  const st = str(s, 'flakes', 'crystal');
  return {
    amount: num(s, 'snow', 1) * scale * (s.greetings?.weather().snow ?? 1),
    wind: num(s, 'wind', 0.15),
    color: m.snow,
    style: st === 'soft' || st === 'star' ? st : 'crystal',
    flow: str(s, 'snowFlow', 'calm') === 'calm',
  };
}

// ---------------------------------------------------------------------------
// Text (private branding)
// ---------------------------------------------------------------------------

export const SERIF = '"Cormorant Garamond", "Playfair Display", Georgia, "Times New Roman", serif';
export const SANS = '"Montserrat", "Helvetica Neue", "Segoe UI", Arial, sans-serif';

/** Font size that makes `text` at most `maxW` px wide. */
export function fitFont(
  g: CanvasRenderingContext2D,
  text: string,
  font: (px: number) => string,
  want: number,
  maxW: number,
): number {
  let px = want;
  for (let i = 0; i < 6; i++) {
    g.font = font(px);
    const w = g.measureText(text).width;
    if (w <= maxW) break;
    px *= maxW / w;
  }
  return px;
}

export interface BrandTexts {
  title: string;
  subtitle: string;
  footer: string;
  logo: { img: CanvasImageSource; aspect: number } | null;
}

const MOOD_NAME_EN: Record<string, string> = {
  gold: 'gold',
  silver: 'silver',
  warm: 'warm red',
  blue: 'royal blue',
};
const MOOD_NAME: Record<string, string> = {
  gold: 'Gold',
  silver: 'Silber',
  warm: 'warmes Rot',
  blue: 'Königsblau',
};

/** Who wished for more / less snow or other colours – shown for a few seconds on the main wall. */
function weatherNote(g: CanvasRenderingContext2D, s: DrawState): void {
  const n = s.greetings?.weather().note;
  if (!n || n.age > 7 || n.age < 0) return;
  const a = smooth(0, 0.6, n.age) * (1 - smooth(6, 7, n.age));
  const en = n.lang === 'en';
  const txt =
    n.kind === 'snowMore'
      ? `❄️  ${n.name} ${en ? 'wishes for more snow' : 'wünscht sich mehr Schnee'}`
      : n.kind === 'snowLess'
        ? `☀️  ${n.name} ${en ? 'wishes for less snow' : 'wünscht sich weniger Schnee'}`
        : `✨  ${n.name} ${en ? 'wishes for' : 'wünscht sich'} ${(en ? MOOD_NAME_EN : MOOD_NAME)[n.value] ?? n.value}`;
  const u = Math.min(s.w, s.h);
  const px = u * 0.038;
  g.save();
  g.font = `600 ${px}px ${SANS}`;
  const w = Math.min(s.w * 0.9, g.measureText(txt).width + px * 1.8);
  const x = s.w / 2;
  const y = s.h * 0.9;
  g.globalAlpha = a;
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.beginPath();
  g.roundRect(x - w / 2, y - px, w, px * 2, px);
  g.fill();
  g.strokeStyle = 'rgba(233,195,122,0.8)';
  g.lineWidth = Math.max(1, px * 0.06);
  g.stroke();
  g.fillStyle = '#fff1d2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(txt, x, y + px * 0.05, w - px);
  g.restore();
}
