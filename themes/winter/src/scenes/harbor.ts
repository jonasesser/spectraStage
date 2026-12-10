/**
 * Harbour on a winter night, all the way round the walls: a hazy skyline far away, ship-to-shore
 * cranes in silhouette with floodlights, red warning lights and strings of lights along the boom,
 * snow-capped container stacks, lamps along the quay – and the dark water in front that mirrors
 * every light in trembling streaks. A container ship with a lit Christmas tree on its bow sails
 * slowly past, across every wall of the room.
 */
import type { SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, TAU } from '@spectrastage/engine';
import {
  blit,
  mix,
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
  type BrandTexts,
} from '../kit.ts';
import { object, panorama, use } from '../images.ts';
import SKY from '../../assets/harbor/harbor_sky.webp';
import MOON from '../../assets/landscape/moon_crescent.webp';
import SKYLINE from '../../assets/harbor/harbor_skyline.webp';
import SHIP from '../../assets/harbor/ship.webp';
import CRANE from '../../assets/harbor/crane.webp';
import STACK1 from '../../assets/harbor/stack_1.webp';
import STACK2 from '../../assets/harbor/stack_2.webp';
import STACK3 from '../../assets/harbor/stack_3.webp';
import { brandOf } from './greeting.ts';
import { ceilingPart, floorPart } from './parts.ts';
import { drawStar } from './tree.ts';

/** Width of one stretch of quay (m): every stretch gets a crane or container stacks. */
const CELL = 3.2;
/** Container colours (muted by the night). */
const BOX = ['#3a5f8c', '#8c3a3f', '#46725a', '#6b7079', '#8a6a3a', '#3d4a8c', '#7a4a6e'];
const STEEL = '#16213a';

/** A light whose reflection the water shows. */
interface Lamp {
  x: number;
  y: number;
  col: string;
  r: number;
  a: number;
}

const hz = (v: View) => v.walls.y + v.walls.h * 0.7;

/** Filled polygon in world coordinates. */
function poly(
  g: CanvasRenderingContext2D,
  v: View,
  pts: [number, number][],
  fill: string | CanvasGradient,
): void {
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(v.X(x), v.Y(y)) : g.moveTo(v.X(x), v.Y(y))));
  g.closePath();
  g.fill();
}

function seg(
  g: CanvasRenderingContext2D,
  v: View,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string,
  w: number,
): void {
  g.strokeStyle = col;
  g.lineWidth = Math.max(0.8, w * v.ppm);
  g.beginPath();
  g.moveTo(v.X(x0), v.Y(y0));
  g.lineTo(v.X(x1), v.Y(y1));
  g.stroke();
}

/** A string of lights hanging in a gentle curve between two points. */
function string(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  n: number,
  sag: number,
  seed: number,
  lamps: Lamp[] | null,
  r = 0.045,
): void {
  // the wire
  g.strokeStyle = 'rgba(10,14,24,0.9)';
  g.lineWidth = Math.max(0.6, 0.008 * v.ppm);
  g.beginPath();
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const x = v.X(x0 + (x1 - x0) * u);
    const y = v.Y(y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * sag);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = x0 + (x1 - x0) * u;
    const y = y0 + (y1 - y0) * u + Math.sin(u * Math.PI) * sag;
    const tw = 0.6 + 0.4 * Math.sin(t * 1.7 + seed * 1.3 + i * 2.1);
    const col = m.lights[mod(i + seed, m.lights.length)]!;
    blit(g, 'glow', col, v.X(x), v.Y(y), v.ppm * r * 3.2, 0.22 * tw);
    blit(g, 'dot', col, v.X(x), v.Y(y), v.ppm * r, tw);
    if (lamps && i % 2 === 0) lamps.push({ x, y, col, r: r * 0.8, a: 0.55 * tw });
  }
}

// ---------------------------------------------------------------------------
// Far away: skyline in the haze
// ---------------------------------------------------------------------------

function skyline(g: CanvasRenderingContext2D, v: View, m: Mood, t: number): void {
  const base = hz(v);
  const H = v.walls.h;
  // warm haze over the city
  const gr = g.createLinearGradient(0, v.Y(base - H * 0.35), 0, v.Y(base));
  gr.addColorStop(0, rgba(m.deep, 0));
  gr.addColorStop(1, rgba(m.deep, 0.16));
  g.fillStyle = gr;
  g.fillRect(0, v.Y(base - H * 0.35), v.r.w * v.ppm, H * 0.35 * v.ppm);
  const bw = 0.55;
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w / bw)) : 0;
  const step = v.wrap ? v.wrap.w / ring : bw;
  const c0 = Math.floor(v.r.x / step) - 1;
  const c1 = Math.ceil((v.r.x + v.r.w) / step) + 1;
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c + 100000;
    const h = (n: number) => hash01(v.seed * 5 + key * 7919 + n * 104729);
    const tall = h(1) < 0.12 ? 2.2 : 1;
    const bh = H * (0.05 + 0.1 * h(2) * h(2)) * tall;
    const x = c * step;
    const w = step * (0.6 + 0.4 * h(3));
    g.fillStyle = mix(m.bgBottom, '#1a2338', 0.45);
    g.fillRect(v.X(x), v.Y(base - bh), w * v.ppm + 1, bh * v.ppm);
    // a few lit windows
    const rows = Math.floor(bh / 0.18);
    for (let r = 1; r < rows; r++)
      for (let k = 0; k < 3; k++) {
        if (h(10 + r * 5 + k) > 0.22) continue;
        const on = 0.5 + 0.5 * Math.sin(t * 0.05 + h(40 + r + k) * 40);
        if (on < 0.25) continue;
        g.fillStyle = rgba(m.lights[(r + k) % m.lights.length]!, 0.35 * on);
        g.fillRect(
          v.X(x + w * (0.2 + k * 0.25)),
          v.Y(base - r * 0.18),
          Math.max(1, 0.05 * v.ppm),
          Math.max(1, 0.06 * v.ppm),
        );
      }
    // blinking red light on the tall ones
    if (tall > 1) {
      const b = Math.sin(t * 2 + key) > 0.6 ? 1 : 0.15;
      blit(g, 'glow', '#ff3b30', v.X(x + w / 2), v.Y(base - bh), v.ppm * 0.12, 0.35 * b);
      blit(g, 'dot', '#ff5a4f', v.X(x + w / 2), v.Y(base - bh), v.ppm * 0.03, b);
    }
  }
}

