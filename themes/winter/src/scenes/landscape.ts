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
  glowStroke,
  light,
  mix,
  saturate,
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
import { allReady, anyFailed, groundAt, lightSpots, object, panoU, panorama, preload, profileOf, sized, use } from '../images.ts';
import skyUrl from '../../assets/landscape/land_sky.webp';
import BAUBLE_00 from '../../assets/baubles/bauble_00.webp';
import BAUBLE_01 from '../../assets/baubles/bauble_01.webp';
import BAUBLE_02 from '../../assets/baubles/bauble_02.webp';
import BAUBLE_03 from '../../assets/baubles/bauble_03.webp';
import BAUBLE_04 from '../../assets/baubles/bauble_04.webp';
import BAUBLE_05 from '../../assets/baubles/bauble_05.webp';
import BAUBLE_06 from '../../assets/baubles/bauble_06.webp';
import BAUBLE_07 from '../../assets/baubles/bauble_07.webp';
import BAUBLE_08 from '../../assets/baubles/bauble_08.webp';
import BAUBLE_09 from '../../assets/baubles/bauble_09.webp';
import BAUBLE_10 from '../../assets/baubles/bauble_10.webp';
import BAUBLE_11 from '../../assets/baubles/bauble_11.webp';
import BAUBLE_12 from '../../assets/baubles/bauble_12.webp';
import BAUBLE_13 from '../../assets/baubles/bauble_13.webp';
import BAUBLE_14 from '../../assets/baubles/bauble_14.webp';
import BAUBLE_15 from '../../assets/baubles/bauble_15.webp';
import BAUBLE_16 from '../../assets/baubles/bauble_16.webp';
import BAUBLE_17 from '../../assets/baubles/bauble_17.webp';
import BAUBLE_18 from '../../assets/baubles/bauble_18.webp';
import BAUBLE_19 from '../../assets/baubles/bauble_19.webp';
import BAUBLE_20 from '../../assets/baubles/bauble_20.webp';
import BAUBLE_21 from '../../assets/baubles/bauble_21.webp';
import BAUBLE_22 from '../../assets/baubles/bauble_22.webp';
import BAUBLE_23 from '../../assets/baubles/bauble_23.webp';
import BAUBLE_24 from '../../assets/baubles/bauble_24.webp';
import BAUBLE_25 from '../../assets/baubles/bauble_25.webp';
import BAUBLE_26 from '../../assets/baubles/bauble_26.webp';
import BAUBLE_27 from '../../assets/baubles/bauble_27.webp';
import BAUBLE_28 from '../../assets/baubles/bauble_28.webp';
import BAUBLE_29 from '../../assets/baubles/bauble_29.webp';
import BAUBLE_30 from '../../assets/baubles/bauble_30.webp';
import FOREST from '../../assets/snowfall/forest_moon.webp';
import HILLS from '../../assets/snowfall/snow_hills.webp';
import farUrl from '../../assets/landscape/land_hills_far.webp';
import nearUrl from '../../assets/landscape/land_hills_near.webp';
import moonUrl from '../../assets/landscape/moon_crescent.webp';
import fir1 from '../../assets/landscape/tree_fir_1.webp';
import fir2 from '../../assets/landscape/tree_fir_2.webp';
import fir3 from '../../assets/landscape/tree_fir_3.webp';
import fir4 from '../../assets/landscape/tree_fir_4.webp';

// ---------------------------------------------------------------------------
// Snowfall – nothing but snow
// ---------------------------------------------------------------------------

