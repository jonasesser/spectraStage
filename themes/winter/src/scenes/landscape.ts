/**
 * Calm winter worlds: pure snowfall, a golden line-art landscape that draws itself across all
 * walls, soft out-of-focus lights and hanging Christmas baubles. Every one covers all sides of the
 * room: the walls are one continuous panorama, the floor and ceiling get their own parts.
 */
import type { DrawState, SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, memo, TAU } from '@spectrastage/engine';
import {
  background,
  blit,
  bool,
  clamp01,
  mod,
  mood,
  num,
  rgba,
  smooth,
  snow,
  snowFallen,
  snowOf,
  speedOf,
  stars,
  str,
  view,
  type Mood,
  type View,
} from '../kit.ts';
import { ceilingPart, floorPart, glints } from './parts.ts';

// ---------------------------------------------------------------------------
// Snowfall – nothing but snow
// ---------------------------------------------------------------------------

/** Soft snow drifts along the bottom of the walls (continuous across them). */
function drifts(g: CanvasRenderingContext2D, s: DrawState, v: View, m: Mood, grow: number): void {
  if (grow <= 0.01) return;
  const base = v.walls.y + v.walls.h;
  const P = v.wrap ? v.wrap.w : 37;
  const hAt = (x: number) =>
    grow *
    v.walls.h *
    (0.045 +
      0.025 * Math.sin((TAU * 2 * x) / P + 1.3) +
      0.018 * Math.sin((TAU * 5 * x) / P + 0.4) +
      0.01 * Math.sin((TAU * 11 * x) / P + 2.2));
  const gr = g.createLinearGradient(0, v.Y(base - v.walls.h * 0.1), 0, v.Y(base));
  gr.addColorStop(0, rgba(m.snow, 0.5));
  gr.addColorStop(1, rgba(m.snow, 0.62));
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, v.Y(base));
  const step = Math.max(2, s.w / 160);
  for (let px = 0; px <= s.w + step; px += step) g.lineTo(px, v.Y(base - hAt(v.r.x + px / v.ppm)));
  g.lineTo(s.w, v.Y(base));
  g.closePath();
  g.fill();
  g.strokeStyle = rgba('#ffffff', 0.55);
  g.lineWidth = Math.max(1, v.ppm * 0.01);
  g.beginPath();
  for (let px = 0; px <= s.w + step; px += step) {
    const y = v.Y(base - hAt(v.r.x + px / v.ppm));
    if (px === 0) g.moveTo(px, y);
    else g.lineTo(px, y);
  }
  g.stroke();
}

/**
 * Optional: a snowman is built at the foot of the main wall while it snows (standing in the
 * drift, so he looks upright from everywhere in the room). The balls are rolled one after the
 * other, then he gets his face, buttons, scarf, hat and arms – and then he stays. Drawn with soft
 * light from the upper left, a blue shadow side and a little sparkle in the snow.
 */