// ---------------------------------------------------------------------------
// Ship-to-shore crane (profile): portal on four legs, the boom out over the water, the A-frame
// on top with its stays, the machinery house on the back reach, trolley with spreader.
// ---------------------------------------------------------------------------

function crane(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x: number,
  S: number,
  key: number,
  raised: boolean,
  lamps: Lamp[],
): void {
  const y0 = hz(v);
  const legA = x;
  const legB = x + 0.42 * S;
  const portal = y0 - 0.5 * S;
  const boomY = y0 - 0.6 * S;
  const lw = 0.028 * S;
  const steel = STEEL;
  const rim = rgba(m.main, 0.28);
  // floodlights: soft cones from under the boom onto the quay
  for (const fx of [legA - 0.18 * S, legB + 0.1 * S]) {
    const gr = g.createLinearGradient(0, v.Y(boomY), 0, v.Y(y0));
    gr.addColorStop(0, rgba('#ffe7b8', 0.12));
    gr.addColorStop(1, rgba('#ffe7b8', 0.02));
    poly(
      g,
      v,
      [
        [fx - 0.03 * S, boomY + 0.02 * S],
        [fx + 0.03 * S, boomY + 0.02 * S],
        [fx + 0.2 * S, y0],
        [fx - 0.2 * S, y0],
      ],
      gr,
    );
    blit(g, 'glow', '#fff0cf', v.X(fx), v.Y(boomY + 0.02 * S), v.ppm * 0.18 * S, 0.5);
    blit(g, 'dot', '#fff6e2', v.X(fx), v.Y(boomY + 0.02 * S), v.ppm * 0.02 * S, 1);
    lamps.push({ x: fx, y: boomY, col: '#fff0cf', r: 0.06, a: 0.7 });
  }
  // legs with cross bracing
  for (const lx of [legA, legB]) {
    poly(
      g,
      v,
      [
        [lx - lw, y0],
        [lx - lw * 0.6, portal],
        [lx + lw * 0.6, portal],
        [lx + lw, y0],
      ],
      steel,
    );
    seg(g, v, lx + lw, y0, lx + lw * 0.6, portal, rim, 0.004 * S);
  }
  seg(g, v, legA, y0 - 0.08 * S, legB, portal + 0.05 * S, steel, 0.012 * S);
  seg(g, v, legB, y0 - 0.08 * S, legA, portal + 0.05 * S, steel, 0.012 * S);
  seg(g, v, legA, y0 - 0.1 * S, legB, y0 - 0.1 * S, steel, 0.02 * S);
  // portal beam and boom girder
  poly(
    g,
    v,
    [
      [legA - 0.04 * S, portal],
      [legB + 0.04 * S, portal],
      [legB + 0.04 * S, portal - 0.045 * S],
      [legA - 0.04 * S, portal - 0.045 * S],
    ],
    steel,
  );
  const front = legA - 0.78 * S; // tip over the water
  const back = legB + 0.32 * S; // back reach
  const tipY = raised ? boomY - 0.4 * S : boomY;
  const hinge = legA - 0.04 * S;
  // back reach (always level)
  poly(
    g,
    v,
    [
      [hinge, boomY],
      [back, boomY],
      [back, boomY - 0.05 * S],
      [hinge, boomY - 0.05 * S],
    ],
    steel,
  );
  // the boom over the water (raised: tilted up)
  const bx = raised ? hinge - 0.3 * S : front;
  poly(
    g,
    v,
    [
      [hinge, boomY],
      [bx, tipY],
      [bx, tipY - 0.04 * S],
      [hinge, boomY - 0.05 * S],
    ],
    steel,
  );
  seg(g, v, hinge, boomY - 0.05 * S, bx, tipY - 0.04 * S, rim, 0.004 * S);
  seg(g, v, hinge, boomY - 0.05 * S, back, boomY - 0.05 * S, rim, 0.004 * S);
  // lattice under the boom
  if (!raised)
    for (let i = 0; i < 9; i++) {
      const xa = hinge + ((front - hinge) * i) / 9;
      const xb = hinge + ((front - hinge) * (i + 0.5)) / 9;
      seg(g, v, xa, boomY, xb, boomY + 0.035 * S, steel, 0.006 * S);
      seg(g, v, xb, boomY + 0.035 * S, hinge + ((front - hinge) * (i + 1)) / 9, boomY, steel, 0.006 * S);
    }
  // A-frame and stays
  const apX = (legA + legB) / 2;
  const apY = boomY - 0.42 * S;
  poly(
    g,
    v,
    [
      [legA, boomY - 0.05 * S],
      [apX - 0.015 * S, apY],
      [apX + 0.015 * S, apY],
      [legB, boomY - 0.05 * S],
      [legB - 0.03 * S, boomY - 0.05 * S],
      [apX, apY + 0.04 * S],
      [legA + 0.03 * S, boomY - 0.05 * S],
    ],
    steel,
  );
  seg(g, v, apX, apY, bx, tipY - 0.04 * S, rgba('#1b2538', 1), 0.008 * S);
  seg(g, v, apX, apY, back, boomY - 0.05 * S, rgba('#1b2538', 1), 0.008 * S);
  // machinery house on the back reach
  poly(
    g,
    v,
    [
      [legB + 0.06 * S, boomY - 0.05 * S],
      [back - 0.02 * S, boomY - 0.05 * S],
      [back - 0.02 * S, boomY - 0.13 * S],
      [legB + 0.06 * S, boomY - 0.13 * S],
    ],
    mix(steel, '#2a3550', 0.5),
  );
  g.fillStyle = rgba(m.lights[1]!, 0.75);
  for (let i = 0; i < 3; i++)
    g.fillRect(
      v.X(legB + 0.09 * S + i * 0.05 * S),
      v.Y(boomY - 0.105 * S),
      Math.max(1, 0.025 * S * v.ppm),
      Math.max(1, 0.02 * S * v.ppm),
    );
  // trolley, cables and spreader working slowly over the water (not while the boom is up)
  if (!raised) {
    const ph = t * 0.045 + hash01(key * 3) * 7;
    const tx = hinge + (front - hinge) * (0.25 + 0.6 * (0.5 + 0.5 * Math.sin(ph)));
    const drop = (0.08 + 0.32 * Math.pow(0.5 + 0.5 * Math.sin(ph * 2.3 + 1), 2)) * S;
    poly(
      g,
      v,
      [
        [tx - 0.04 * S, boomY + 0.035 * S],
        [tx + 0.04 * S, boomY + 0.035 * S],
        [tx + 0.04 * S, boomY + 0.06 * S],
        [tx - 0.04 * S, boomY + 0.06 * S],
      ],
      steel,
    );
    seg(g, v, tx - 0.02 * S, boomY + 0.06 * S, tx - 0.03 * S, boomY + drop, rgba('#25314a', 1), 0.004 * S);
    seg(g, v, tx + 0.02 * S, boomY + 0.06 * S, tx + 0.03 * S, boomY + drop, rgba('#25314a', 1), 0.004 * S);
    poly(
      g,
      v,
      [
        [tx - 0.07 * S, boomY + drop],
        [tx + 0.07 * S, boomY + drop],
        [tx + 0.07 * S, boomY + drop + 0.012 * S],
        [tx - 0.07 * S, boomY + drop + 0.012 * S],
      ],
      '#b98a2a',
    );
    blit(g, 'dot', '#ffcf6a', v.X(tx), v.Y(boomY + 0.06 * S), v.ppm * 0.012 * S, 0.9);
  }
  // strings of lights along the boom and the stays, red warning lights on top
  string(g, v, m, t, bx, tipY - 0.045 * S, back, boomY - 0.055 * S, raised ? 14 : 26, 0, key, lamps, 0.05);
  string(g, v, m, t, apX, apY, bx, tipY - 0.04 * S, raised ? 7 : 14, 0.02 * S, key + 3, null, 0.04);
  string(g, v, m, t, apX, apY, back, boomY - 0.05 * S, 8, 0.015 * S, key + 5, null, 0.04);
  const blink = 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(t * 2.2 + key)), 8);
  for (const [lx, ly] of [
    [apX, apY],
    [bx, tipY - 0.04 * S],
  ] as const) {
    blit(g, 'glow', '#ff3b30', v.X(lx), v.Y(ly), v.ppm * 0.2, 0.45 * blink);
    blit(g, 'dot', '#ff6a5e', v.X(lx), v.Y(ly - 0.03), v.ppm * 0.035, blink);
    lamps.push({ x: lx, y: ly, col: '#ff4a3f', r: 0.05, a: 0.6 * blink });
  }
}

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

