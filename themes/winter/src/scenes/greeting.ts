/**
 * The greeting: a golden ribbon sweeps in and frames the show's own texts and logo (private
 * branding of the show – never part of the theme). Without branding a neutral greeting is shown.
 * Side walls: ribbons of light flowing out of it, floor: a carpet of light towards the wall.
 */
import type { DrawState, SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, TAU } from '@spectrastage/engine';
import {
  background,
  blit,
  clamp01,
  easeOut,
  fitFont,
  mod,
  mood,
  rgba,
  SANS,
  SERIF,
  smooth,
  snow,
  snowOf,
  speedOf,
  stars,
  str,
  view,
  type BrandTexts,
  type Mood,
  type View,
} from '../kit.ts';
import { ceilingPart, floorPart } from './parts.ts';
import { drawStar } from './tree.ts';

const FALLBACK: Record<string, [string, string]> = {
  de: ['Frohe Weihnachten', 'und ein gutes neues Jahr'],
  en: ['Merry Christmas', 'and a happy New Year'],
};

/** The show's branding with a neutral greeting where nothing was entered. */
export function brandOf(s: DrawState): BrandTexts {
  const b = s.brand;
  const fb = FALLBACK[str(s, 'lang', 'de')] ?? FALLBACK.de!;
  const title = b?.title().trim() ?? '';
  const subtitle = b?.subtitle().trim() ?? '';
  const useBrand = str(s, 'texts', 'brand') === 'brand';
  return {
    title: (useBrand && title) || fb[0],
    subtitle: useBrand ? subtitle || (title ? '' : fb[1]) : fb[1],
    footer: (useBrand && b?.footer().trim()) || '',
    logo: useBrand && str(s, 'logo', 'show') === 'show' ? (b?.logo() ?? null) : null,
  };
}

/**
 * Title, subtitle, footer and logo centred at (cx, cy) in px within width maxW; `p` 0..1 reveals
 * them one after another, `a` fades everything. The title gets a light sweeping over it.
 */
