/**
 * Harbour on a winter night: cranes with strings of lights, stacks of snow-capped containers and
 * the water in front, all the way round the walls. A ship with a lit Christmas tree on its bow
 * sails slowly past – across every wall of the room.
 */
import type { SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01 } from '@spectrastage/engine';
import {
  background,
  blit,
  mod,
  mood,
  rgba,
  snow,
  snowOf,
  speedOf,
  stars,
  view,
  type Mood,
  type View,
} from '../kit.ts';
import { ceilingPart, floorPart } from './parts.ts';
import { drawStar } from './tree.ts';

const CELL = 3;
const BOX = ['#2b4a6e', '#6e2b2f', '#3d5a4a', '#5b5f66', '#6d5530', '#2f3b6e'];

function horizon(v: View): number {
  return v.walls.y + v.walls.h * 0.74;
}

function lights(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  seed: number,
  reflect: number | null,
): void {
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * u;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.1 + seed + i * 1.7);
    const col = m.lights[(i + seed) % m.lights.length]!;
    blit(g, 'dot', col, v.X(x), v.Y(y), v.ppm * 0.06, tw);
    if (reflect !== null) {
      // trembling reflection in the water
      const ry = 2 * reflect - y;
      const len = v.ppm * 0.18;
      g.strokeStyle = rgba(col, 0.18 * tw);
      g.lineWidth = Math.max(1, v.ppm * 0.02);
      g.beginPath();
      const wob = Math.sin(t * 1.3 + i) * v.ppm * 0.02;
      g.moveTo(v.X(x) + wob, v.Y(ry) - len / 2);
      g.lineTo(v.X(x) - wob, v.Y(ry) + len / 2);
      g.stroke();
    }
  }
}

function line(
  g: CanvasRenderingContext2D,
  v: View,
  pts: [number, number][],
  color: string,
  lw: number,
): void {
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(v.X(x), v.Y(y)) : g.moveTo(v.X(x), v.Y(y))));
  g.stroke();
}

function crane(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x: number,
  k: number,
  seed: number,
): void {
  const H = v.walls.h;
  const hz = horizon(v);
  const lw = Math.max(1, v.ppm * 0.01);
  const leg = H * 0.16 * k;
  const yb = hz - H * 0.42 * k;
  const ya = yb - H * 0.11 * k;
  const col = rgba(m.main, 0.85);
  // two A-frame legs, the boom over the water, the apex with its stays
  for (const dx of [0, leg]) {
    line(
      g,
      v,
      [
        [x + dx - leg * 0.12, hz],
        [x + dx, yb],
        [x + dx + leg * 0.12, hz],
      ],
      col,
      lw,
    );
  }
  line(
    g,
    v,
    [
      [x, hz - H * 0.12 * k],
      [x + leg, hz - H * 0.12 * k],
    ],
    rgba(m.main, 0.5),
    lw * 0.8,
  );
  const bx0 = x - H * 0.18 * k;
  const bx1 = x + leg + H * 0.38 * k;
  line(
    g,
    v,
    [
      [bx0, yb],
      [bx1, yb],
    ],
    col,
    lw * 1.4,
  );
  line(
    g,
    v,
    [
      [x + leg * 0.5, yb],
      [x + leg * 0.5, ya],
    ],
    col,
    lw,
  );
  line(
    g,
    v,
    [
      [bx0, yb],
      [x + leg * 0.5, ya],
      [bx1, yb],
    ],
    rgba(m.main, 0.55),
    lw * 0.8,
  );
  // the trolley with its cable
  const tx = x + leg + (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.13 + seed))) * H * 0.3 * k;
  line(
    g,
    v,
    [
      [tx, yb],
      [tx, yb + H * 0.18 * k],
    ],
    rgba(m.main, 0.5),
    lw * 0.7,
  );
  // strings of lights along the boom and the stays
  lights(g, v, m, t, bx0, yb, bx1, yb, 22, seed, hz);
  lights(g, v, m, t, bx0, yb, x + leg * 0.5, ya, 8, seed + 3, null);
  lights(g, v, m, t, x + leg * 0.5, ya, bx1, yb, 12, seed + 5, null);
  blit(g, 'dot', m.accent, v.X(x + leg * 0.5), v.Y(ya), v.ppm * 0.05, 0.5 + 0.5 * Math.sin(t * 3 + seed));
}