function box(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  x: number,
  y: number,
  w: number,
  h: number,
  col: string,
  top: boolean,
  lit: number,
): void {
  const c = mix(col, '#05080f', 0.55);
  const gr = g.createLinearGradient(0, v.Y(y - h), 0, v.Y(y));
  gr.addColorStop(0, mix(c, '#ffe2a8', 0.12 * lit));
  gr.addColorStop(1, mix(c, '#000000', 0.35));
  g.fillStyle = gr;
  g.fillRect(v.X(x), v.Y(y - h), w * v.ppm, h * v.ppm);
  // corrugation
  g.fillStyle = 'rgba(0,0,0,0.22)';
  const n = Math.max(3, Math.round(w / 0.12));
  for (let i = 1; i < n; i++)
    g.fillRect(v.X(x + (w * i) / n), v.Y(y - h * 0.94), Math.max(0.6, 0.012 * v.ppm), h * 0.88 * v.ppm);
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = Math.max(0.8, 0.01 * v.ppm);
  g.strokeRect(v.X(x), v.Y(y - h), w * v.ppm, h * v.ppm);
  if (top) {
    // a soft cap of snow with a little overhang
    g.fillStyle = rgba(m.snow, 0.9);
    g.beginPath();
    const yy = v.Y(y - h);
    const th = Math.max(1.5, 0.05 * v.ppm);
    g.moveTo(v.X(x - 0.02), yy + th * 0.4);
    g.quadraticCurveTo(v.X(x), yy - th, v.X(x + w * 0.3), yy - th * 0.9);
    g.quadraticCurveTo(v.X(x + w * 0.7), yy - th * 1.2, v.X(x + w + 0.02), yy + th * 0.3);
    g.lineTo(v.X(x + w + 0.02), yy + th * 0.6);
    g.lineTo(v.X(x - 0.02), yy + th * 0.6);
    g.closePath();
    g.fill();
  }
}

