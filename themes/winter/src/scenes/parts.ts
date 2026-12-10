/**
 * Parts every winter world shares: the floor (snow with glinting crystals, optionally a path of
 * light leading to the main wall) and the ceiling (night sky with stars and snow coming down).
 */
import type { DrawState } from '@spectrastage/engine';
import { hash01, memo, TAU } from '@spectrastage/engine';
import { background, blit, looksImages, mod, rgba, snow, snowCover, snowOf, stars, type Mood, type View } from '../kit.ts';

/** Smooth value noise (0..1) for the drifts of the floor snow. */
function vn(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const h = (i: number, j: number) => hash01(seed + i * 374761393 + j * 668265263);
  const u = fx * fx * (3 - 2 * fx);
  const w = fy * fy * (3 - 2 * fy);
  const p = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
  const q = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
  return p + (q - p) * w;
}

/** Fine crystalline grain, one screen pixel per texel (crisp at any resolution). */
let grainTile: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const d = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const r = hash01(i * 2654435761 + 17);
    // mostly transparent; a few bright ice specks, some shadowed pits
    const bright = r > 0.93;
    const dark = r < 0.18;
    d.data[i * 4] = bright ? 225 : 6;
    d.data[i * 4 + 1] = bright ? 236 : 14;
    d.data[i * 4 + 2] = bright ? 255 : 30;
    d.data[i * 4 + 3] = bright ? Math.round(40 + 120 * hash01(i * 7 + 3)) : dark ? 60 : 0;
  }
  g.putImageData(d, 0, 0);
  return (grainTile = c);
}

/**
 * Look "images": the floor is the same moonlit snow as the snow bank at the foot of the walls
 * (same blue, same brightness at the edge), with soft drifts and a fine crisp grain – drawn in
 * code at the projector's resolution, so it is never a stretched picture and has no seams.
 */
function snowGround(g: CanvasRenderingContext2D, s: DrawState, v: View): boolean {
  if (!looksImages()) return false;
  const W = Math.round(v.r.w * v.ppm);
  const H = Math.round(v.r.h * v.ppm);
  const shade = memo(s, `floorSnow:${v.seed}:${v.idx}:${v.r.w.toFixed(2)}:${v.r.h.toFixed(2)}`, () => {
    // soft by nature: computed small, drawn scaled up smoothly
    const cw = Math.max(8, Math.min(320, Math.round(v.r.w * 32)));
    const ch = Math.max(8, Math.min(320, Math.round(v.r.h * 32)));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const cg = c.getContext('2d')!;
    const d = cg.createImageData(cw, ch);
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const x = v.r.x + ((i + 0.5) / cw) * v.r.w;
        const y = v.r.y + ((j + 0.5) / ch) * v.r.h;
        const depth = (y - v.r.y) / Math.max(0.5, v.r.h);
        // long drifts running along the wall, lit on one flank
        const dr = (yy: number) => vn(x * 0.22, yy * 0.9, 11) * 0.7 + vn(x * 0.6, yy * 1.8, 23) * 0.3;
        const n = dr(y);
        // light from the walls: the flank of a drift facing them is lit, the far side in shade
        const slope = (dr(y - 0.08) - n) * 9;
        const lit = Math.max(0, Math.min(1, 0.6 - depth * 0.4 + (n - 0.5) * 0.16 + slope * 0.35));
        const k = (j * cw + i) * 4;
        d.data[k] = 12 + lit * 58;
        d.data[k + 1] = 30 + lit * 64;
        d.data[k + 2] = 58 + lit * 72;
        d.data[k + 3] = 255;
      }
    cg.putImageData(d, 0, 0);
    return c;
  });
  g.save();
  g.imageSmoothingQuality = 'high';
  g.drawImage(shade, 0, 0, W, H);
  g.fillStyle = g.createPattern(grain(), 'repeat')!;
  g.globalAlpha = 0.55;
  g.fillRect(0, 0, W, H);
  g.restore();
  return true;
}

export type FloorStyle = 'snow' | 'path' | 'glow' | 'water' | 'carpet';

/** Glinting snow crystals on the floor (they catch the light one by one). */
export function glints(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  m: Mood,
  t: number,
  perM2 = 3,
): void {
  const n = Math.round(perM2 * v.r.w * v.r.h * (0.5 + 0.5 * s.quality));
  for (let i = 0; i < n; i++) {
    const h = (k: number) => hash01(v.seed * 3 + i * 7919 + k * 104729 + v.idx * 97);
    const per = 3 + h(1) * 5;
    const p = mod(t / per + h(2), 1);
    const a = Math.pow(Math.max(0, Math.sin(p * Math.PI)), 6);
    if (a < 0.02) continue;
    blit(g, 'star', m.hi, v.X(v.r.x + h(3) * v.r.w), v.Y(v.r.y + h(4) * v.r.h), v.ppm * 0.06, a * 0.8);
  }
}