/** Soft snow drifts along the bottom of the walls (continuous across them). */
function drifts(g: CanvasRenderingContext2D, s: DrawState, v: View, m: Mood, grow: number, t = 0): void {
  if (grow <= 0.01) return;
  const base = v.walls.y + v.walls.h;
  const P = v.wrap ? v.wrap.w : 37;
  const shape = (x: number, layer: number) =>
    grow *
    v.walls.h *
    (layer ? 0.065 : 0.045) *
    (1 +
      0.55 * Math.sin((TAU * 2 * x) / P + 1.3 + layer * 2.1) +
      0.4 * Math.sin((TAU * 5 * x) / P + 0.4 + layer) +
      0.2 * Math.sin((TAU * 11 * x) / P + 2.2 + layer * 0.7));
  const step = Math.max(2, s.w / 240);
  const shadow = mix(m.snow, m.bgBottom, 0.62);
  // two banks of snow: a darker one behind, the near one catching the light on its crest
  for (const layer of [1, 0]) {
    const hAt = (x: number) => shape(x, layer) * (layer ? 1 : 0.85);
    const pts: [number, number][] = [];
    for (let px = -step; px <= s.w + step; px += step) pts.push([px, v.Y(base - hAt(v.r.x + px / v.ppm))]);
    const crest = Math.min(...pts.map((p) => p[1]));
    const gr = g.createLinearGradient(0, crest, 0, v.Y(base));
    if (layer) {
      gr.addColorStop(0, rgba(mix(m.snow, m.bgBottom, 0.35), 0.55));
      gr.addColorStop(1, rgba(shadow, 0.5));
    } else {
      gr.addColorStop(0, rgba(m.snow, 0.8));
      gr.addColorStop(0.35, rgba(mix(m.snow, shadow, 0.35), 0.68));
      gr.addColorStop(1, rgba(shadow, 0.6));
    }
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-step, v.Y(base) + 2);
    for (const [x, y] of pts) g.lineTo(x, y);
    g.lineTo(s.w + step, v.Y(base) + 2);
    g.closePath();
    g.fill();
    // light along the crest: brightest where the bank faces up, soft (no hard outline)
    g.save();
    g.clip();
    g.lineJoin = 'round';
    for (const [w, a] of [
      [v.ppm * 0.05, 0.12],
      [v.ppm * 0.02, 0.22],
      [v.ppm * 0.006, layer ? 0.25 : 0.55],
    ] as const) {
      g.strokeStyle = rgba('#ffffff', a);
      g.lineWidth = Math.max(1, w);
      g.beginPath();
      pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
    g.restore();
  }
  // glitter in the snow: tiny crisp points that flash up now and then
  g.globalCompositeOperation = 'lighter';
  const cw = 1;
  for (let c = Math.floor(v.r.x) - 1; c <= Math.ceil(v.r.x + v.r.w); c++) {
    const key = v.wrap ? mod(c, Math.max(1, Math.round(v.wrap.w))) : c;
    for (let i = 0; i < 14; i++) {
      const h = (k: number) => hash01(v.seed * 17 + key * 7919 + i * 104729 + k * 31);
      const x = c * cw + h(1) * cw;
      const top = base - shape(x, 0) * 0.85;
      const y = top + (base - top) * (0.05 + 0.8 * h(2));
      const flash = Math.pow(0.5 + 0.5 * Math.sin(h(4) * 200 + t * (0.6 + h(5) * 1.4)), 8);
      light(g, '#ffffff', v.X(x), v.Y(y), v.ppm * 0.004, flash * grow, 0.8);
    }
  }
  g.globalCompositeOperation = 'source-over';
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
  const grown = Math.min(1, snowFallen(t, snowOf(s, m).flow ?? false) / 240);
  // look "images": the snowy forest by night as a slow panorama, a sparkling snow bank in front
  // that rises with the snow that has fallen (each picture falls back to the drawn version)
  const forest = !!use(FOREST);
  if (forest) panorama(g, v, FOREST, v.walls.y, v.walls.h * 1.0, t * 0.008);
  else background(g, s, v, m);
  if (bool(s, 'stars', true)) stars(g, s, v, m, t, forest ? 0.35 : 0.8, 0.45);
  snow(g, s, v, t, snowOf(s, m));
  if (bool(s, 'drifts', true)) {
    if (use(HILLS)) {
      const hM = v.walls.h * 0.3;
      const top = v.walls.y + v.walls.h - hM * (0.55 + 0.45 * grown);
      panorama(g, v, HILLS, top, hM, -t * 0.012);
    } else drifts(g, s, v, m, grown, t);
  }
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
  if (p >= 1) {
    // once drawn, the tree gets a faint body of light (volume, not a flat outline)
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    const body = g.createLinearGradient(0, y - h, 0, y);
    body.addColorStop(0, rgba(m.main, 0.1));
    body.addColorStop(1, rgba(m.deep, 0.04));
    g.fillStyle = body;
    g.fill();
  }
  glowStroke(g, path, m.main, m.hi, lw * 0.8, 1, 0.9);
  g.globalCompositeOperation = 'lighter';
  if (p >= 1) {
    // a star on top and a few crisp lights on the branches
    const tw0 = 0.6 + 0.4 * Math.sin(t * 1.7 + seed);
    blit(g, 'star', m.hi, x + lean * h, y - h - lw, lw * 8, 0.55 * tw0, 0);
    light(g, m.hi, x + lean * h, y - h - lw, lw * 0.6, tw0, 1.2);
    for (let i = 0; i < tiers * 3; i++) {
      const hh = hash01(seed * 31 + i * 7);
      const u = 0.18 + hh * 0.72;
      const half = w * (1 - u) * 0.8;
      const lx = x + lean * h * u + (hash01(seed + i * 13) - 0.5) * 2 * half;
      const tw = 0.5 + 0.5 * Math.sin(t * (1 + hh * 2) + i);
      light(g, m.lights[i % m.lights.length]!, lx, y - h * u, lw * 0.42, 0.55 + 0.45 * tw, 0.7);
    }
  } else if (total < pts.length - 1) {
    // the "pen": a bright spark where the line is being drawn
    const a = pts[total]!;
    const b = pts[total + 1]!;
    light(g, m.hi, a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac, lw * 0.9, 1, 1.5);
  }
  g.globalCompositeOperation = 'source-over';
}