function stacks(g: CanvasRenderingContext2D, v: View, m: Mood, x: number, w: number, key: number): void {
  const y0 = hz(v);
  const H = v.walls.h;
  const bh = H * 0.045;
  const bw = bh * 2.3;
  const cols = Math.max(2, Math.floor(w / (bw * 1.04)));
  for (let c = 0; c < cols; c++) {
    const n = 1 + Math.floor(hash01(key * 7 + c * 13) * 4);
    for (let r = 0; r < n; r++) {
      const col = BOX[Math.floor(hash01(key * 31 + c * 5 + r * 3) * BOX.length)]!;
      box(g, v, m, x + c * bw * 1.04, y0 - r * bh, bw, bh * 0.97, col, r === n - 1, 1 - r * 0.15);
    }
  }
}

// ---------------------------------------------------------------------------
// Quay: edge, bollards, lamp posts
// ---------------------------------------------------------------------------

function quay(g: CanvasRenderingContext2D, v: View, m: Mood, t: number, lamps: Lamp[]): void {
  const y0 = hz(v);
  const H = v.walls.h;
  // the quay wall
  const gr = g.createLinearGradient(0, v.Y(y0), 0, v.Y(y0 + H * 0.035));
  gr.addColorStop(0, '#1a2233');
  gr.addColorStop(1, '#080b12');
  g.fillStyle = gr;
  g.fillRect(0, v.Y(y0), v.r.w * v.ppm, H * 0.035 * v.ppm);
  g.fillStyle = rgba(m.snow, 0.75);
  g.fillRect(0, v.Y(y0) - Math.max(1, 0.012 * v.ppm), v.r.w * v.ppm, Math.max(1.5, 0.02 * v.ppm));
  // lamp posts every 2.4 m (world-fixed)
  const step = 2.4;
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w / step)) : 0;
  const st = v.wrap ? v.wrap.w / ring : step;
  for (let c = Math.floor(v.r.x / st) - 1; c <= Math.ceil((v.r.x + v.r.w) / st) + 1; c++) {
    const x = c * st + st * 0.5;
    const top = y0 - H * 0.12;
    seg(g, v, x, y0, x, top, '#141b2a', 0.03);
    seg(g, v, x, top, x + 0.15, top - 0.02, '#141b2a', 0.025);
    const fl = 0.92 + 0.08 * Math.sin(t * 7 + c * 3.1);
    // light pool on the quay
    g.save();
    g.translate(v.X(x + 0.15), v.Y(y0));
    g.scale(1, 0.18);
    const pg = g.createRadialGradient(0, 0, 0, 0, 0, 0.9 * v.ppm);
    pg.addColorStop(0, rgba('#ffd9a0', 0.3 * fl));
    pg.addColorStop(1, rgba('#ffd9a0', 0));
    g.fillStyle = pg;
    g.fillRect(-0.9 * v.ppm, -0.9 * v.ppm, 1.8 * v.ppm, 1.8 * v.ppm);
    g.restore();
    blit(g, 'glow', '#ffd9a0', v.X(x + 0.15), v.Y(top), v.ppm * 0.35, 0.35 * fl);
    blit(g, 'dot', '#fff1d6', v.X(x + 0.15), v.Y(top + 0.02), v.ppm * 0.04, fl);
    lamps.push({ x: x + 0.15, y: top, col: '#ffd9a0', r: 0.06, a: 0.8 * fl });
  }
}

// ---------------------------------------------------------------------------
// The ship
// ---------------------------------------------------------------------------

