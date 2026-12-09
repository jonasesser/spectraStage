/**
 * Global network: a slowly turning globe of light points on the main wall; arcs of light connect
 * places on it, one after another. Streams of light run from the globe along the side walls all
 * the way round the room, rings spread over the floor.
 */
import type { SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, memo, TAU } from '@spectrastage/engine';
import {
  background,
  blit,
  clamp01,
  mod,
  mood,
  rgba,
  smooth,
  snow,
  snowOf,
  speedOf,
  stars,
  view,
} from '../kit.ts';
import { ceilingPart, glints } from './parts.ts';

type V3 = [number, number, number];

function fib(n: number): V3[] {
  const out: V3[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push([Math.cos(i * ga) * r, y, Math.sin(i * ga) * r]);
  }
  return out;
}

function rot(p: V3, yaw: number, tilt: number): V3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const x = p[0] * c + p[2] * s;
  const z = -p[0] * s + p[2] * c;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  return [x, p[1] * ct - z * st, p[1] * st + z * ct];
}

function slerp(a: V3, b: V3, u: number): V3 {
  const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const th = Math.acos(d);
  if (th < 1e-4) return a;
  const sa = Math.sin((1 - u) * th) / Math.sin(th);
  const sb = Math.sin(u * th) / Math.sin(th);
  return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
}