/**
 * A crescent moon made of two true circles: the lit sickle is the part of the moon's disc that
 * the shadow disc does not cover, so its edges are perfectly round and its horns end in fine
 * points (no corners). A faint earthshine shows the rest of the disc; a soft halo around it.
 */
function drawMoon(g: CanvasRenderingContext2D, mx: number, my: number, r: number, a: number, m: Mood, lw: number): void {
  if (a <= 0.01) return;
  g.globalCompositeOperation = 'lighter';
  blit(g, 'glow', m.accent, mx, my, r * 6, 0.22 * a);
  blit(g, 'glow', m.hi, mx, my, r * 2.4, 0.18 * a);
  g.globalCompositeOperation = 'source-over';
  // earthshine: the dark part of the moon, just visible
  g.beginPath();
  g.arc(mx, my, r, 0, TAU);
  g.fillStyle = rgba(m.hi, 0.018 * a);
  g.fill();
  // the shadow disc: offset towards the upper left, slightly larger
  const d = r * 0.52;
  const sAng = Math.PI + 0.35;
  const sx = mx + Math.cos(sAng) * d;
  const sy = my + Math.sin(sAng) * d;
  const r2 = r * 1.02;
  // intersection of the two circles (angles on the moon's own circle)
  const cosA = (r * r + d * d - r2 * r2) / (2 * r * d);
  const half = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const a0 = sAng + half;
  const a1 = sAng - half + TAU;
  // the same points seen from the shadow disc's centre
  const p0 = [mx + Math.cos(a0) * r, my + Math.sin(a0) * r] as const;
  const p1 = [mx + Math.cos(a1) * r, my + Math.sin(a1) * r] as const;
  const b0 = Math.atan2(p0[1] - sy, p0[0] - sx);
  const b1 = Math.atan2(p1[1] - sy, p1[0] - sx);
  const sickle = () => {
    g.beginPath();
    g.arc(mx, my, r, a0, a1, false);
    g.arc(sx, sy, r2, b1, b0, true);
    g.closePath();
  };
  sickle();
  const body = g.createRadialGradient(mx + r * 0.5, my + r * 0.1, r * 0.1, mx, my, r * 1.05);
  body.addColorStop(0, rgba('#ffffff', 0.98 * a));
  body.addColorStop(0.55, rgba(m.hi, 0.95 * a));
  body.addColorStop(1, rgba(m.main, 0.85 * a));
  g.fillStyle = body;
  g.fill();
  // a fine bright rim along the outer edge only
  g.beginPath();
  g.arc(mx, my, r, a0 + 0.05, a1 - 0.05, false);
  g.strokeStyle = rgba('#ffffff', 0.55 * a);
  g.lineWidth = Math.max(1, lw * 0.35);
  g.lineCap = 'round';
  g.stroke();
}

const FIRS = [fir1, fir2, fir3, fir4];
const LAND_IMAGES = [skyUrl, farUrl, nearUrl, moonUrl, ...FIRS];

