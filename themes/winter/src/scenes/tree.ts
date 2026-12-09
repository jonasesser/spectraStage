/**
 * The light tree: hundreds of lights fly in from every wall of the room and gather on the main
 * wall into a big turning spiral tree; the star on top lights up; after a while the lights rise
 * like snow and the tree forms again. Side walls: drifting lights, floor: a warm glow pool.
 */
import type { SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, TAU } from '@spectrastage/engine';
import {
  background,
  blit,
  clamp01,
  easeInOut,
  mod,
  mood,
  num,
  rgba,
  smooth,
  snow,
  snowOf,
  speedOf,
  stars,
  view,
  type Mood,
  type View,
} from '../kit.ts';
import { ceilingPart, floorPart } from './parts.ts';
import { bokehLayer } from './landscape.ts';

const CYCLE = 48;

/** Shape of the tree on the main wall (world meters). */
export function treeFrame(v: View) {
  const m = v.main;
  const H = Math.min(m.h * 0.8, m.w * 1.25);
  return { cx: m.x + m.w / 2, top: m.y + m.h * 0.92 - H, H, half: H * 0.36, base: m.y + m.h * 0.92 };
}

/** A five-pointed star (path only). */
export function starShape(g: CanvasRenderingContext2D, x: number, y: number, r: number, rot = 0): void {
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = rot - Math.PI / 2 + (k / 10) * TAU;
    const rr = k % 2 ? r * 0.42 : r;
    if (k) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

/** The glowing star (outline + rays), r in px. */
export function drawStar(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  a: number,
  m: Mood,
  t: number,
): void {
  if (a <= 0.01) return;
  blit(g, 'glow', m.main, x, y, r * 4, 0.6 * a);
  blit(g, 'star', m.hi, x, y, r * 3.2, a * (0.7 + 0.3 * Math.sin(t * 2.3)), t * 0.15);
  starShape(g, x, y, r, 0);
  g.fillStyle = rgba(m.main, 0.35 * a);
  g.fill();
  g.strokeStyle = rgba(m.hi, a);
  g.lineWidth = Math.max(1.5, r * 0.08);
  g.lineJoin = 'round';
  g.stroke();
}

export const lightTree: SceneModule = canvasScene('lightTree', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const sp = speedOf(s);
  const t = f.time * sp;
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'glow');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  stars(g, s, v, m, t, 0.8, 0.5);
  if (v.role === 'side') bokehLayer(g, s, v, m, t * 0.6, 0.35, 0.8, 0.7);
  snow(g, s, v, t, { ...snowOf(s, m, 0.5), near: false });

  const cyc = Math.floor(t / CYCLE);
  const ct = t - cyc * CYCLE;
  const T = treeFrame(v);
  const N = Math.round(460 * num(s, 'density', 1) * (0.5 + 0.5 * s.quality));
  const spin = t * 0.22;
  const turns = 7;
  const lw = v.ppm;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < N; i++) {
    const h = (k: number) => hash01(v.seed * 7 + i * 7919 + k * 104729 + cyc * 15485863);
    const hs = (k: number) => hash01(v.seed * 7 + i * 7919 + k * 104729);
    // place on the tree (garland spiral, some fill lights inside the cone) – turning slowly
    const k = i / N;
    const garland = hs(1) > 0.28;
    const u = garland ? Math.sqrt(k) : 0.12 + 0.88 * Math.sqrt(hs(2));
    const ang = garland ? u * turns * TAU + spin : hs(3) * TAU + spin;
    const rad = T.half * u * (garland ? 1 : 0.4 + 0.6 * hs(4));
    const depth = Math.cos(ang);
    const tx = T.cx + Math.sin(ang) * rad;
    const ty = T.top + u * T.H;
    // start somewhere on the walls (all the way round the room)
    const sx = v.walls.x + h(5) * v.walls.w;
    const sy = v.walls.y + h(6) * v.walls.h;
    // flight in (staggered), hold, rise away
    const t0 = 2 + h(7) * 6;
    const tGone = 36 + h(8) * 4;
    // the way round the ring is the shortest one
    const dx = v.wrap ? mod(tx - sx + v.wrap.w / 2, v.wrap.w) - v.wrap.w / 2 : tx - sx;
    const at = (c: number) => {
      const fly = easeInOut(clamp01((c - t0) / 4.5));
      const gone = clamp01((c - tGone) / 5);
      return {
        fly,
        gone,
        x: sx + dx * fly + Math.sin(gone * 3 + i) * gone * 0.4,
        y: sy + (ty - sy) * fly - Math.sin(fly * Math.PI) * v.walls.h * 0.12 - gone * gone * v.walls.h * 0.9,
      };
    };
    const p = at(ct);
    const appear = smooth(0, 1.5, ct - h(7) * 2);
    const a = appear * (1 - p.gone) * (p.fly < 1 ? 0.75 : 0.55 + 0.45 * depth);
    if (a <= 0.01) continue;
    if (p.y < v.r.y - 0.5 || p.y > v.r.y + v.r.h + 0.5) continue;
    const col = m.lights[i % m.lights.length]!;
    const tw = p.fly >= 1 ? 0.65 + 0.35 * Math.sin(t * (1.5 + hs(9) * 2.5) + i) : 1;
    const r = lw * (p.fly >= 1 ? 0.028 + 0.02 * (depth + 1) : 0.035);
    const moving = p.fly > 0.02 && p.fly < 0.98;
    const q = moving ? at(ct - 0.15) : null;
    for (const xx of v.xs(p.x, 0.6)) {
      if (q) {
        // a short trail while flying
        g.strokeStyle = rgba(col, 0.35 * a);
        g.lineWidth = r * 1.2;
        g.beginPath();
        g.moveTo(v.X(xx + q.x - p.x), v.Y(q.y));
        g.lineTo(v.X(xx), v.Y(p.y));
        g.stroke();
      }
      blit(g, 'dot', col, v.X(xx), v.Y(p.y), r * 2.4, a * tw);
    }
  }
  g.globalCompositeOperation = 'source-over';
  // the star on top and a shimmer running up the garland
  const starA = smooth(11, 13, ct) * (1 - smooth(35, 38, ct));
  for (const xx of v.xs(T.cx, T.H * 0.2)) {
    drawStar(g, v.X(xx), v.Y(T.top - T.H * 0.03), T.H * 0.065 * lw, starA, m, t);
    if (starA > 0.5) {
      const sh = mod(t * 0.25, 1);
      const u = sh;
      const ang = u * turns * TAU + spin;
      blit(
        g,
        'glow',
        m.hi,
        v.X(xx + Math.sin(ang) * T.half * u),
        v.Y(T.top + u * T.H),
        lw * 0.35,
        0.5 * starA,
      );
    }
  }
});