function snowman(g: CanvasRenderingContext2D, s: DrawState, v: View, m: Mood, t: number): void {
  const fallen = snowFallen(t, snowOf(s, m).flow ?? false);
  const t0 = 25;
  if (fallen < t0) return;
  const lt = fallen - t0;
  const grow = (a: number, b: number) => Math.min(1, Math.max(0, (lt - a) / (b - a)));
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  // about a quarter of the wall high, a little left of the middle of the main wall
  const S = v.main.h * 0.32;
  const X = v.main.x + v.main.w * 0.24;
  if (X < v.r.x - S || X > v.r.x + v.r.w + S) return;
  const P = v.ppm;
  const cx = v.X(X);
  const ground = v.Y(v.walls.y + v.walls.h - v.walls.h * 0.03);
  const R1 = 0.2 * S * P * ease(grow(0, 30));
  const R2 = 0.15 * S * P * ease(grow(28, 46));
  const R3 = 0.11 * S * P * ease(grow(44, 58));
  if (R1 < 1) return;
  const c1 = ground - R1 * 0.88;
  const c2 = c1 - R1 * 0.78 - R2 * 0.72;
  const c3 = c2 - R2 * 0.75 - R3 * 0.75;
  g.save();

  // soft shadow on the snow
  const sh = g.createRadialGradient(cx + R1 * 0.4, ground, 0, cx + R1 * 0.4, ground, R1 * 1.6);
  sh.addColorStop(0, 'rgba(40,60,110,0.35)');
  sh.addColorStop(1, 'rgba(40,60,110,0)');
  g.fillStyle = sh;
  g.beginPath();
  g.ellipse(cx + R1 * 0.4, ground, R1 * 1.6, R1 * 0.28, 0, 0, TAU);
  g.fill();

  const ball = (cy: number, r: number, squash: number) => {
    if (r < 0.5) return;
    g.save();
    g.translate(cx, cy);
    g.scale(1, squash);
    const gr = g.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, 0, 0, r * 1.02);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.45, '#f1f5fd');
    gr.addColorStop(0.8, '#c9d6ee');
    gr.addColorStop(1, '#8ea3cc');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    // rim light from the warm lights of the scene
    const rim = g.createRadialGradient(r * 0.55, r * 0.1, r * 0.6, 0, 0, r);
    rim.addColorStop(0, 'rgba(150,180,235,0)');
    rim.addColorStop(1, 'rgba(150,180,235,0.35)');
    g.fillStyle = rim;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    // a little texture: tiny sparkles in the snow (fixed)
    for (let i = 0; i < 26; i++) {
      const h = (k: number) => hash01(i * 131 + k * 977 + Math.round(r));
      const an = h(1) * TAU;
      const rr = Math.sqrt(h(2)) * r * 0.92;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + h(4) * 2) + h(5) * 6);
      g.fillStyle = `rgba(255,255,255,${(0.25 + 0.5 * tw * h(3)).toFixed(3)})`;
      g.fillRect(Math.cos(an) * rr, Math.sin(an) * rr, Math.max(1, r * 0.018), Math.max(1, r * 0.018));
    }
    g.restore();
  };
  ball(c1, R1, 0.94);
  // the lower ball sits in the snow: a bumpy little mound of snow around its foot
  {
    const mg = g.createLinearGradient(0, ground - R1 * 0.35, 0, ground + R1 * 0.05);
    mg.addColorStop(0, '#f4f8ff');
    mg.addColorStop(1, '#b9c8e6');
    g.fillStyle = mg;
    g.beginPath();
    g.moveTo(cx - R1 * 1.5, ground + R1 * 0.05);
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = cx + (u * 2 - 1) * R1 * 1.5;
      const bump = Math.sin(u * Math.PI);
      const y = ground - R1 * (0.28 * Math.pow(bump, 1.6) + 0.04 * Math.sin(u * 19 + 1) * bump);
      g.lineTo(x, y);
    }
    g.lineTo(cx + R1 * 1.5, ground + R1 * 0.05);
    g.closePath();
    g.fill();
  }
  ball(c2, R2, 0.95);
  ball(c3, R3, 1);

  if (R3 > 0.08 * S * P) {
    const k = R3; // face scale
    const coal = (x: number, y: number, r: number, a: number) => {
      if (a <= 0) return;
      g.globalAlpha = a;
      const cg = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      cg.addColorStop(0, '#5a5a66');
      cg.addColorStop(1, '#101014');
      g.fillStyle = cg;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    };
    // eyes and a smile of little coals
    const fa = grow(58, 62);
    coal(cx - k * 0.34, c3 - k * 0.22, k * 0.085, fa);
    coal(cx + k * 0.3, c3 - k * 0.22, k * 0.085, fa);
    const sa = grow(62, 66);
    for (let i = 0; i < 5; i++) {
      const u = (i - 2) / 2;
      coal(cx + u * k * 0.42, c3 + k * 0.38 + (1 - u * u) * k * 0.12, k * 0.045, sa);
    }
    // carrot nose (cone with a little shading and grooves)
    const na = grow(60, 63);
    if (na > 0) {
      g.globalAlpha = na;
      const nx = cx + k * 0.02;
      const ny = c3 + k * 0.05;
      const len = k * 0.62;
      const cg = g.createLinearGradient(nx, ny - k * 0.1, nx, ny + k * 0.1);
      cg.addColorStop(0, '#ffb15c');
      cg.addColorStop(0.5, '#f07a1e');
      cg.addColorStop(1, '#b4500e');
      g.fillStyle = cg;
      g.beginPath();
      g.moveTo(nx, ny - k * 0.09);
      g.quadraticCurveTo(nx + len * 0.6, ny - k * 0.03, nx + len, ny + k * 0.04);
      g.quadraticCurveTo(nx + len * 0.6, ny + k * 0.06, nx, ny + k * 0.09);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(120,50,10,0.5)';
      g.lineWidth = Math.max(0.8, k * 0.012);
      for (const f of [0.3, 0.55]) {
        g.beginPath();
        g.moveTo(nx + len * f, ny - k * 0.06 * (1 - f));
        g.lineTo(nx + len * f + k * 0.02, ny + k * 0.06 * (1 - f));
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // buttons
    for (let i = 0; i < 3; i++) coal(cx, c2 - R2 * 0.35 + i * R2 * 0.36, R2 * 0.07, grow(66 + i, 67 + i));

    // knitted scarf in the accent colour: a band around the neck and a tail that sways a little
    const scA = grow(70, 74);
    if (scA > 0) {
      const col = '#a8243a';
      g.globalAlpha = scA;
      const ny = c2 - R2 * 0.78;
      const band = (y0: number, w: number, hgt: number) => {
        const bg = g.createLinearGradient(0, y0 - hgt / 2, 0, y0 + hgt / 2);
        bg.addColorStop(0, col);
        bg.addColorStop(1, shadeColor(col, -0.35));
        g.fillStyle = bg;
        g.beginPath();
        g.ellipse(cx, y0, w, hgt / 2, 0, 0, TAU);
        g.fill();
      };
      band(ny, R2 * 0.78, R2 * 0.3);
      // stripes
      g.strokeStyle = rgba('#ffffff', 0.55);
      g.lineWidth = Math.max(1, R2 * 0.035);
      for (const dx of [-0.45, 0, 0.45]) {
        g.beginPath();
        g.moveTo(cx + dx * R2 - R2 * 0.04, ny - R2 * 0.13);
        g.lineTo(cx + dx * R2 + R2 * 0.04, ny + R2 * 0.13);
        g.stroke();
      }
      // the tail hanging down in front
      const sway = Math.sin(t * 1.3) * R2 * 0.06;
      const tx = cx + R2 * 0.3;
      const tg = g.createLinearGradient(tx, ny, tx + R2 * 0.25, ny);
      tg.addColorStop(0, col);
      tg.addColorStop(1, shadeColor(col, -0.3));
      g.fillStyle = tg;
      g.beginPath();
      g.moveTo(tx - R2 * 0.1, ny);
      g.quadraticCurveTo(tx + sway * 0.5, ny + R2 * 0.4, tx + sway, ny + R2 * 0.75);
      g.lineTo(tx + R2 * 0.24 + sway, ny + R2 * 0.72);
      g.quadraticCurveTo(tx + R2 * 0.22 + sway * 0.5, ny + R2 * 0.35, tx + R2 * 0.16, ny);
      g.closePath();
      g.fill();
      // fringe
      g.strokeStyle = col;
      g.lineWidth = Math.max(1, R2 * 0.03);
      for (let i = 0; i < 5; i++) {
        const fx = tx + sway + (i / 4) * R2 * 0.24;
        g.beginPath();
        g.moveTo(fx, ny + R2 * 0.73);
        g.lineTo(fx + sway * 0.3, ny + R2 * 0.86);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    // top hat with a band in the main colour and a soft sheen
    const ha = grow(74, 78);
    if (ha > 0) {
      g.globalAlpha = ha;
      const top = c3 - R3 * 0.78;
      const tilt = -0.12;
      g.save();
      g.translate(cx, top);
      g.rotate(tilt);
      const bw = R3 * 1.15;
      const cw = R3 * 0.72;
      const chh = R3 * 0.95;
      // brim
      g.fillStyle = '#121218';
      g.beginPath();
      g.ellipse(0, 0, bw, R3 * 0.13, 0, 0, TAU);
      g.fill();
      // crown
      const hg = g.createLinearGradient(-cw, 0, cw, 0);
      hg.addColorStop(0, '#2c2c36');
      hg.addColorStop(0.35, '#1a1a22');
      hg.addColorStop(1, '#0c0c10');
      g.fillStyle = hg;
      g.beginPath();
      g.moveTo(-cw, 0);
      g.lineTo(-cw * 0.94, -chh);
      g.ellipse(0, -chh, cw * 0.94, R3 * 0.1, 0, Math.PI, 0);
      g.lineTo(cw, 0);
      g.ellipse(0, 0, cw, R3 * 0.09, 0, 0, Math.PI);
      g.closePath();
      g.fill();
      // band
      g.fillStyle = m.main;
      g.fillRect(-cw * 0.99, -R3 * 0.26, cw * 1.98, R3 * 0.14);
      // a little snow on the brim
      g.fillStyle = 'rgba(240,246,255,0.9)';
      g.beginPath();
      g.ellipse(-bw * 0.55, -R3 * 0.05, bw * 0.3, R3 * 0.06, 0, Math.PI, 0);
      g.fill();
      g.restore();
      g.globalAlpha = 1;
    }

    // twig arms with little forks
    const aa = grow(78, 82);
    if (aa > 0) {
      g.globalAlpha = aa;
      g.strokeStyle = '#5b3d22';
      g.lineCap = 'round';
      for (const sd of [-1, 1]) {
        const wave = sd > 0 ? Math.sin(t * 0.9) * 0.06 : 0;
        const x0 = cx + sd * R2 * 0.82;
        const y0 = c2 - R2 * 0.1;
        const x1 = cx + sd * R2 * 2.0;
        const y1 = c2 - R2 * (0.75 + wave);
        g.lineWidth = Math.max(1.5, R2 * 0.07);
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo((x0 + x1) / 2, y0 - R2 * 0.15, x1, y1);
        g.stroke();
        g.lineWidth = Math.max(1, R2 * 0.04);
        const mx = x0 + (x1 - x0) * 0.62;
        const my = y0 + (y1 - y0) * 0.62 - R2 * 0.06;
        g.beginPath();
        g.moveTo(mx, my);
        g.lineTo(mx + sd * R2 * 0.22, my - R2 * 0.3);
        g.moveTo(x1, y1);
        g.lineTo(x1 + sd * R2 * 0.18, y1 - R2 * 0.12);
        g.moveTo(x1, y1);
        g.lineTo(x1 + sd * R2 * 0.05, y1 - R2 * 0.24);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }
  g.restore();
}

/** A colour a bit darker (k < 0) or lighter (k > 0). */
function shadeColor(hex: string, k: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = (c: number) => Math.round(Math.max(0, Math.min(255, k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export const snowfall: SceneModule = canvasScene('snowfall', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') {
    floorPart(g, s, v, m, t, 'snow');
    return;
  }
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  if (bool(s, 'stars', true)) stars(g, s, v, m, t, 0.8, 0.45);
  snow(g, s, v, t, snowOf(s, m));
  // the drifts grow with the snow that has fallen
  if (bool(s, 'drifts', true))
    drifts(g, s, v, m, Math.min(1, snowFallen(t, snowOf(s, m).flow ?? false) / 240));
  if (v.role === 'main' && str(s, 'build', 'none') === 'snowman') snowman(g, s, v, m, f.time);
});

// ---------------------------------------------------------------------------
// Golden landscape – line art that draws itself
// ---------------------------------------------------------------------------

/** Periodic ridge height (fraction of the wall height) – wraps around in room mode. */
function ridgeY(v: View, i: number, x: number): number {
  const P = v.wrap ? v.wrap.w : 41;
  const k = (n: number) => (TAU * n * x) / P;
  const ph = hash01(v.seed + i * 977) * TAU;
  return (
    v.walls.y +
    v.walls.h *
      (0.6 +
        i * 0.11 +
        (0.07 - i * 0.015) * Math.sin(k(1 + i) + ph) +
        0.03 * Math.sin(k(3 + i * 2) + ph * 1.7) +
        0.012 * Math.sin(k(9 + i) + ph * 0.3))
  );
}

/** Distance along the walls from the middle of the main wall (wraps in room mode). */
function fromCentre(v: View, x: number): number {
  const c = v.main.x + v.main.w / 2;
  let d = Math.abs(x - c);
  if (v.wrap) d = Math.min(d, v.wrap.w - d);
  return d;
}

interface Tree {
  x: number;
  ridge: number;
  h: number;
  tiers: number;
  lean: number;
}

function trees(s: DrawState, v: View): Map<number, Tree[]> {
  return memo(s, `trees:${v.seed}`, () => new Map<number, Tree[]>());
}

function treesInCell(v: View, cell: number, key: number): Tree[] {
  const out: Tree[] = [];
  for (let ridge = 0; ridge < 2; ridge++) {
    const n = 1 + Math.floor(hash01(v.seed + key * 7 + ridge * 131) * 1.6);
    for (let i = 0; i < n; i++) {
      const h = (k: number) => hash01(v.seed * 3 + key * 7919 + ridge * 104729 + i * 15485863 + k * 31);
      if (h(0) < 0.35) continue;
      out.push({
        x: cell + h(1),
        ridge,
        h: v.walls.h * (ridge ? 0.17 : 0.12) * (0.65 + h(2) * 0.6),
        tiers: 3 + Math.floor(h(3) * 2),
        lean: (h(4) - 0.5) * 0.04,
      });
    }
  }
  return out;
}

/** A line-art fir tree, `p` = how much of it is drawn (0..1). */
function drawTree(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  tiers: number,
  lean: number,
  p: number,
  m: Mood,
  lw: number,
  t: number,
  seed: number,
): void {
  if (p <= 0) return;
  const pts: [number, number][] = [[x, y]];
  // trunk up, then zig-zag tiers from the bottom to the tip
  const w = h * 0.42;
  pts.push([x, y - h * 0.1]);
  for (let i = 0; i < tiers; i++) {
    const u0 = 0.1 + (i / tiers) * 0.88;
    const u1 = 0.1 + ((i + 1) / tiers) * 0.88;
    const half = w * (1 - u0) * 0.95;
    const cx = x + lean * h * u0;
    pts.push([cx - half, y - h * u0]);
    pts.push([x + lean * h * u1 - half * 0.35, y - h * u1]);
  }
  pts.push([x + lean * h, y - h]);
  for (let i = tiers - 1; i >= 0; i--) {
    const u0 = 0.1 + (i / tiers) * 0.88;
    const u1 = 0.1 + ((i + 1) / tiers) * 0.88;
    const half = w * (1 - u0) * 0.95;
    pts.push([x + lean * h * u1 + half * 0.35, y - h * u1]);
    pts.push([x + lean * h * u0 + half, y - h * u0]);
  }
  pts.push([x, y - h * 0.1]);
  const total = Math.floor((pts.length - 1) * clamp01(p));
  const frac = (pts.length - 1) * clamp01(p) - total;
  const path = () => {
    g.beginPath();
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i <= total; i++) g.lineTo(pts[i]![0], pts[i]![1]);
    if (total < pts.length - 1) {
      const a = pts[total]!;
      const b = pts[total + 1]!;
      g.lineTo(a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac);
    }
  };
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = rgba(m.main, 0.16);
  g.lineWidth = lw * 4;
  path();
  g.stroke();
  g.strokeStyle = rgba(m.main, 0.95);
  g.lineWidth = lw;
  path();
  g.stroke();
  if (p >= 1) {
    // a star on top and a few lights on the branches
    blit(g, 'star', m.hi, x + lean * h, y - h - lw, lw * 7, 0.6 + 0.4 * Math.sin(t * 1.7 + seed));
    for (let i = 0; i < tiers * 2; i++) {
      const hh = hash01(seed * 31 + i * 7);
      const u = 0.18 + hh * 0.72;
      const half = w * (1 - u) * 0.8;
      const lx = x + lean * h * u + (hash01(seed + i * 13) - 0.5) * 2 * half;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + hh * 2) + i);
      blit(g, 'dot', m.lights[i % m.lights.length]!, lx, y - h * u, lw * 2.8, 0.5 + 0.5 * tw);
    }
  } else if (total < pts.length - 1) {
    // the "pen": a bright spark where the line is being drawn
    const a = pts[total]!;
    const b = pts[total + 1]!;
    blit(g, 'dot', m.hi, a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac, lw * 6, 0.9);
  }
}

export const goldenLandscape: SceneModule = canvasScene('goldenLandscape', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'path');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  stars(g, s, v, m, t, 1, 0.5);
  // the drawing spreads from the middle of the main wall to all sides (≈ 1.6 m/s)
  const reach = Math.max(0, f.time - 0.8) * 1.6 * Math.max(0.3, speedOf(s));
  const lw = Math.max(1.2, v.ppm * 0.012);
  // moon: a fine silver crescent on the main wall
  if (v.role === 'main') {
    const mx = v.X(v.main.x + v.main.w * 0.78);
    const my = v.Y(v.main.y + v.main.h * 0.2);
    const mr = v.main.h * 0.07 * v.ppm;
    const a = smooth(0.5, 3.5, f.time);
    blit(g, 'glow', m.accent, mx, my, mr * 4, 0.5 * a);
    g.strokeStyle = rgba(m.hi, 0.9 * a);
    g.lineWidth = lw * 1.2;
    g.beginPath();
    g.arc(mx, my, mr, -Math.PI * 0.55, Math.PI * 0.55, false);
    g.arc(mx - mr * 0.45, my, mr * 0.85, Math.PI * 0.45, -Math.PI * 0.45, true);
    g.closePath();
    g.stroke();
  }
  // three ridges, far to near, each a gold line with a faint shade below
  const step = Math.max(2, s.w / 220);
  for (let i = 2; i >= 0; i--) {
    const pts: [number, number, boolean][] = [];
    for (let px = -step; px <= s.w + step; px += step) {
      const x = v.r.x + px / v.ppm;
      pts.push([px, v.Y(ridgeY(v, i, x)), fromCentre(v, x) < reach - i * 0.6]);
    }
    const alpha = [1, 0.7, 0.45][i]!;
    // shade below (only where drawn, fading in once the lines are there)
    g.fillStyle = rgba(m.deep, 0.07 * alpha * Math.min(1, Math.max(0, (reach - v.main.w) / 6)));
    g.beginPath();
    let open = false;
    for (const [px, y, on] of pts) {
      if (on && !open) {
        g.moveTo(px, s.h);
        g.lineTo(px, y);
        open = true;
      } else if (on) g.lineTo(px, y);
      else if (open) {
        g.lineTo(px, s.h);
        open = false;
      }
    }
    if (open) g.lineTo(s.w + step, s.h);
    g.fill();
    for (const [lwk, a] of [
      [5, 0.08],
      [2.2, 0.25],
      [1, 1],
    ] as const) {
      g.strokeStyle = rgba(m.main, a * alpha);
      g.lineWidth = lw * lwk * (i === 0 ? 1 : 0.8);
      g.beginPath();
      let pen = false;
      for (const [px, y, on] of pts) {
        if (on) {
          if (pen) g.lineTo(px, y);
          else g.moveTo(px, y);
          pen = true;
        } else pen = false;
      }
      g.stroke();
    }
    // the pen at both ends of the growing line
    if (i === 0 && reach < v.walls.w + v.main.w) {
      const c = v.main.x + v.main.w / 2;
      for (const sd of [-1, 1]) {
        for (const x of v.xs(c + sd * reach, 0.3))
          blit(g, 'dot', m.hi, v.X(x), v.Y(ridgeY(v, 0, x)), lw * 9, 0.95);
      }
    }
  }
  // fir trees standing on the two near ridges
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w)) : 0;
  const cache = trees(s, v);
  for (let c = Math.floor(v.r.x) - 1; c <= Math.ceil(v.r.x + v.r.w) + 1; c++) {
    const key = ring ? mod(c, ring) : c;
    let list = cache.get(key);
    if (!list) {
      list = treesInCell(v, 0, key);
      cache.set(key, list);
    }
    for (const tr of list) {
      const x = c + (tr.x - Math.floor(tr.x));
      if (x < v.r.x - 1 || x > v.r.x + v.r.w + 1) continue;
      const d = fromCentre(v, x);
      const p = (reach - tr.ridge * 0.6 - d) / 1.8;
      const y = ridgeY(v, tr.ridge, x) + v.walls.h * 0.004;
      drawTree(g, v.X(x), v.Y(y), tr.h * v.ppm, tr.tiers, tr.lean, p, m, lw, t, Math.floor(x * 100));
    }
  }
  // a glint runs along the front ridge every 20 s
  const per = 20;
  const gp = mod(t, per) / 6;
  if (gp < 1 && reach > v.walls.w) {
    const c = v.main.x + v.main.w / 2;
    const dist = gp * (v.wrap ? v.wrap.w / 2 : v.walls.w * 0.6);
    for (const sd of [-1, 1])
      for (const x of v.xs(c + sd * dist, 0.5)) {
        blit(g, 'star', m.hi, v.X(x), v.Y(ridgeY(v, 0, x)), lw * 14, Math.sin(gp * Math.PI));
      }
  }
  snow(g, s, v, t, snowOf(s, m, 0.6));
});