/**
 * The landscape in the "images" look: photo-real layers (sky, far hills, near hills) that drift
 * slowly at different speeds round the room, fir trees standing on the hills that rise up one
 * after another from the middle of the main wall, golden lights twinkling in them, a star on each
 * tree, the moon, and a glint running along the near hills now and then.
 */
function landscapeImages(
  g: CanvasRenderingContext2D,
  s: DrawState,
  v: View,
  m: Mood,
  t: number,
  time: number,
  reach: number,
): void {
  const H = v.walls.h;
  const base = v.walls.y + H;
  const skyH = H * 1.04;
  const farH = H * 0.46;
  const farTop = base - H * 0.12 - farH;
  const nearH = H * 0.36;
  const nearTop = base - nearH + H * 0.01;
  const offSky = t * 0.012;
  const offFar = t * 0.03;
  const offNear = t * 0.055;
  g.fillStyle = '#000';
  g.fillRect(0, 0, s.w, s.h);
  panorama(g, v, skyUrl, v.walls.y - H * 0.02, skyH, offSky);
  stars(g, s, v, m, t, 0.8, 0.42);
  // the moon (main wall): photo on black, added as light, with a soft halo
  if (v.role === 'main') {
    const a = smooth(0.5, 3.5, time);
    const mx = v.X(v.main.x + v.main.w * 0.78);
    const my = v.Y(v.main.y + v.main.h * 0.2);
    const mr = v.main.h * 0.075 * v.ppm;
    g.globalCompositeOperation = 'lighter';
    blit(g, 'glow', m.accent, mx, my, mr * 5, 0.18 * a);
    object(g, moonUrl, mx, my + mr / 0.7, (mr * 2) / 0.7, a);
    g.globalCompositeOperation = 'source-over';
  }
  // trees: a back row on the far hills (small, in the haze), a front row on the near hills
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w)) : 0;
  const rows: { url: string; top: number; h: number; off: number; size: number; haze: number }[] = [
    { url: farUrl, top: farTop, h: farH, off: offFar, size: H * 0.075, haze: 0.5 },
    { url: nearUrl, top: nearTop, h: nearH, off: offNear, size: H * 0.3, haze: 0 },
  ];
  rows.forEach((row, ri) => {
    panorama(g, v, row.url, row.top, row.h, row.off);
    if (ri === 0) {
      // a band of mist between the far and the near hills
      const mg = g.createLinearGradient(0, v.Y(nearTop - H * 0.08), 0, v.Y(nearTop + H * 0.12));
      mg.addColorStop(0, rgba(m.bgBottom, 0));
      mg.addColorStop(0.5, rgba(mix(m.bgBottom, '#6f86b0', 0.25), 0.35));
      mg.addColorStop(1, rgba(m.bgBottom, 0));
      g.fillStyle = mg;
      g.fillRect(0, v.Y(nearTop - H * 0.08), s.w, H * 0.2 * v.ppm);
    }
    const prof = profileOf(row.url);
    if (!prof) return;
    const x0 = v.r.x - 1;
    const x1 = v.r.x + v.r.w + 1;
    // trees belong to the drifting hills: world cells are counted in the layer's own frame
    for (let c = Math.floor(x0 + row.off) - 1; c <= Math.ceil(x1 + row.off) + 1; c++) {
      const key = (ring ? mod(c, ring) : c) * 3 + ri;
      const n = ri ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const h = (k: number) => hash01(v.seed * 5 + key * 7919 + i * 104729 + k * 31);
        if (h(0) < (ri ? 0.5 : 0.35)) continue;
        const lx = c + h(1);
        const x = lx - row.off;
        if (x < x0 || x > x1) continue;
        const u = panoU(v, row.url, row.h, x, row.off);
        const gy = row.top + row.h * groundAt(prof, u) + row.h * 0.03;
        const th = row.size * (0.7 + 0.55 * h(2));
        const url = FIRS[Math.floor(h(3) * FIRS.length)]!;
        // rise from the middle of the main wall outwards, like the line drawing did
        const d = fromCentre(v, x);
        const p = clamp01((reach - ri * 0.4 - d) / 2.2);
        if (p <= 0) continue;
        const grow = easeOutQ(p);
        const px = v.X(x);
        const py = v.Y(gy);
        // the back row sits in the haze: a veil of night air over it
        object(g, url, px, py, th * v.ppm * grow, 1, h(4) < 0.5, row.haze > 0 ? 'rgba(14,26,52,0.5)' : '');
        if (p < 1) continue;
        // golden lights in the branches and a star on top
        g.globalCompositeOperation = 'lighter';
        const spots = lightSpots(url, ri ? 70 : 12);
        const tw0 = 0.6 + 0.4 * Math.sin(t * 1.7 + key);
        const thPx = th * v.ppm;
        const wPx = thPx * (2 / 3);
        spots.forEach(([sx, sy], j) => {
          const tw = 0.55 + 0.45 * Math.sin(t * (1 + ((j * 37) % 7) * 0.3) + j + key);
          const fx = h(4) < 0.5 ? 1 - sx : sx;
          light(g, m.lights[j % m.lights.length]!, px + (fx - 0.5) * wPx, py - thPx * (1 - sy), Math.max(1.2, thPx * (ri ? 0.011 : 0.008)), (ri ? 1 : 0.6) * tw, 1.3);
        });
        const topY = py - thPx * 0.985;
        blit(g, 'star', m.hi, px, topY, thPx * 0.07, 0.6 * tw0, 0);
        light(g, m.hi, px, topY, Math.max(1.2, thPx * 0.008), tw0, 1.2);
        g.globalCompositeOperation = 'source-over';
      }
    }
  });
  // a golden glint runs along the near hills every 20 s
  const per = 20;
  const gp = mod(t, per) / 6;
  const prof = profileOf(nearUrl);
  if (prof && gp < 1 && reach > v.walls.w) {
    const c = v.main.x + v.main.w / 2;
    const dist = gp * (v.wrap ? v.wrap.w / 2 : v.walls.w * 0.6);
    g.globalCompositeOperation = 'lighter';
    for (const sd of [-1, 1])
      for (const x of v.xs(c + sd * dist, 0.5)) {
        const y = nearTop + nearH * groundAt(prof, panoU(v, nearUrl, nearH, x, offNear));
        blit(g, 'star', m.hi, v.X(x), v.Y(y), H * v.ppm * 0.03, Math.sin(gp * Math.PI));
        light(g, m.hi, v.X(x), v.Y(y), H * v.ppm * 0.003, Math.sin(gp * Math.PI), 2);
      }
    g.globalCompositeOperation = 'source-over';
  }
}