/** The floor: snow, a light path, a glow pool, water or a carpet of light. */
export function floorPart(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  m: Mood,
  t: number,
  style: FloorStyle,
): void {
  const W = s.w;
  const H = s.h;
  const photo = style !== 'water' && snowGround(g, s, v);
  if (style === 'water') {
    // the same dark water as at the foot of the walls (no colour step at the edge)
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#03060d');
    gr.addColorStop(1, '#05091a');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  } else if (!photo) background(g, s, v, m, 0.6);
  // the edge at the main wall is the top of the floor (laid out below it)
  if (style === 'path' || style === 'carpet') {
    const cx = v.X(v.main.x + v.main.w / 2);
    const near = Math.min(v.r.w, v.main.w) * v.ppm;
    for (const sd of [-1, 1]) {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const half = near * (0.1 + 0.22 * u);
        const wob = Math.sin(u * 3.2 + 0.6) * near * 0.06;
        pts.push([cx + sd * half + wob, u * H]);
      }
      for (const [lw, a] of (photo ? [] : [
        [v.ppm * 0.09, 0.08],
        [v.ppm * 0.035, 0.22],
        [Math.max(1.5, v.ppm * 0.01), 0.95],
      ]) as [number, number][]) {
        g.strokeStyle = rgba(m.main, a);
        g.lineWidth = lw;
        g.lineCap = 'round';
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
      }
      // little lights along the edge of the path, running towards the wall
      for (let i = 0; i < 9; i++) {
        const u = mod(i / 9 - t * 0.04, 1);
        const k = Math.floor(u * 40);
        const p = pts[k]!;
        const on = 0.55 + 0.45 * Math.sin(t * 2 + i);
        // on the photo snow: little lanterns with a warm pool of light instead of a gold line
        if (photo) blit(g, 'glow', m.main, p[0], p[1], v.ppm * (0.3 + u * 0.3), 0.35 * on);
        blit(g, 'dot', m.hi, p[0], p[1], v.ppm * (0.05 + u * 0.05), on);
      }
    }
    if (style === 'carpet') {
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 60; i++) {
        const h = (k: number) => hash01(v.seed + i * 131 + k * 7919);
        const u = mod(h(1) - t * 0.05, 1);
        const x = cx + (h(2) - 0.5) * near * (0.2 + 0.4 * u);
        blit(g, 'dot', m.lights[i % m.lights.length]!, x, u * H, v.ppm * 0.04, 0.6 * Math.sin(u * Math.PI));
      }
      g.globalCompositeOperation = 'source-over';
    }
  } else if (style === 'glow') {
    // a warm pool of light in front of the centrepiece
    const cx = v.X(v.main.x + v.main.w / 2);
    const rr = Math.min(v.main.w, 6) * v.ppm * 0.5;
    g.save();
    g.translate(cx, 0);
    g.scale(1, 0.55);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rr);
    gr.addColorStop(0, rgba(m.main, 0.35 + 0.05 * Math.sin(t)));
    gr.addColorStop(0.5, rgba(m.deep, 0.12));
    gr.addColorStop(1, rgba(m.deep, 0));
    g.fillStyle = gr;
    g.fillRect(-rr, -rr, rr * 2, rr * 2);
    g.restore();
  } else if (style === 'water') {
    // dark water: lamp light reflected as soft, slowly trembling glows (no hard lines)
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 36; i++) {
      const h = (k: number) => hash01(v.seed * 5 + i * 7919 + k * 104729);
      const x = h(1) * W + Math.sin(t * 0.7 + i) * v.ppm * 0.05;
      const y = h(2) * H;
      const len = v.ppm * (0.3 + h(3) * 0.6);
      const a = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(t * (1 + h(4)) + h(5) * TAU));
      g.save();
      g.translate(x, y);
      g.scale(1, 0.18);
      blit(g, 'glow', i % 4 ? '#ffd9a0' : m.snow, 0, 0, len, a);
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
  }
  const o = snowOf(s, m, 0.8);
  snow(g, s, v, t, photo ? { ...o, blanket: false } : o);
  // crystals glint only where snow lies
  if (style !== 'water') glints(g, s, v, m, t, 4 * snowCover(t, o));
}

/** The ceiling: the night sky seen from below – stars, a few bright ones, snow falling towards you. */
export function ceilingPart(g: CanvasRenderingContext2D, s: DrawState, v: View, m: Mood, t: number): void {
  background(g, s, v, m, 0.5);
  stars(g, s, v, m, t, 2.5);
  // a slow shooting star now and then
  const per = 11;
  const k = Math.floor(t / per);
  const p = (t - k * per) / 1.4;
  if (p > 0 && p < 1 && hash01(v.seed + k * 31 + v.idx) < 0.6) {
    const h = (n: number) => hash01(v.seed * 7 + k * 131 + n * 7919);
    const x0 = h(1) * s.w;
    const y0 = h(2) * s.h;
    const a = h(3) * TAU;
    const len = Math.min(s.w, s.h) * 0.35;
    const x = x0 + Math.cos(a) * len * p;
    const y = y0 + Math.sin(a) * len * p;
    const gr = g.createLinearGradient(x - Math.cos(a) * len * 0.4, y - Math.sin(a) * len * 0.4, x, y);
    gr.addColorStop(0, rgba(m.hi, 0));
    gr.addColorStop(1, rgba(m.hi, Math.sin(p * Math.PI)));
    g.strokeStyle = gr;
    g.lineWidth = Math.max(1.5, v.ppm * 0.015);
    g.beginPath();
    g.moveTo(x - Math.cos(a) * len * 0.4, y - Math.sin(a) * len * 0.4);
    g.lineTo(x, y);
    g.stroke();
  }
  snow(g, s, v, t, snowOf(s, m, 0.8));
}