function stack(g: CanvasRenderingContext2D, v: View, m: Mood, x: number, cols: number, seed: number): void {
  const H = v.walls.h;
  const hz = horizon(v);
  const ch = H * 0.05;
  const cl = ch * 4.2;
  const lw = Math.max(1, v.ppm * 0.006);
  for (let c = 0; c < cols; c++) {
    const hgt = 1 + Math.floor(hash01(seed * 7 + c) * 4);
    for (let r = 0; r < hgt; r++) {
      const x0 = x + c * (cl * 0.36);
      const y0 = hz - (r + 1) * ch - c * ch * 0.05;
      const col = BOX[Math.floor(hash01(seed * 13 + c * 5 + r) * BOX.length)]!;
      g.fillStyle = rgba(col, 0.55);
      g.fillRect(v.X(x0), v.Y(y0), cl * 0.34 * v.ppm, ch * 0.92 * v.ppm);
      g.strokeStyle = rgba(m.main, 0.35);
      g.lineWidth = lw;
      g.strokeRect(v.X(x0), v.Y(y0), cl * 0.34 * v.ppm, ch * 0.92 * v.ppm);
      if (r === hgt - 1) {
        // snow on top
        g.strokeStyle = rgba(m.snow, 0.75);
        g.lineWidth = lw * 2.2;
        g.beginPath();
        g.moveTo(v.X(x0), v.Y(y0));
        g.lineTo(v.X(x0 + cl * 0.34), v.Y(y0));
        g.stroke();
      }
    }
  }
}

function ship(g: CanvasRenderingContext2D, v: View, m: Mood, t: number, x: number): void {
  const H = v.walls.h;
  const hz = horizon(v) + H * 0.015;
  const L = Math.min(H * 1.25, 9);
  const hh = H * 0.07;
  const lw = Math.max(1, v.ppm * 0.01);
  const bob = Math.sin(t * 0.8) * H * 0.003;
  const y = hz + bob;
  // hull (bow to the right, it sails to the right)
  const hull: [number, number][] = [
    [x - L / 2, y - hh],
    [x + L / 2 - L * 0.06, y - hh],
    [x + L / 2, y - hh * 1.35],
    [x + L / 2 - L * 0.04, y],
    [x - L / 2 + L * 0.03, y],
  ];
  g.fillStyle = 'rgba(0,0,0,0.92)';
  g.beginPath();
  hull.forEach(([px, py], i) => (i ? g.lineTo(v.X(px), v.Y(py)) : g.moveTo(v.X(px), v.Y(py))));
  g.closePath();
  g.fill();
  g.strokeStyle = rgba(m.main, 0.9);
  g.lineWidth = lw * 1.3;
  g.stroke();
  // containers on deck
  const ch = hh * 0.55;
  const cw = L * 0.07;
  for (let i = 0; i < 9; i++) {
    const n = 1 + Math.floor(hash01(i * 17 + 3) * 3);
    for (let r = 0; r < n; r++) {
      const cx = x - L * 0.3 + i * cw * 1.05;
      const cy = y - hh - (r + 1) * ch;
      const col = BOX[(i + r * 2) % BOX.length]!;
      g.fillStyle = rgba(col, 0.6);
      g.fillRect(v.X(cx), v.Y(cy), cw * v.ppm, ch * 0.92 * v.ppm);
      g.strokeStyle = rgba(m.main, 0.3);
      g.lineWidth = lw * 0.6;
      g.strokeRect(v.X(cx), v.Y(cy), cw * v.ppm, ch * 0.92 * v.ppm);
    }
  }
  // bridge at the stern, lit windows
  const bx = x - L * 0.44;
  const by = y - hh - hh * 2.2;
  g.fillStyle = 'rgba(0,0,0,0.9)';
  g.fillRect(v.X(bx), v.Y(by), L * 0.08 * v.ppm, hh * 2.2 * v.ppm);
  g.strokeStyle = rgba(m.main, 0.8);
  g.lineWidth = lw;
  g.strokeRect(v.X(bx), v.Y(by), L * 0.08 * v.ppm, hh * 2.2 * v.ppm);
  for (let i = 0; i < 4; i++)
    blit(g, 'dot', m.lights[1]!, v.X(bx + L * 0.012 + i * L * 0.018), v.Y(by + hh * 0.4), v.ppm * 0.03, 0.9);
  // dressed overall: strings of lights from the mast to bow and stern
  const mx = bx + L * 0.04;
  const my = by - hh * 1.6;
  line(
    g,
    v,
    [
      [mx, by],
      [mx, my],
    ],
    rgba(m.main, 0.8),
    lw,
  );
  lights(g, v, m, t, mx, my, x + L / 2, y - hh * 1.35, 16, 7, null);
  lights(g, v, m, t, mx, my, x - L / 2, y - hh, 5, 11, null);
  // the Christmas tree on the bow
  const tx = x + L * 0.38;
  const ty = y - hh;
  const th = hh * 3.2;
  g.strokeStyle = rgba(m.main, 0.95);
  g.lineWidth = lw * 1.2;
  g.beginPath();
  g.moveTo(v.X(tx - th * 0.32), v.Y(ty));
  g.lineTo(v.X(tx), v.Y(ty - th));
  g.lineTo(v.X(tx + th * 0.32), v.Y(ty));
  g.closePath();
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const u = 0.15 + hash01(i * 5) * 0.8;
    const lx = tx + (hash01(i * 9) - 0.5) * th * 0.6 * u;
    blit(
      g,
      'dot',
      m.lights[i % m.lights.length]!,
      v.X(lx),
      v.Y(ty - th * (1 - u)),
      v.ppm * 0.035,
      0.6 + 0.4 * Math.sin(t * 2 + i),
    );
  }
  drawStar(g, v.X(tx), v.Y(ty - th), th * 0.12 * v.ppm, 1, m, t);
  // its reflection: a few soft streaks under the hull
  for (let i = 0; i < 14; i++) {
    const rx = x - L / 2 + (i / 13) * L;
    g.strokeStyle = rgba(m.lights[i % m.lights.length]!, 0.12);
    g.lineWidth = Math.max(1, v.ppm * 0.02);
    g.beginPath();
    g.moveTo(v.X(rx + Math.sin(t + i) * 0.05), v.Y(y + hh * 0.5));
    g.lineTo(v.X(rx - Math.sin(t + i) * 0.05), v.Y(y + hh * 2.2));
    g.stroke();
  }
}