export function drawBrandBlock(
  g: CanvasRenderingContext2D,
  b: BrandTexts,
  m: Mood,
  cx: number,
  cy: number,
  unit: number,
  maxW: number,
  p: number,
  a: number,
  t: number,
  emblem = true,
): void {
  if (a <= 0.01) return;
  const step = (k: number) => smooth(k * 0.22, k * 0.22 + 0.35, p) * a;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // the logo (or a star) on top
  const lh = unit * 0.2;
  let y = cy - unit * 0.2;
  const la = step(0);
  if (!emblem) y -= unit * 0.04;
  else if (b.logo) {
    const lw = Math.min(maxW * 0.5, lh * b.logo.aspect);
    const h = lw / b.logo.aspect;
    const sc = 0.92 + 0.08 * easeOut(la);
    blit(g, 'glow', m.main, cx, y - unit * 0.06, lw * 0.9, 0.35 * la);
    g.globalAlpha = la;
    g.drawImage(b.logo.img, cx - (lw * sc) / 2, y - unit * 0.06 - (h * sc) / 2, lw * sc, h * sc);
    g.globalAlpha = 1;
    y += unit * 0.07;
  } else {
    drawStar(g, cx, y - unit * 0.04, unit * 0.055, la, m, t);
    y += unit * 0.04;
  }
  // title
  const ta = step(1);
  const titlePx = fitFont(g, b.title, (px) => `italic 500 ${px}px ${SERIF}`, unit * 0.13, maxW);
  y += unit * 0.12;
  g.font = `italic 500 ${titlePx}px ${SERIF}`;
  const tw = g.measureText(b.title).width;
  const sweep = mod(t * 0.18, 1.6) - 0.3;
  const grad = g.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0);
  const sw = clamp01(sweep);
  grad.addColorStop(0, rgba(m.main, ta));
  grad.addColorStop(Math.max(0, sw - 0.12), rgba(m.main, ta));
  grad.addColorStop(sw, rgba(m.hi, ta));
  grad.addColorStop(Math.min(1, sw + 0.12), rgba(m.main, ta));
  grad.addColorStop(1, rgba(m.main, ta));
  g.fillStyle = rgba(m.main, 0.18 * ta);
  g.fillText(b.title, cx, y + titlePx * 0.03);
  g.fillStyle = grad;
  g.fillText(b.title, cx, y);
  // a fine line under it, growing from the middle
  y += titlePx * 0.62;
  const la2 = step(1.5);
  const half = Math.min(tw, maxW) * 0.42 * easeOut(la2);
  const lg = g.createLinearGradient(cx - half, 0, cx + half, 0);
  lg.addColorStop(0, rgba(m.main, 0));
  lg.addColorStop(0.5, rgba(m.hi, la2));
  lg.addColorStop(1, rgba(m.main, 0));
  g.strokeStyle = lg;
  g.lineWidth = Math.max(1, unit * 0.004);
  g.beginPath();
  g.moveTo(cx - half, y);
  g.lineTo(cx + half, y);
  g.stroke();
  if (half > 2) blit(g, 'star', m.hi, cx, y, unit * 0.025, la2 * (0.6 + 0.4 * Math.sin(t * 2)));
  // subtitle
  if (b.subtitle) {
    const sa = step(2);
    const subPx = fitFont(g, b.subtitle, (px) => `400 ${px}px ${SERIF}`, unit * 0.058, maxW);
    y += subPx * 1.15;
    g.font = `400 ${subPx}px ${SERIF}`;
    g.fillStyle = rgba(m.hi, 0.92 * sa);
    g.fillText(b.subtitle, cx, y);
    y += subPx * 0.5;
  }
  // footer in small spaced capitals
  if (b.footer) {
    const fa = step(3);
    const txt = b.footer.toUpperCase();
    const fPx = fitFont(g, txt, (px) => `500 ${px}px ${SANS}`, unit * 0.028, maxW * 0.8);
    y += fPx * 2.2;
    g.font = `500 ${fPx}px ${SANS}`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
      `${(fPx * 0.3).toFixed(1)}px`;
    g.fillStyle = rgba(m.main, 0.85 * fa);
    g.fillText(txt, cx, y);
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  }
}

/** Point on a cubic bezier. */
function bez(p: [number, number][], u: number): [number, number] {
  const k = 1 - u;
  const [a, b, c, d] = p as [[number, number], [number, number], [number, number], [number, number]];
  return [
    k * k * k * a[0] + 3 * k * k * u * b[0] + 3 * k * u * u * c[0] + u * u * u * d[0],
    k * k * k * a[1] + 3 * k * k * u * b[1] + 3 * k * u * u * c[1] + u * u * u * d[1],
  ];
}

/**
 * A golden frame of four flourishes around the text: they sweep in from both edges of the main
 * wall and meet above and below the middle (a small star where they meet), `p` 0..1 draws them.
 */