// ---------------------------------------------------------------------------
// Bokeh – soft lights out of focus
// ---------------------------------------------------------------------------

/** Soft lights out of focus drifting up (world-fixed, all round the room). */
export function bokehLayer(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  m: Mood,
  t: number,
  perM2: number,
  size = 1,
  alpha = 1,
): void {
  g.globalCompositeOperation = 'lighter';
  const vertical = v.role === 'main' || v.role === 'side';
  const top = vertical ? v.walls.y : v.r.y;
  const span = vertical ? v.walls.h : v.r.h;
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w)) : 0;
  const cw = v.wrap ? v.wrap.w / ring : 1;
  const c0 = Math.floor(v.r.x / cw) - 1;
  const c1 = Math.ceil((v.r.x + v.r.w) / cw) + 1;
  const n = Math.max(1, Math.round(perM2 * span * cw));
  for (let c = c0; c <= c1; c++) {
    const key =
      (ring ? mod(c, ring) : c) + (vertical ? 0 : 5000 + v.idx * 997 + (v.role === 'ceiling' ? 3000 : 0));
    for (let i = 0; i < n; i++) {
      const h = (k: number) => hash01(v.seed * 11 + key * 7919 + i * 104729 + k * 15485863);
      const depth = h(1);
      const rise = 0.03 + depth * 0.06;
      const y = top + mod(h(2) * span - t * rise * span * 0.1, span);
      const x = c * cw + h(3) * cw + Math.sin(t * 0.3 + h(4) * TAU) * 0.15;
      if (x < v.r.x - 1 || x > v.r.x + v.r.w + 1 || y < v.r.y - 1 || y > v.r.y + v.r.h + 1) continue;
      const rad = (0.06 + depth * depth * 0.34) * v.ppm * size;
      const breathe = 0.6 + 0.4 * Math.sin(t * (0.5 + h(5)) + h(6) * TAU);
      const edge = smooth(0, 0.1, (y - top) / span) * (1 - smooth(0.9, 1, (y - top) / span));
      blit(
        g,
        'bokeh',
        m.lights[Math.floor(h(7) * m.lights.length)]!,
        v.X(x),
        v.Y(y),
        rad,
        (0.35 + 0.65 * (1 - depth)) * breathe * edge * alpha,
      );
    }
  }
  g.globalCompositeOperation = 'source-over';
}