export const globalNetwork: SceneModule = canvasScene('globalNetwork', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m, v.role === 'ground' ? 0.6 : 1);
  const cx = v.main.x + v.main.w / 2;
  const cy = v.main.y + v.main.h * 0.47;
  const R = Math.min(v.main.h * 0.36, v.main.w * 0.32);
  const lw = Math.max(1, v.ppm * 0.008);

  if (v.role === 'ground') {
    // rings spread from the foot of the main wall over the floor
    const ox = v.X(cx);
    const oy = 0;
    for (let k = 0; k < 5; k++) {
      const p = mod(t / 7 + k / 5, 1);
      const rr = p * Math.max(v.r.w, v.r.h) * v.ppm;
      g.strokeStyle = rgba(m.main, 0.5 * (1 - p) * smooth(0, 0.1, p));
      g.lineWidth = lw * (1 + 2 * (1 - p));
      g.beginPath();
      g.ellipse(ox, oy, rr, rr * 0.8, 0, 0, Math.PI);
      g.stroke();
    }
    glints(g, s, v, m, t, 2);
    snow(g, s, v, t, snowOf(s, m, 0.5));
    return;
  }
  stars(g, s, v, m, t, 0.7, 0.5);

  // streams of light: lanes that run from the main wall round the whole room
  const lanes = 6;
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < lanes; k++) {
    const h = (n: number) => hash01(v.seed + k * 977 + n * 31);
    const yBase = v.walls.y + v.walls.h * (0.28 + 0.5 * (k / (lanes - 1)));
    const P = v.wrap ? v.wrap.w : 40;
    const yAt = (x: number) => yBase + v.walls.h * 0.04 * Math.sin((TAU * (2 + k) * x) / P + h(1) * TAU);
    // lane line (faint), skipping the globe itself
    g.strokeStyle = rgba(m.main, 0.12);
    g.lineWidth = lw;
    g.beginPath();
    const step = Math.max(3, s.w / 160);
    let pen = false;
    for (let px = 0; px <= s.w + step; px += step) {
      const x = v.r.x + px / v.ppm;
      const inGlobe = v.xs(cx, 0).some((c) => Math.abs(x - c) < R * 1.15);
      if (inGlobe && v.role === 'main') {
        pen = false;
        continue;
      }
      const y = v.Y(yAt(x));
      if (pen) g.lineTo(px, y);
      else g.moveTo(px, y);
      pen = true;
    }
    g.stroke();
    // pulses travel away from the globe in both directions
    const half = v.wrap ? v.wrap.w / 2 : v.walls.w / 2;
    for (let j = 0; j < 7; j++) {
      const sp = 0.7 + h(2 + j) * 0.8;
      const d = R * 1.15 + mod(t * sp + h(10 + j) * half, half);
      const fade = 1 - smooth(half * 0.75, half, d);
      for (const sd of [-1, 1]) {
        for (const x of v.xs(cx + sd * d, 0.4)) {
          const y = yAt(x);
          blit(g, 'dot', m.lights[(k + j) % m.lights.length]!, v.X(x), v.Y(y), v.ppm * 0.05, 0.9 * fade);
          // short streak behind
          g.strokeStyle = rgba(m.main, 0.4 * fade);
          g.lineWidth = lw * 1.4;
          g.beginPath();
          g.moveTo(v.X(x - sd * 0.35), v.Y(yAt(x - sd * 0.35)));
          g.lineTo(v.X(x), v.Y(y));
          g.stroke();
        }
      }
    }
  }
  g.globalCompositeOperation = 'source-over';
  if (v.role !== 'main') {
    snow(g, s, v, t, { ...snowOf(s, m, 0.5), near: false });
    return;
  }

  // the globe
  const pts = memo(s, `fib${Math.round(700 * (0.5 + 0.5 * s.quality))}`, () =>
    fib(Math.round(700 * (0.5 + 0.5 * s.quality))),
  );
  const yaw = t * 0.12;
  const tilt = 0.38;
  const X = (p: V3) => v.X(cx + p[0] * R);
  const Y = (p: V3) => v.Y(cy - p[1] * R);
  blit(g, 'glow', m.deep, v.X(cx), v.Y(cy), R * v.ppm * 1.6, 0.35);
  // rim
  g.strokeStyle = rgba(m.main, 0.35);
  g.lineWidth = lw * 1.2;
  g.beginPath();
  g.arc(v.X(cx), v.Y(cy), R * v.ppm, 0, TAU);
  g.stroke();
  const dotR = Math.max(1, v.ppm * R * 0.012);
  for (const p0 of pts) {
    const p = rot(p0, yaw, tilt);
    if (p[2] < -0.05) {
      blit(g, 'dot', m.deep, X(p), Y(p), dotR * 1.3, 0.18);
      continue;
    }
    blit(g, 'dot', m.main, X(p), Y(p), dotR * (1.4 + p[2]), 0.35 + 0.55 * p[2]);
  }
  // hubs and arcs between them
  const hubs = memo(s, 'hubs', () =>
    Array.from({ length: 16 }, (_, i) => {
      const u = hash01(v.seed + i * 13) * 2 - 1;
      const a = hash01(v.seed + i * 29) * TAU;
      const r = Math.sqrt(1 - u * u * 0.8);
      const y = u * 0.75;
      return [Math.cos(a) * r, y, Math.sin(a) * r] as V3;
    }),
  );
  for (const [i, hb] of hubs.entries()) {
    const p = rot(hb, yaw, tilt);
    if (p[2] < 0) continue;
    const pulse = 0.6 + 0.4 * Math.sin(t * 2 + i);
    blit(g, 'star', m.hi, X(p), Y(p), dotR * 9, p[2] * pulse);
  }
  const every = 1.4;
  const life = 4.5;
  const n0 = Math.floor((t - life) / every);
  for (let k = Math.max(0, n0); k <= Math.floor(t / every); k++) {
    const lt = t - k * every;
    if (lt < 0 || lt > life) continue;
    const a = hubs[Math.floor(hash01(v.seed + k * 7) * hubs.length)]!;
    const b = hubs[Math.floor(hash01(v.seed + k * 7 + 3) * hubs.length)]!;
    if (a === b) continue;
    const grow = clamp01(lt / 1.6);
    const fade = 1 - smooth(life - 1.2, life, lt);
    const seg = 40;
    let prev: [number, number, number] | null = null;
    for (let i = 0; i <= seg; i++) {
      const u = (i / seg) * grow;
      const q = slerp(a, b, u);
      const lift = 1 + 0.22 * Math.sin((u / Math.max(1e-3, grow)) * Math.PI) * grow;
      const p = rot([q[0] * lift, q[1] * lift, q[2] * lift], yaw, tilt);
      const cur: [number, number, number] = [X(p), Y(p), p[2]];
      if (prev && (prev[2] > -0.1 || cur[2] > -0.1)) {
        g.strokeStyle = rgba(m.hi, 0.75 * fade * clamp01(0.4 + cur[2]));
        g.lineWidth = lw * 1.3;
        g.beginPath();
        g.moveTo(prev[0], prev[1]);
        g.lineTo(cur[0], cur[1]);
        g.stroke();
      }
      prev = cur;
    }
    if (prev && grow < 1) blit(g, 'dot', m.hi, prev[0], prev[1], dotR * 6, fade);
  }
  // an orbit with a light running round it
  g.strokeStyle = rgba(m.main, 0.3);
  g.lineWidth = lw;
  g.beginPath();
  g.ellipse(v.X(cx), v.Y(cy), R * 1.35 * v.ppm, R * 0.32 * v.ppm, -0.18, 0, TAU);
  g.stroke();
  const oa = t * 0.5;
  const ox = Math.cos(oa) * R * 1.35;
  const oy = Math.sin(oa) * R * 0.32;
  const ca = Math.cos(-0.18);
  const sa = Math.sin(-0.18);
  blit(g, 'dot', m.hi, v.X(cx + ox * ca - oy * sa), v.Y(cy + ox * sa + oy * ca), v.ppm * 0.08, 1);
  snow(g, s, v, t, { ...snowOf(s, m, 0.4), near: false });
});