const easeOutQ = (x: number) => 1 - Math.pow(1 - x, 3);

export const goldenLandscape: SceneModule = canvasScene('goldenLandscape', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'path');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  if (str(s, 'look', 'images') === 'images') {
    preload(LAND_IMAGES);
    if (allReady(LAND_IMAGES) && !anyFailed(LAND_IMAGES)) {
      const reachI = Math.max(0, f.time - 0.8) * 1.6 * Math.max(0.3, speedOf(s));
      landscapeImages(g, s, v, m, t, f.time, reachI);
      // real-looking snow over the photo layers: soft round flakes, no drawn crystals
      snow(g, s, v, t, { ...snowOf(s, m, 0.6), style: 'soft' });
      return;
    }
  }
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
    drawMoon(g, mx, my, mr, a, m, lw);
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
    glowStroke(
      g,
      () => {
        g.beginPath();
        let pen = false;
        for (const [px, y, on] of pts) {
          if (on) {
            if (pen) g.lineTo(px, y);
            else g.moveTo(px, y);
            pen = true;
          } else pen = false;
        }
      },
      m.main,
      m.hi,
      lw * (i === 0 ? 0.9 : 0.7),
      alpha,
      1,
    );
    // the pen at both ends of the growing line
    if (i === 0 && reach < v.walls.w + v.main.w) {
      const c = v.main.x + v.main.w / 2;
      for (const sd of [-1, 1]) {
        for (const x of v.xs(c + sd * reach, 0.3)) {
          g.globalCompositeOperation = 'lighter';
          light(g, m.hi, v.X(x), v.Y(ridgeY(v, 0, x)), lw * 1.2, 1, 2);
          g.globalCompositeOperation = 'source-over';
        }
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
      const breathe = 0.72 + 0.28 * Math.sin(t * (0.5 + h(5)) + h(6) * TAU);
      const edge = smooth(0, 0.1, (y - top) / span) * (1 - smooth(0.9, 1, (y - top) / span));
      const col = saturate(m.lights[Math.floor(h(7) * m.lights.length)]!, 0.9 + h(9) * 0.8);
      // depth of field: far lights are nearly in focus (small, with a crisp core), near ones
      // large, soft and faint
      const a = (0.3 + 0.7 * (1 - depth)) * breathe * edge * alpha;
      blit(g, 'bokeh', col, v.X(x), v.Y(y), rad, Math.min(1, a * (1.5 - 0.6 * depth)));
      if (depth < 0.3) light(g, col, v.X(x), v.Y(y), v.ppm * 0.006 * size, a * (1 - depth / 0.3), 0.5);
    }
    // in-focus sparkle: tiny sharp points between the soft discs (the plane the lens is on)
    for (let i = 0; i < n * 2; i++) {
      const h = (k: number) => hash01(v.seed * 13 + key * 6151 + i * 92821 + k * 49157);
      const y = top + mod(h(2) * span - t * 0.025 * span, span);
      const x = c * cw + h(3) * cw + Math.sin(t * 0.2 + h(4) * TAU) * 0.08;
      if (x < v.r.x - 0.2 || x > v.r.x + v.r.w + 0.2 || y < v.r.y - 0.2 || y > v.r.y + v.r.h + 0.2) continue;
      const edge = smooth(0, 0.1, (y - top) / span) * (1 - smooth(0.9, 1, (y - top) / span));
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * (0.8 + h(5) * 1.6) + h(6) * TAU), 2);
      light(g, m.lights[Math.floor(h(7) * m.lights.length)]!, v.X(x), v.Y(y), v.ppm * (0.005 + h(8) * 0.006), 0.9 * tw * edge * alpha, 0.6);
    }
  }
  g.globalCompositeOperation = 'source-over';
}