export const bokehLights: SceneModule = canvasScene('bokehLights', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s) * 0.6;
  background(g, s, v, m, 0.7);
  bokehLayer(g, s, v, m, t, 1.3 * num(s, 'density', 1) * (0.5 + 0.5 * s.quality), num(s, 'size', 1));
  if (v.role === 'ground') glints(g, s, v, m, t, 2);
  snow(g, s, v, f.time * speedOf(s), { ...snowOf(s, m, 0.4), near: false });
});

// ---------------------------------------------------------------------------
// Christmas baubles hanging from the top of the walls
// ---------------------------------------------------------------------------

interface Bauble {
  x: number;
  len: number;
  r: number;
  color: number;
  star: boolean;
  ph: number;
}

function baubleCell(v: View, key: number, cw: number): Bauble[] {
  const out: Bauble[] = [];
  const n = 1 + Math.floor(hash01(v.seed + key * 13) * 1.8);
  for (let i = 0; i < n; i++) {
    const h = (k: number) => hash01(v.seed * 5 + key * 7919 + i * 104729 + k * 31);
    out.push({
      x: (i + 0.15 + h(1) * 0.7) * (cw / n),
      len: v.walls.h * (0.12 + h(2) * 0.3),
      r: v.walls.h * (0.028 + h(3) * 0.03),
      color: Math.floor(h(4) * 3),
      star: h(5) < 0.15,
      ph: h(6) * TAU,
    });
  }
  return out;
}