function ship(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x: number,
  lamps: Lamp[],
  logo: BrandTexts['logo'] = null,
): void {
  const H = v.walls.h;
  const wl = hz(v) + H * 0.16; // waterline (out on the water, in front of the quay)
  const L = Math.min(H * 1.15, 7.5);
  const hh = H * 0.06;
  const bob = Math.sin(t * 0.7) * H * 0.002;
  const y = wl + bob;
  // a real container ship stands high out of the water: room for the name on the hull
  const deck = y - hh * 1.7;
  const sx = x - L / 2;
  const ex = x + L / 2;
  // wake behind (left: it sails to the right)
  for (let i = 0; i < 18; i++) {
    const u = i / 18;
    const wx = sx - u * L * 0.45;
    const a = (1 - u) * 0.35 * (0.6 + 0.4 * Math.sin(t * 2 + i));
    g.fillStyle = rgba(m.snow, a * 0.5);
    g.fillRect(v.X(wx), v.Y(y + 0.01 + u * 0.03), Math.max(1, 0.25 * v.ppm), Math.max(1, 0.012 * v.ppm));
  }
  // hull: dark, raked bow, a fine light along the deck edge, red boot top
  poly(
    g,
    v,
    [
      [sx, deck],
      [ex - L * 0.06, deck],
      [ex + L * 0.015, deck - hh * 0.25],
      [ex - L * 0.035, y],
      [sx + L * 0.02, y],
      [sx, y - hh * 0.3],
    ],
    (() => {
      const hg = g.createLinearGradient(0, v.Y(deck), 0, v.Y(y));
      hg.addColorStop(0, '#2b3650');
      hg.addColorStop(0.5, '#151d2e');
      hg.addColorStop(1, '#090d16');
      return hg;
    })(),
  );
  poly(
    g,
    v,
    [
      [sx + L * 0.02, y - hh * 0.18],
      [ex - L * 0.04, y - hh * 0.18],
      [ex - L * 0.035, y],
      [sx + L * 0.02, y],
    ],
    '#3a1216',
  );
  seg(g, v, sx, deck, ex - L * 0.06, deck, rgba(m.main, 0.5), 0.012);
  // the show's own logo painted on the hull (from the show package – no logo, plain hull)
  if (logo) {
    const hd = y - deck - hh * 0.18;
    const lh = hd * 0.8;
    const lw = Math.min(L * 0.32, lh * logo.aspect);
    const lhh = lw / logo.aspect;
    const lx = ex - L * 0.3 - lw / 2;
    const ly = deck + (hd - lhh) / 2;
    g.save();
    g.globalAlpha = 0.9;
    g.drawImage(logo.img, v.X(lx), v.Y(ly), lw * v.ppm, lhh * v.ppm);
    g.restore();
  }
  // containers on deck, in bays
  const cw = L * 0.055;
  const chh = hh * 0.62;
  for (let b = 0; b < 12; b++) {
    const n = 2 + Math.floor(hash01(b * 17 + 3) * 3);
    for (let r = 0; r < n; r++) {
      const col = BOX[(b * 3 + r * 5) % BOX.length]!;
      box(g, v, m, sx + L * 0.16 + b * cw * 1.04, deck - r * chh, cw, chh * 0.96, col, r === n - 1, 0.6);
    }
  }
  // deckhouse at the stern with lit windows
  const dx = sx + L * 0.04;
  const dw = L * 0.09;
  const dh = hh * 3.6;
  const dg = g.createLinearGradient(v.X(dx), 0, v.X(dx + dw), 0);
  dg.addColorStop(0, '#c9ced8');
  dg.addColorStop(1, '#7e8696');
  poly(
    g,
    v,
    [
      [dx, deck],
      [dx + dw, deck],
      [dx + dw, deck - dh],
      [dx, deck - dh],
    ],
    rgba('#0f1522', 1),
  );
  g.globalAlpha = 0.5;
  poly(
    g,
    v,
    [
      [dx, deck],
      [dx + dw, deck],
      [dx + dw, deck - dh],
      [dx, deck - dh],
    ],
    dg,
  );
  g.globalAlpha = 1;
  for (let r = 0; r < 5; r++)
    for (let k = 0; k < 4; k++) {
      if (hash01(r * 11 + k * 7) < 0.25) continue;
      g.fillStyle = rgba('#ffe2a6', 0.85);
      g.fillRect(
        v.X(dx + dw * (0.12 + k * 0.21)),
        v.Y(deck - dh + dh * (0.12 + r * 0.17)),
        Math.max(1, dw * 0.12 * v.ppm),
        Math.max(1, dh * 0.07 * v.ppm),
      );
    }
  // bridge wings and mast with lights
  poly(
    g,
    v,
    [
      [dx - L * 0.01, deck - dh],
      [dx + dw + L * 0.01, deck - dh],
      [dx + dw + L * 0.01, deck - dh - hh * 0.25],
      [dx - L * 0.01, deck - dh - hh * 0.25],
    ],
    '#0f1522',
  );
  const mx = dx + dw * 0.5;
  const my = deck - dh - hh * 1.6;
  seg(g, v, mx, deck - dh, mx, my, '#18212f', 0.02);
  blit(g, 'dot', '#ffffff', v.X(mx), v.Y(my), v.ppm * 0.03, 1);
  blit(g, 'glow', '#ffffff', v.X(mx), v.Y(my), v.ppm * 0.15, 0.4);
  // dressed overall: strings of lights from the bow over the mast to the stern
  const bowX = ex + L * 0.01;
  const bowY = deck - hh * 0.3;
  string(g, v, m, t, mx, my, bowX, bowY, 30, hh * 0.6, 7, lamps, 0.05);
  string(g, v, m, t, mx, my, sx, deck - hh * 0.1, 8, hh * 0.3, 11, lamps, 0.05);
  // side light (green, starboard faces us when sailing right) and the stern light
  blit(g, 'glow', '#3cff8f', v.X(dx + dw + 0.03), v.Y(deck - dh + 0.05), v.ppm * 0.12, 0.5);
  blit(g, 'dot', '#7dffb4', v.X(dx + dw + 0.03), v.Y(deck - dh + 0.05), v.ppm * 0.025, 1);
  // the Christmas tree on the bow
  const tx = ex - L * 0.1;
  const th = hh * 3.4;
  const ty = deck;
  for (let k = 0; k < 4; k++) {
    const yT = ty - th * (0.2 + k * 0.2);
    const wT = th * 0.34 * (1 - k * 0.2);
    poly(
      g,
      v,
      [
        [tx - wT, yT + th * 0.08],
        [tx, yT - th * 0.3],
        [tx + wT, yT + th * 0.08],
      ],
      mix('#123c2a', '#000000', 0.2 + k * 0.05),
    );
  }
  seg(g, v, tx, ty, tx, ty - th * 0.22, '#2a1a10', 0.03);
  for (let i = 0; i < 26; i++) {
    const u = 0.12 + hash01(i * 5 + 1) * 0.8;
    const lx = tx + (hash01(i * 9 + 2) - 0.5) * 2 * th * 0.32 * u;
    const ly = ty - th * (0.95 - u * 0.85);
    const col = m.lights[i % m.lights.length]!;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.3 + i * 1.7);
    blit(g, 'glow', col, v.X(lx), v.Y(ly), v.ppm * 0.08, 0.3 * tw);
    blit(g, 'dot', col, v.X(lx), v.Y(ly), v.ppm * 0.022, tw);
  }
  drawStar(g, v.X(tx), v.Y(ty - th * 1.02), th * 0.1 * v.ppm, 1, m, t);
  lamps.push({ x: tx, y: ty - th * 0.5, col: m.main, r: 0.12, a: 0.8 });
}