function ribbon(g: CanvasRenderingContext2D, v: View, m: Mood, p: number, a: number, t: number): void {
  if (p <= 0 || a <= 0) return;
  const M = v.main;
  const cx = M.x + M.w / 2;
  const cy = M.y + M.h * 0.5;
  const W = Math.min(M.w * 0.5, M.h * 0.8);
  const H = M.h * 0.36;
  const curves: [number, number][][] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      curves.push([
        [cx + sx * M.w * 0.5, cy + sy * H * 0.15],
        [cx + sx * W * 0.95, cy + sy * H * 1.05],
        [cx + sx * W * 0.35, cy + sy * H * 0.75],
        [cx + sx * W * 0.04, cy + sy * H * (0.9 + 0.03 * Math.sin(t * 0.6))],
      ]);
  const n = 60;
  const k = Math.max(1, Math.floor(n * clamp01(p)));
  for (const [lw, al] of [
    [0.02, 0.07],
    [0.008, 0.25],
    [0.0025, 0.95],
  ] as const) {
    g.strokeStyle = rgba(m.main, al * a);
    g.lineWidth = Math.max(1, v.ppm * lw);
    g.lineCap = 'round';
    for (const c of curves) {
      g.beginPath();
      for (let i = 0; i <= k; i++) {
        const [x, y] = bez(c, i / n);
        if (i) g.lineTo(v.X(x), v.Y(y));
        else g.moveTo(v.X(x), v.Y(y));
      }
      g.stroke();
    }
  }
  for (const c of curves) {
    const [hx, hy] = bez(c, k / n);
    if (p < 1) blit(g, 'dot', m.hi, v.X(hx), v.Y(hy), v.ppm * 0.08, a);
  }
  if (p >= 1)
    for (const sy of [-1, 1])
      blit(
        g,
        'star',
        m.hi,
        v.X(cx),
        v.Y(cy + sy * H * 0.9),
        v.ppm * 0.18,
        a * (0.7 + 0.3 * Math.sin(t * 2 + sy)),
      );
}

const LOOP = 34;

export const greeting: SceneModule = canvasScene('greeting', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'carpet');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  stars(g, s, v, m, t, 0.7, 0.5);
  const lt = mod(f.time, LOOP);
  const fade = smooth(0, 1, lt) * (1 - smooth(LOOP - 4, LOOP - 1, lt));
  // ribbons of light flow from the greeting along the walls
  g.globalCompositeOperation = 'lighter';
  const cx = v.main.x + v.main.w / 2;
  for (let k = 0; k < (v.role === 'main' ? 0 : 3); k++) {
    const yb = v.walls.y + v.walls.h * (0.35 + k * 0.15);
    const P = v.wrap ? v.wrap.w : 40;
    g.strokeStyle = rgba(m.main, 0.12 + 0.05 * k);
    g.lineWidth = Math.max(1, v.ppm * 0.006);
    g.beginPath();
    const step = Math.max(3, s.w / 150);
    for (let px = 0; px <= s.w + step; px += step) {
      const x = v.r.x + px / v.ppm;
      let d = Math.abs(x - cx);
      if (v.wrap) d = Math.min(d, v.wrap.w - d);
      const y =
        yb + v.walls.h * 0.05 * Math.sin((TAU * (3 + k) * x) / P + t * 0.3 + k) * smooth(0, v.main.w, d);
      if (px) g.lineTo(px, v.Y(y));
      else g.moveTo(px, v.Y(y));
    }
    g.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const h = (n: number) => hash01(v.seed + i * 977 + n * 31);
    const half = v.wrap ? v.wrap.w / 2 : v.walls.w / 2;
    const d = mod(t * (0.3 + h(1) * 0.4) + h(2) * half, half);
    const sd = h(3) < 0.5 ? -1 : 1;
    for (const x of v.xs(cx + sd * d, 0.3)) {
      const y = v.walls.y + v.walls.h * (0.25 + h(4) * 0.5);
      blit(
        g,
        'dot',
        m.lights[i % m.lights.length]!,
        v.X(x),
        v.Y(y),
        v.ppm * 0.04,
        0.6 * smooth(v.main.w * 0.4, v.main.w * 0.6, d),
      );
    }
  }
  g.globalCompositeOperation = 'source-over';
  if (v.role === 'main') {
    ribbon(g, v, m, easeOut(clamp01((lt - 0.5) / 4)), fade, t);
    const b = brandOf(s);
    const unit = Math.min(v.main.h, v.main.w * 0.8) * v.ppm;
    drawBrandBlock(
      g,
      b,
      m,
      v.X(cx),
      v.Y(v.main.y + v.main.h * 0.48),
      unit,
      v.main.w * v.ppm * 0.78,
      clamp01((lt - 2.5) / 6),
      fade,
      t,
    );
  }
  snow(g, s, v, t, { ...snowOf(s, m, 0.45), near: false });
});