export const harborNight: SceneModule = canvasScene('harborNight', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'water');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  stars(g, s, v, m, t, 0.8, 0.45);
  const hz = horizon(v);
  // water: a fine horizon line and a darker band below
  const wg = g.createLinearGradient(0, v.Y(hz), 0, v.Y(v.walls.y + v.walls.h));
  wg.addColorStop(0, rgba(m.deep, 0.12));
  wg.addColorStop(1, rgba(m.deep, 0.03));
  g.fillStyle = wg;
  g.fillRect(0, v.Y(hz), s.w, s.h - v.Y(hz));
  g.strokeStyle = rgba(m.main, 0.25);
  g.lineWidth = Math.max(1, v.ppm * 0.006);
  g.beginPath();
  g.moveTo(0, v.Y(hz));
  g.lineTo(s.w, v.Y(hz));
  g.stroke();
  // quay: cranes and stacks by cells round the room
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w / CELL)) : 0;
  const cw = v.wrap ? v.wrap.w / ring : CELL;
  for (let c = Math.floor(v.r.x / cw) - 2; c <= Math.ceil((v.r.x + v.r.w) / cw) + 1; c++) {
    const key = ring ? mod(c, ring) : c;
    const h = (n: number) => hash01(v.seed * 3 + key * 7919 + n * 31);
    const x = c * cw;
    const kind = h(1);
    if (kind < 0.38) crane(g, v, m, t, x + cw * 0.15, 0.85 + h(2) * 0.3, key * 7);
    else stack(g, v, m, x + cw * 0.05, 4 + Math.floor(h(3) * 5), key * 11);
  }
  // the ship sails all the way round (or across) in about 80 s
  const span = v.wrap ? v.wrap.w : v.walls.w + 10;
  const x0 = v.main.x - 2;
  const sx = v.wrap
    ? v.wrap.x + mod(x0 - v.wrap.x + t * (span / 80), span)
    : v.walls.x - 5 + mod(t * (span / 80), span);
  for (const x of v.xs(sx, 6)) ship(g, v, m, t, x);
  snow(g, s, v, t, snowOf(s, m, 0.7));
});