// ---------------------------------------------------------------------------
// Look "images": photo layers for sky, skyline, cranes, stacks and the ship. Each falls back
// to its drawn version on its own when its picture is missing.
// ---------------------------------------------------------------------------

/** Sky with the far harbour on the horizon (its horizon line sits at 71 % of the picture). */
function skyPhoto(g: CanvasRenderingContext2D, v: View, t: number): boolean {
  if (!use(SKY)) return false;
  const hM = ((hz(v) - v.walls.y) / 0.71) * 1.03;
  panorama(g, v, SKY, hz(v) - hM * 0.71, hM, t * 0.01);
  return true;
}

/** The town and docks behind the quay (its own quay edge at the bottom of the picture). */
function skylinePhoto(g: CanvasRenderingContext2D, v: View, t: number): boolean {
  if (!use(SKYLINE)) return false;
  const hM = v.walls.h * 0.2;
  // a veil of night air in front, so it stays behind the cranes
  panorama(g, v, SKYLINE, hz(v) - hM * 0.97, hM, t * 0.02, 0.92);
  return true;
}

const STACKS = [STACK1, STACK2, STACK3];

function stacksPhoto(g: CanvasRenderingContext2D, v: View, x: number, w: number, key: number): boolean {
  const url = STACKS[key % STACKS.length]!;
  const img = use(url);
  if (!img) return false;
  const asp = img.naturalWidth / img.naturalHeight;
  const h = Math.min(w / asp, v.walls.h * 0.2);
  object(g, url, v.X(x + w / 2), v.Y(hz(v)), h * v.ppm, 1, key % 2 === 1, 'rgba(10,18,36,0.25)');
  return true;
}

function cranePhoto(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x: number,
  S: number,
  key: number,
  lamps: Lamp[],
): boolean {
  const img = use(CRANE);
  if (!img) return false;
  const h = S * 1.05;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  const flip = key % 3 === 1;
  const base = hz(v);
  // floodlight cone onto the quay
  const fx = x + (flip ? 1 : -1) * w * 0.12;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const cone = g.createLinearGradient(0, v.Y(base - h * 0.55), 0, v.Y(base));
  cone.addColorStop(0, rgba('#ffe2b0', 0.1));
  cone.addColorStop(1, rgba('#ffe2b0', 0));
  g.fillStyle = cone;
  g.beginPath();
  g.moveTo(v.X(fx), v.Y(base - h * 0.55));
  g.lineTo(v.X(fx - h * 0.2), v.Y(base));
  g.lineTo(v.X(fx + h * 0.2), v.Y(base));
  g.closePath();
  g.fill();
  g.restore();
  object(g, CRANE, v.X(x), v.Y(base), h * v.ppm, 1, flip, 'rgba(10,18,36,0.2)');
  // lights: red warning light on the A-frame, a string along the boom, the floodlight
  const X = (u: number) => x + (flip ? -1 : 1) * (u - 0.5) * w;
  const Y = (u: number) => base - (1 - u) * h;
  const b = Math.sin(t * 2 + key) > 0.5 ? 1 : 0.2;
  blit(g, 'glow', '#ff3b30', v.X(X(0.68)), v.Y(Y(0.05)), v.ppm * 0.2, 0.4 * b);
  blit(g, 'dot', '#ff5a4f', v.X(X(0.68)), v.Y(Y(0.05)), v.ppm * 0.035, b);
  string(g, v, m, t, X(0.03), Y(0.36), X(0.58), Y(0.36), 16, 0.02, key * 3 + 1, lamps, 0.04);
  blit(g, 'glow', '#ffe2b0', v.X(fx), v.Y(base - h * 0.55), v.ppm * 0.3, 0.5);
  lamps.push({ x: X(0.68), y: Y(0.05), col: '#ff3b30', r: 0.05, a: 0.6 * b });
  lamps.push({ x: fx, y: base - h * 0.55, col: '#ffe2b0', r: 0.1, a: 0.8 });
  return true;
}

// the ship picture: 2115 × 651 px, measured in its own pixels
const SH = {
  w: 2115,
  h: 651,
  hullTop: 500,
  hullBottom: 625,
  logoX: 1300,
  tree: { x: 1910, top: 240, bottom: 445 },
  mast: { x: 285, y: 30 },
  bow: { x: 2080, y: 440 },
  stern: { x: 10, y: 440 },
};

