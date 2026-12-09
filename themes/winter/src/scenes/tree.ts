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
  light,
  mix,
  streak,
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
  const op = g.globalCompositeOperation;
  g.globalCompositeOperation = 'lighter';
  // wide soft halo, then fine rays (the sprite is drawn from a sprite at least as large: crisp)
  blit(g, 'glow', m.main, x, y, r * 5, 0.32 * a);
  blit(g, 'star', m.hi, x, y, r * 2.8, 0.7 * a * (0.75 + 0.25 * Math.sin(t * 2.3)), t * 0.12);
  g.globalCompositeOperation = op;
  // the star itself: a faceted golden body (light from the upper left) with a fine bright rim
  starShape(g, x, y, r, 0);
  const body = g.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r * 1.05);
  body.addColorStop(0, rgba('#ffffff', 0.95 * a));
  body.addColorStop(0.25, rgba(m.hi, 0.9 * a));
  body.addColorStop(0.6, rgba(m.main, 0.75 * a));
  body.addColorStop(1, rgba(m.deep, 0.7 * a));
  g.fillStyle = body;
  g.fill();
  // facets: a line from every tip to the centre, light on one side, shade on the other
  g.save();
  g.clip();
  for (let k = 0; k < 5; k++) {
    const a0 = -Math.PI / 2 + (k / 5) * TAU;
    for (const sd of [-1, 1]) {
      const a1 = a0 + (sd * TAU) / 10;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
      g.lineTo(x + Math.cos(a1) * r * 0.42, y + Math.sin(a1) * r * 0.42);
      g.closePath();
      const lit = Math.cos(a0 + sd * 0.6 + 2.2);
      g.fillStyle = lit > 0 ? rgba('#ffffff', 0.18 * lit * a) : rgba(m.deep, -0.35 * lit * a);
      g.fill();
    }
  }
  g.restore();
  starShape(g, x, y, r, 0);
  g.strokeStyle = rgba(mix(m.hi, '#ffffff', 0.4), a);
  g.lineWidth = Math.max(1, r * 0.035);
  g.lineJoin = 'round';
  g.stroke();
  g.globalCompositeOperation = 'lighter';
  light(g, m.hi, x, y, r * 0.12, a * (0.8 + 0.2 * Math.sin(t * 3.1)), 2);
  g.globalCompositeOperation = op;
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
  const N = Math.round(620 * num(s, 'density', 1) * (0.5 + 0.5 * s.quality));
  const spin = t * 0.22;
  const turns = 7;
  const lw = v.ppm;
  g.globalCompositeOperation = 'lighter';
  // a faint glow inside the tree once it has formed (depth, not brightness)
  const formed = smooth(8, 14, ct) * (1 - smooth(34, 40, ct));
  for (const xx of v.xs(T.cx, T.half * 2))
    if (formed > 0.01) {
      blit(g, 'glow', m.deep, v.X(xx), v.Y(T.top + T.H * 0.62), T.half * lw * 1.5, 0.22 * formed);
      blit(g, 'glow', m.main, v.X(xx), v.Y(T.top + T.H * 0.7), T.half * lw * 0.8, 0.1 * formed);
    }
  // the fine garland wire the lights sit on (only its front half catches the light)
  if (formed > 0.01)
    for (const xx of v.xs(T.cx, T.half * 2)) {
      const steps = 900;
      g.lineWidth = Math.max(1, lw * 0.0025);
      for (let j = 0; j < steps; j++) {
        const u0 = j / steps;
        const u1 = (j + 1) / steps;
        const a0 = u0 * turns * TAU + spin;
        const dz = Math.cos(a0);
        if (dz < -0.2) continue;
        const pt = (u: number) => {
          const an = u * turns * TAU + spin;
          return [v.X(xx + Math.sin(an) * T.half * u), v.Y(T.top + u * T.H)] as const;
        };
        const [x0, y0] = pt(Math.sqrt(u0));
        const [x1, y1] = pt(Math.sqrt(u1));
        g.strokeStyle = rgba(m.main, 0.1 * formed * (dz + 0.2));
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
    }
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
    // crisp small points: nearer ones (front of the cone) a little larger and brighter,
    // the back ones smaller and warmer – depth without blur
    const front = (depth + 1) / 2;
    const r = lw * (p.fly >= 1 ? 0.0055 + 0.0075 * front : 0.009);
    const c2 = p.fly >= 1 && front < 0.4 ? mix(col, m.deep, 0.35) : col;
    const moving = p.fly > 0.02 && p.fly < 0.98;
    for (const xx of v.xs(p.x, 0.6)) {
      if (moving) {
        // a tapered, fading trail along the actual flight path
        const pts: [number, number][] = [];
        for (let j = 0; j <= 8; j++) {
          const q = at(ct - j * 0.03);
          pts.push([v.X(xx + q.x - p.x), v.Y(q.y)]);
        }
        streak(g, pts, r * 1.6, col, m.hi, 0.7 * a);
      }
      light(g, c2, v.X(xx), v.Y(p.y), r, a * tw, p.fly >= 1 ? 0.35 + 0.5 * front : 0.8);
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