export const bokehLights: SceneModule = canvasScene('bokehLights', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s) * 0.6;
  background(g, s, v, m, 0.7);
  bokehLayer(g, s, v, m, t, 1.9 * num(s, 'density', 1) * (0.5 + 0.5 * s.quality), num(s, 'size', 1));
  if (v.role === 'ground') glints(g, s, v, m, t, 2);
  snow(g, s, v, f.time * speedOf(s), { ...snowOf(s, m, 0.4), near: false });
});

// ---------------------------------------------------------------------------
// Christmas baubles hanging from the top of the walls
// ---------------------------------------------------------------------------

const BAUBLES = [BAUBLE_00, BAUBLE_01, BAUBLE_02, BAUBLE_03, BAUBLE_04, BAUBLE_05, BAUBLE_06, BAUBLE_07, BAUBLE_08, BAUBLE_09, BAUBLE_10, BAUBLE_11, BAUBLE_12, BAUBLE_13, BAUBLE_14, BAUBLE_15, BAUBLE_16, BAUBLE_17, BAUBLE_18, BAUBLE_19, BAUBLE_20, BAUBLE_21, BAUBLE_22, BAUBLE_23, BAUBLE_24, BAUBLE_25, BAUBLE_26, BAUBLE_27, BAUBLE_28, BAUBLE_29, BAUBLE_30];