function shipPhoto(
  g: CanvasRenderingContext2D,
  v: View,
  m: Mood,
  t: number,
  x: number,
  lamps: Lamp[],
  logo: BrandTexts['logo'],
  front: boolean,
): boolean {
  const img = use(SHIP);
  if (!img) return false;
  const H = v.walls.h;
  const L = Math.min(H * 1.15, 7.5) * 1.1;
  const k = L / SH.w;
  const hM = SH.h * k;
  const bob = Math.sin(t * 0.7) * H * 0.002;
  const wl = hz(v) + H * 0.16 + bob;
  const sx = x - L / 2;
  const top = wl - hM + H * 0.006;
  const X = (px: number) => sx + px * k;
  const Y = (py: number) => top + py * k;
  if (front) {
    // wake behind (it sails to the right)
    for (let i = 0; i < 18; i++) {
      const u = i / 18;
      const wx = sx - u * L * 0.45;
      const a = (1 - u) * 0.35 * (0.6 + 0.4 * Math.sin(t * 2 + i));
      g.fillStyle = rgba(m.snow, a * 0.5);
      g.fillRect(v.X(wx), v.Y(wl + 0.01 + u * 0.03), Math.max(1, 0.25 * v.ppm), Math.max(1, 0.012 * v.ppm));
    }
  }
  object(g, SHIP, v.X(x), v.Y(top + hM), hM * v.ppm, 1, false, 'rgba(8,14,30,0.12)');
  // the show's logo painted on the hull (from the show package; no logo: plain hull)
  if (logo) {
    const hd = (SH.hullBottom - SH.hullTop) * k;
    const lh = hd * 0.86;
    const lw = Math.min(L * 0.34, lh * logo.aspect);
    const lhh = lw / logo.aspect;
    g.save();
    g.globalAlpha = 0.92;
    g.drawImage(logo.img, v.X(X(SH.logoX) - lw / 2), v.Y(Y((SH.hullTop + SH.hullBottom) / 2) - lhh / 2), lw * v.ppm, lhh * v.ppm);
    g.restore();
  }
  // dressed overall: strings of lights from the mast to the bow and the stern
  string(g, v, m, t, X(SH.mast.x), Y(SH.mast.y), X(SH.bow.x), Y(SH.bow.y), 40, H * 0.03, 7, lamps, 0.04);
  string(g, v, m, t, X(SH.mast.x), Y(SH.mast.y), X(SH.stern.x), Y(SH.stern.y), 10, H * 0.01, 11, lamps, 0.04);
  // lights on the Christmas tree at the bow, a star on top
  const { x: tx, top: tt, bottom: tb } = SH.tree;
  for (let i = 0; i < 24; i++) {
    const u = 0.1 + hash01(i * 5 + 1) * 0.85;
    const lx = X(tx + (hash01(i * 9 + 2) - 0.5) * 2 * 75 * u);
    const ly = Y(tt + (tb - tt) * u);
    const col = m.lights[i % m.lights.length]!;
    const tw = 0.55 + 0.45 * Math.sin(t * 2.3 + i * 1.7);
    blit(g, 'glow', col, v.X(lx), v.Y(ly), v.ppm * 0.07, 0.3 * tw);
    blit(g, 'dot', col, v.X(lx), v.Y(ly), v.ppm * 0.018, tw);
  }
  drawStar(g, v.X(X(tx)), v.Y(Y(tt) - 0.03), (tb - tt) * k * 0.09 * v.ppm, 1, m, t);
  lamps.push({ x: X(tx), y: Y((tt + tb) / 2), col: m.main, r: 0.12, a: 0.8 });
  // bridge windows and the green side light
  blit(g, 'glow', '#ffd9a0', v.X(X(330)), v.Y(Y(195)), v.ppm * 0.25, 0.25);
  blit(g, 'dot', '#7dffb4', v.X(X(372)), v.Y(Y(180)), v.ppm * 0.025, 1);
  blit(g, 'glow', '#3cff8f', v.X(X(372)), v.Y(Y(180)), v.ppm * 0.12, 0.5);
  return true;
}

// ---------------------------------------------------------------------------
// Water: dark, a few ripples, every light mirrored as a trembling streak
// ---------------------------------------------------------------------------

function water(g: CanvasRenderingContext2D, v: View, m: Mood, t: number, lamps: Lamp[]): void {
  const y0 = hz(v) + v.walls.h * 0.035;
  const yb = v.walls.y + v.walls.h;
  const gr = g.createLinearGradient(0, v.Y(y0), 0, v.Y(yb));
  gr.addColorStop(0, mix(m.bgBottom, '#0c1a30', 0.6));
  gr.addColorStop(1, '#02040a');
  g.fillStyle = gr;
  g.fillRect(0, v.Y(y0), v.r.w * v.ppm, (yb - y0) * v.ppm + 2);
  g.globalCompositeOperation = 'lighter';
  for (const L of lamps) {
    if (L.y > y0) continue;
    const depth = (y0 - L.y) * 0.9;
    const n = 7;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const yy = y0 + depth * u * 1.1;
      if (yy > yb) break;
      const wob = Math.sin(t * 1.6 + L.x * 3.7 + k * 1.9) * 0.04 * (1 + u * 2);
      const len = (0.05 + u * 0.12) * (1 + L.r * 4);
      const a = L.a * 0.28 * (1 - u) * (0.6 + 0.4 * Math.sin(t * 3 + k * 2.3 + L.x));
      if (a < 0.01) continue;
      g.fillStyle = rgba(L.col, a);
      g.fillRect(v.X(L.x + wob - len / 2), v.Y(yy), len * v.ppm, Math.max(1, 0.018 * v.ppm));
    }
  }
  g.globalCompositeOperation = 'source-over';
  // fine ripples catching the sky
  g.strokeStyle = rgba(m.snow, 0.06);
  g.lineWidth = Math.max(1, 0.008 * v.ppm);
  for (let i = 0; i < 26; i++) {
    const yy = y0 + ((i + 0.5) / 26) * (yb - y0);
    const off = mod(t * 0.15 + i * 0.37, 1);
    for (let k = 0; k < 6; k++) {
      const xx = v.r.x + ((k + off + hash01(i * 7 + k)) / 6) * v.r.w;
      g.beginPath();
      g.moveTo(v.X(xx), v.Y(yy));
      g.lineTo(v.X(xx + 0.2 + 0.3 * hash01(i + k * 3)), v.Y(yy));
      g.stroke();
    }
  }
}