function drawBauble(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  col: string,
  m: Mood,
  t: number,
  ph: number,
): void {
  // body: dark sphere lit from the upper left, a moving reflection, a fine rim
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
  gr.addColorStop(0, rgba(m.hi, 0.95));
  gr.addColorStop(0.25, rgba(col, 0.9));
  gr.addColorStop(0.8, rgba(col, 0.35));
  gr.addColorStop(1, rgba(col, 0.15));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.strokeStyle = rgba(col, 0.9);
  g.lineWidth = Math.max(1, r * 0.04);
  g.stroke();
  // a band of light wanders over the surface
  const a = Math.sin(t * 0.7 + ph);
  g.save();
  g.beginPath();
  g.arc(x, y, r * 0.96, 0, TAU);
  g.clip();
  g.strokeStyle = rgba(m.hi, 0.35);
  g.lineWidth = r * 0.12;
  g.beginPath();
  g.ellipse(x + a * r * 0.4, y, r * 0.3, r * 0.95, 0, -Math.PI / 2, Math.PI / 2);
  g.stroke();
  g.restore();
  // cap
  g.fillStyle = rgba(m.main, 0.95);
  g.fillRect(x - r * 0.22, y - r * 1.12, r * 0.44, r * 0.2);
  blit(g, 'glow', col, x, y, r * 2.4, 0.35);
}