interface Bauble {
  x: number;
  len: number;
  r: number;
  color: number;
  star: boolean;
  ph: number;
  /** Which photo bauble (look "images"). */
  pic: number;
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
      pic: Math.floor(h(7) * BAUBLES.length),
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

/** A photo bauble (look "images") hanging from its ring, swinging with the string. */
/** Draws a bauble picture (hook at the top, ball at the bottom) hanging at x,y. */
function baublePicture(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  ang: number,
  src: CanvasImageSource,
  aspect: number,
  m: Mood,
  t: number,
  ph: number,
  alpha = 1,
): void {
  // photo baubles are worth seeing: a little bigger than the drawn ones
  const w = r * 2.9;
  const h = w / aspect;
  // the ball's middle sits half a width above the bottom of the picture
  const top = y - (h - w / 2);
  g.save();
  g.globalAlpha *= alpha;
  blit(g, 'glow', m.main, x, y, r * 3.4, 0.2);
  g.save();
  g.translate(x, top);
  g.rotate(-ang);
  g.drawImage(src, -w / 2, 0, w, h);
  g.restore();
  // a glint wandering over the glass
  const a = 0.5 + 0.5 * Math.sin(t * 0.9 + ph);
  g.globalCompositeOperation = 'lighter';
  blit(g, 'star', m.hi, x - w * (0.1 + 0.15 * a), y - w * 0.22, w * 0.17, 0.35 * Math.pow(a, 3));
  g.restore();
}

function photoBauble(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  ang: number,
  url: string,
  m: Mood,
  t: number,
  ph: number,
  alpha = 1,
): boolean {
  const img = use(url);
  if (!img) return false;
  const aspect = img.naturalWidth / img.naturalHeight;
  baublePicture(g, x, y, r, ang, sized(url, (r * 2.9) / aspect), aspect, m, t, ph, alpha);
  return true;
}

/** A package picture scaled down once for its drawn height (crisp, no per-frame downscale). */
const scaledPics = new WeakMap<object, Map<number, HTMLCanvasElement>>();
function scaledPic(src: CanvasImageSource, aspect: number, h: number): CanvasImageSource {
  const ih = (src as { height?: number }).height ?? 0;
  if (!ih || h >= ih * 0.8 || typeof document === 'undefined') return src;
  const key = Math.round(Math.pow(2, Math.round(Math.log2(Math.max(8, h)) * 8) / 8));
  let m = scaledPics.get(src as object);
  if (!m) scaledPics.set(src as object, (m = new Map()));
  let c = m.get(key);
  if (!c) {
    if (m.size > 6) m.clear();
    c = document.createElement('canvas');
    c.height = key;
    c.width = Math.max(1, Math.round(key * aspect));
    const cg = c.getContext('2d')!;
    cg.imageSmoothingQuality = 'high';
    cg.drawImage(src, 0, 0, c.width, c.height);
    m.set(key, c);
  }
  return c;
}

/** Seconds between two appearances of the company bauble, and how long it stays. */
const HL_PERIOD = 90;
const HL_FROM = 25;
const HL_TO = 47;

/**
 * The company bauble from the show package (never in the theme): now and then the biggest
 * bauble of one cell on the main wall turns into it for a while and back – a highlight, not
 * a pattern. Same on every projector (world position and show time only).
 */
function highlight(
  s: DrawState,
  v: View,
  t: number,
  cw: number,
  ring: number,
): { key: number; src: CanvasImageSource; aspect: number; a: number } | null {
  const orn = s.brand?.ornaments?.() ?? [];
  if (!orn.length) return null;
  const k = Math.floor(t / HL_PERIOD);
  const u = t - k * HL_PERIOD;
  const a = smooth(HL_FROM, HL_FROM + 2.5, u) * (1 - smooth(HL_TO - 2.5, HL_TO, u));
  if (a <= 0) return null;
  const x = v.main.x + v.main.w * (0.25 + 0.5 * hash01(k * 977 + 5));
  const c = Math.floor(x / cw);
  const o = orn[k % orn.length]!;
  return { key: ring ? mod(c, ring) : c, src: o.img, aspect: o.aspect, a };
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
  const hl = highlight(s, v, t, cw, ring);
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c;
    let list = cache.get(key);
    if (!list) {
      list = baubleCell(v, key, cw);
      cache.set(key, list);
    }
    const big = hl && hl.key === key ? list.reduce((p, q) => (q.r > p.r ? q : p)) : null;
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
      if (hl && b === big) {
        // the company bauble: fades in over this one, a little bigger (it is the highlight)
        const r = b.r * v.ppm * (1 + 0.45 * hl.a);
        if (hl.a < 1 && !photoBauble(g, v.X(bx), v.Y(by), b.r * v.ppm, ang, BAUBLES[b.pic % BAUBLES.length]!, m, t, b.ph, 1 - hl.a)) {
          g.save();
          g.globalAlpha = 1 - hl.a;
          drawBauble(g, v.X(bx), v.Y(by), b.r * v.ppm, col, m, t, b.ph);
          g.restore();
        }
        const src = scaledPic(hl.src, hl.aspect, (r * 2.9) / hl.aspect);
        baublePicture(g, v.X(bx), v.Y(by), r, ang, src, hl.aspect, m, t, b.ph, hl.a);
      } else if (b.star) {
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
      } else if (!photoBauble(g, v.X(bx), v.Y(by), b.r * v.ppm, ang, BAUBLES[b.pic % BAUBLES.length]!, m, t, b.ph))
        drawBauble(g, v.X(bx), v.Y(by), b.r * v.ppm, col, m, t, b.ph);
    }
  }
});