/** The moon over the harbour, high on the main wall, with a soft halo. */
function moon(g: CanvasRenderingContext2D, v: View, m: Mood): void {
  const x = v.main.x + v.main.w * 0.86;
  const y = v.main.y + v.main.h * 0.1;
  if (x < v.r.x - 2 || x > v.r.x + v.r.w + 2) return;
  const r = v.main.h * 0.045;
  if (use(MOON)) {
    // the photo moon (look "images"), added as light, with a soft halo
    const mr = r * 1.05 * v.ppm;
    g.globalCompositeOperation = 'lighter';
    blit(g, 'glow', m.hi, v.X(x), v.Y(y), mr * 5, 0.14);
    object(g, MOON, v.X(x), v.Y(y) + mr / 0.7, (mr * 2) / 0.7, 1);
    g.globalCompositeOperation = 'source-over';
    return;
  }
  blit(g, 'glow', m.hi, v.X(x), v.Y(y), r * 9 * v.ppm, 0.12);
  const gr = g.createRadialGradient(v.X(x - r * 0.3), v.Y(y - r * 0.3), 0, v.X(x), v.Y(y), r * v.ppm);
  gr.addColorStop(0, '#fffaf0');
  gr.addColorStop(1, '#d9dde8');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(v.X(x), v.Y(y), r * v.ppm, 0, TAU);
  g.fill();
  // soft craters
  g.fillStyle = 'rgba(150,160,185,0.25)';
  for (const [dx, dy, rr] of [
    [-0.3, -0.1, 0.22],
    [0.25, 0.3, 0.16],
    [0.1, -0.4, 0.12],
  ] as const) {
    g.beginPath();
    g.arc(v.X(x + dx * r), v.Y(y + dy * r), rr * r * v.ppm, 0, TAU);
    g.fill();
  }
}

export const harborNight: SceneModule = canvasScene('harborNight', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'water');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  // sky: deep blue, lighter towards the hazy horizon
  const sky = g.createLinearGradient(0, v.Y(v.walls.y), 0, v.Y(hz(v)));
  sky.addColorStop(0, m.bgTop);
  sky.addColorStop(0.7, mix(m.bgBottom, '#0d1a33', 0.5));
  sky.addColorStop(1, mix(m.bgBottom, '#22304d', 0.55));
  g.fillStyle = sky;
  g.fillRect(0, 0, s.w, s.h);
  const photoSky = skyPhoto(g, v, t);
  stars(g, s, v, m, t, photoSky ? 0.35 : 0.7, 0.4);
  moon(g, v, m);
  if (!skylinePhoto(g, v, t)) skyline(g, v, m, t);
  const lamps: Lamp[] = [];
  // the quay, stretch by stretch round the room: a crane or container stacks
  const ring = v.wrap ? Math.max(1, Math.round(v.wrap.w / CELL)) : 0;
  const cw = v.wrap ? v.wrap.w / ring : CELL;
  const S = v.walls.h * 0.55;
  const c0 = Math.floor(v.r.x / cw) - 3;
  const c1 = Math.ceil((v.r.x + v.r.w) / cw) + 2;
  // stacks behind first, the cranes over them
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c + 100000;
    if (hash01(v.seed * 3 + key * 7919) >= 0.45 && !stacksPhoto(g, v, c * cw + cw * 0.05, cw * 0.9, key))
      stacks(g, v, m, c * cw + cw * 0.05, cw * 0.9, key);
  }
  for (let c = c0; c <= c1; c++) {
    const key = ring ? mod(c, ring) : c + 100000;
    const h = (n: number) => hash01(v.seed * 3 + key * 7919 + n * 31);
    if (hash01(v.seed * 3 + key * 7919) < 0.45) {
      const cs = S * (0.9 + 0.2 * h(2));
      if (!cranePhoto(g, v, m, t, c * cw + cw * 0.55, cs, key, lamps))
        crane(g, v, m, t, c * cw + cw * 0.55, cs, key, false, lamps);
    }
  }
  quay(g, v, m, t, lamps);
  // the ship sails all the way round (or across) in about 100 s
  const span = v.wrap ? v.wrap.w : v.walls.w + 14;
  const sx = v.wrap
    ? v.wrap.x + mod(v.main.x - 3 - v.wrap.x + t * (span / 100), span)
    : v.walls.x - 7 + mod(t * (span / 100), span);
  const logo = brandOf(s).logo;
  const photoShip = !!use(SHIP);
  for (const x of v.xs(sx, 7))
    if (!photoShip || !shipPhoto(g, v, m, t, x, lamps, logo, false)) ship(g, v, m, t, x, lamps, logo);
  water(g, v, m, t, lamps);
  // the ship sits in front of the water's surface: drawn again over its reflections
  for (const x of v.xs(sx, 7))
    if (!photoShip || !shipPhoto(g, v, m, t, x, [], logo, true)) ship(g, v, m, t, x, [], logo);
  snow(g, s, v, t, snowOf(s, m, 0.6));
});