export const baubles: SceneModule = canvasScene('baubles', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'glow');
  if (v.role === 'ceiling') {
    ceilingPart(g, s, v, m, t);
    return;
  }
  background(g, s, v, m);
  stars(g, s, v, m, t, 0.6, 0.6);
  snow(g, s, v, t, { ...snowOf(s, m, 0.7), near: false });
  const cols = [m.main, m.accent === m.main ? m.deep : m.accent, m.deep];
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w / 1.1)) : 0;
  const cw = v.wrap ? v.wrap.w / ring : 1.1;
  const top = v.walls.y;
  const lw = Math.max(1, v.ppm * 0.006);
  // a garland of little lights scalloped along the top edge
  const c0 = Math.floor(v.r.x / cw) - 1;
  const c1 = Math.ceil((v.r.x + v.r.w) / cw) + 1;
  const sag = v.walls.h * 0.05;
  for (let c = c0; c <= c1; c++) {
    const xa = c * cw;
    g.strokeStyle = rgba(m.main, 0.5);
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(v.X(xa), v.Y(top));
    g.quadraticCurveTo(v.X(xa + cw / 2), v.Y(top + sag * 2), v.X(xa + cw), v.Y(top));
    g.stroke();
    for (let i = 1; i < 8; i++) {
      const u = i / 8;
      const x = xa + cw * u;
      const y = top + sag * 4 * u * (1 - u);
      const key = (ring ? mod(c, ring) : c) * 8 + i;
      const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + hash01(key + v.seed) * TAU);
      blit(g, 'dot', m.lights[mod(key, m.lights.length)]!, v.X(x), v.Y(y), v.ppm * 0.05, tw);
    }
  }
  // the baubles: pendulums, longer strings swing slower
  const cache = memo(s, `baub:${v.seed}:${cw.toFixed(3)}`, () => new Map<number, Bauble[]>());
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c;
    let list = cache.get(key);
    if (!list) {
      list = baubleCell(v, key, cw);
      cache.set(key, list);
    }
    for (const b of list) {
      const hx = c * cw + b.x;
      const hy = top + sag * 4 * (b.x / cw) * (1 - b.x / cw);
      const w = Math.sqrt(9.81 / Math.max(0.3, b.len)) * 0.35;
      const ang = 0.06 * Math.sin(t * w + b.ph) + 0.02 * Math.sin(t * 0.37 + b.ph * 2);
      const bx = hx + Math.sin(ang) * b.len;
      const by = hy + Math.cos(ang) * b.len;
      if (bx < v.r.x - 1 || bx > v.r.x + v.r.w + 1) continue;
      g.strokeStyle = rgba(m.main, 0.75);
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(v.X(hx), v.Y(hy));
      g.lineTo(v.X(bx), v.Y(by - b.r));
      g.stroke();
      const col = cols[b.color]!;
      if (b.star) {
        // a gold line star turning slowly
        const R = b.r * 1.3 * v.ppm;
        const cx = v.X(bx);
        const cy = v.Y(by);
        const rot = Math.sin(t * 0.5 + b.ph) * 0.6;
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = rot - Math.PI / 2 + (k / 10) * TAU;
          const rr = k % 2 ? R * 0.45 : R;
          g.lineTo(cx + Math.cos(a) * rr * Math.cos(rot * 0.5), cy + Math.sin(a) * rr);
        }
        g.closePath();
        g.fillStyle = rgba(col, 0.18);
        g.fill();
        g.strokeStyle = rgba(m.hi, 0.95);
        g.lineWidth = lw * 1.6;
        g.stroke();
        blit(g, 'glow', m.main, cx, cy, R * 2, 0.4);
      } else drawBauble(g, v.X(bx), v.Y(by), b.r * v.ppm, col, m, t, b.ph);
    }
  }
});
