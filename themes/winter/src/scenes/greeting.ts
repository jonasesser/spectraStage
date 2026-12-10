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
  light,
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
import { sized, use } from '../images.ts';
import DECO_CORNER from '../../assets/card/deco_corner.webp';
import DECO_DIVIDER from '../../assets/card/deco_divider.webp';
import BAROQUE_CORNER from '../../assets/card/baroque_corner.webp';
import BAROQUE_DIVIDER from '../../assets/card/baroque_divider.webp';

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
): { top: number; bottom: number } {
  if (a <= 0.01) return { top: cy, bottom: cy };
  const step = (k: number) => smooth(k * 0.22, k * 0.22 + 0.35, p) * a;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // the logo (or a star) on top
  const lh = unit * 0.2;
  let y = cy - unit * 0.2;
  let top = y - unit * 0.06;
  const la = step(0);
  if (!emblem) y -= unit * 0.04;
  else if (b.logo) {
    const lw = Math.min(maxW * 0.5, lh * b.logo.aspect);
    const h = lw / b.logo.aspect;
    const sc = 0.92 + 0.08 * easeOut(la);
    top = y - unit * 0.06 - h / 2;
    blit(g, 'glow', m.main, cx, y - unit * 0.06, lw * 0.9, 0.35 * la);
    g.globalAlpha = la;
    g.drawImage(b.logo.img, cx - (lw * sc) / 2, y - unit * 0.06 - (h * sc) / 2, lw * sc, h * sc);
    g.globalAlpha = 1;
    y += unit * 0.07;
  } else {
    drawStar(g, cx, y - unit * 0.04, unit * 0.055, la, m, t);
    top = y - unit * 0.1;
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
    y += fPx * 0.5;
  }
  return { top, bottom: y };
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Where the brand block would reach (top / bottom px) – measured without drawing anything. */
export function measureBrandBlock(b: BrandTexts, m: Mood, cy: number, unit: number, maxW: number) {
  if (!measureCtx) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    measureCtx = c.getContext('2d')!;
  }
  return drawBrandBlock(measureCtx, b, m, -1e5, cy, unit, maxW, 1, 1, 0);
}

/**
 * The card's golden frame, drawn with the proportions of a fine printed card (never stretched to
 * the wall): a double line with inward-curved corners, small flourishes in every corner and a
 * star on the top and bottom line. It is drawn in from the middle of the top line to both sides
 * (`p` 0..1), a point of light running ahead of it.
 */
function frame(
  g: CanvasRenderingContext2D,
  m: Mood,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u: number,
  p: number,
  a: number,
  t: number,
): void {
  if (p <= 0 || a <= 0.01) return;
  const W = x1 - x0;
  const H = y1 - y0;
  const cx = (x0 + x1) / 2;
  const cr = Math.min(W, H) * 0.075;
  // one half of a frame line: from the top middle round the corners to the bottom middle
  const half = (inset: number, side: 1 | -1): [number, number][] => {
    const L = x0 + inset;
    const R = x1 - inset;
    const T = y0 + inset;
    const B = y1 - inset;
    const r = Math.max(2, cr - inset * 0.6);
    const ex = side > 0 ? R : L;
    const pts: [number, number][] = [];
    const seg = (ax: number, ay: number, bx: number, by: number, n: number) => {
      for (let i = 1; i <= n; i++) pts.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
    };
    // inward (concave) quarter circle at a corner, centred on the corner itself
    const corner = (ccx: number, ccy: number, a0: number, a1: number) => {
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const an = a0 + ((a1 - a0) * i) / n;
        pts.push([ccx + Math.cos(an) * r, ccy + Math.sin(an) * r]);
      }
    };
    pts.push([cx, T]);
    seg(cx, T, ex - side * r, T, 40);
    if (side > 0) corner(R, T, Math.PI, Math.PI / 2);
    else corner(L, T, 0, Math.PI / 2);
    seg(ex, T + r, ex, B - r, 40);
    if (side > 0) corner(R, B, -Math.PI / 2, -Math.PI);
    else corner(L, B, -Math.PI / 2, 0);
    seg(ex - side * r, B, cx, B, 40);
    return pts;
  };
  const lenOf = (pts: [number, number][]) => {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    return L;
  };
  const gold = g.createLinearGradient(x0, y0, x1, y1);
  gold.addColorStop(0, rgba(m.deep, a));
  gold.addColorStop(0.3, rgba(m.main, a));
  gold.addColorStop(0.5, rgba(m.hi, a));
  gold.addColorStop(0.7, rgba(m.main, a));
  gold.addColorStop(1, rgba(m.deep, a));
  const pe = easeOut(clamp01(p));
  const heads: [number, number][] = [];
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [inset, lw, al] of [
    [0, u * 0.0032, 1],
    [u * 0.022, u * 0.0014, 0.55],
  ] as const) {
    for (const side of [1, -1] as const) {
      const pts = half(inset, side);
      const L = lenOf(pts);
      g.setLineDash([L * pe, L * 2]);
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      // the line with a soft (gaussian) glow of its own light
      g.shadowColor = rgba(m.main, 0.55 * a * al);
      g.shadowBlur = u * 0.012;
      g.strokeStyle = gold;
      g.globalAlpha = al;
      g.lineWidth = lw;
      g.stroke();
      g.globalAlpha = 1;
      g.shadowBlur = 0;
      g.shadowColor = 'transparent';
      if (inset === 0 && pe < 1) {
        let acc = 0;
        for (let i = 1; i < pts.length; i++) {
          acc += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
          if (acc >= L * pe) {
            heads.push(pts[i]!);
            break;
          }
        }
      }
    }
  }
  g.setLineDash([]);
  g.globalCompositeOperation = 'lighter';
  for (const [hx, hy] of heads) light(g, m.hi, hx, hy, u * 0.006, a, 1.5);
  g.globalCompositeOperation = 'source-over';
  // flourishes in the corners (mirrored), once the line has passed them
  const fa = a * smooth(0.55, 0.85, p);
  if (fa > 0.01)
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        g.save();
        g.translate(sx > 0 ? x1 : x0, sy > 0 ? y1 : y0);
        g.scale(-sx, -sy);
        // a pair of curls growing from the corner along both edges, and a small diamond
        const k = cr;
        g.strokeStyle = gold;
        g.globalAlpha = fa;
        g.lineWidth = u * 0.0015;
        g.shadowColor = rgba(m.main, 0.5 * fa);
        g.shadowBlur = u * 0.008;
        for (const flip of [false, true]) {
          g.save();
          if (flip) {
            g.rotate(Math.PI / 2);
            g.scale(1, -1);
          }
          g.beginPath();
          g.moveTo(k * 1.25, k * 0.42);
          g.bezierCurveTo(k * 1.9, k * 0.42, k * 2.5, k * 0.3, k * 2.9, k * 0.62);
          g.bezierCurveTo(k * 3.15, k * 0.85, k * 2.95, k * 1.12, k * 2.7, k * 1.0);
          g.bezierCurveTo(k * 2.5, k * 0.9, k * 2.6, k * 0.7, k * 2.78, k * 0.76);
          g.stroke();
          // a second, smaller leaf curl
          g.beginPath();
          g.moveTo(k * 1.9, k * 0.44);
          g.bezierCurveTo(k * 2.05, k * 0.75, k * 1.8, k * 0.98, k * 1.6, k * 0.86);
          g.bezierCurveTo(k * 1.48, k * 0.78, k * 1.58, k * 0.64, k * 1.7, k * 0.7);
          g.stroke();
          g.restore();
        }
        // a small jewel in the curved-in corner
        const jx = k * 0.36;
        const jr = k * 0.13;
        g.beginPath();
        g.moveTo(jx, jx - jr);
        g.lineTo(jx + jr, jx);
        g.lineTo(jx, jx + jr);
        g.lineTo(jx - jr, jx);
        g.closePath();
        const jg = g.createLinearGradient(jx - jr, jx - jr, jx + jr, jx + jr);
        jg.addColorStop(0, rgba(m.hi, fa));
        jg.addColorStop(0.5, rgba(m.main, fa));
        jg.addColorStop(1, rgba(m.deep, fa));
        g.fillStyle = jg;
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        g.fill();
        g.globalAlpha = 1;
        g.restore();
      }
  // a star where the frame began (top) and where it closes (bottom)
  const sa = a * smooth(0.85, 1, p);
  if (sa > 0.01) {
    g.globalCompositeOperation = 'lighter';
    for (const [yy, ph] of [
      [y0, 0],
      [y1, 1.7],
    ] as const) {
      const tw = 0.75 + 0.25 * Math.sin(t * 1.7 + ph);
      blit(g, 'star', m.hi, cx, yy, u * 0.05, sa * 0.8 * tw, Math.PI / 4 + t * 0.05);
      light(g, m.hi, cx, yy, u * 0.005, sa * tw, 1.2);
    }
    g.globalCompositeOperation = 'source-over';
  }
}

/** Look "images": gold ornaments for the card (art deco and baroque), corners and centre pieces. */
const CARD_ART = {
  deco: { corner: DECO_CORNER, divider: DECO_DIVIDER, divLine: 132 / 222 },
  baroque: { corner: BAROQUE_CORNER, divider: BAROQUE_DIVIDER, divLine: 220 / 322 },
} as const;
/** Where the gold line runs in a corner picture (share of its size from the outer edge). */
const CORNER_LINE = 0.052;

/**
 * The card frame from the ornament pictures: four corners (one picture, mirrored), a centre
 * piece on the top and bottom line and gold lines joining them, drawn in from the middle like
 * the drawn frame. False when a picture is missing (then the drawn frame is used).
 */
function photoFrame(
  g: CanvasRenderingContext2D,
  m: Mood,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u: number,
  p: number,
  a: number,
  t: number,
  style: keyof typeof CARD_ART,
): boolean {
  const art = CARD_ART[style];
  const ci = use(art.corner);
  const di = use(art.divider);
  if (!ci || !di) return false;
  if (p <= 0 || a <= 0.01) return true;
  const W = x1 - x0;
  const H = y1 - y0;
  const cx = (x0 + x1) / 2;
  const cs = Math.min(W, H) * 0.46;
  const lw = Math.max(1.5, cs * 0.0048);
  const dw = Math.min(W * 0.46, u * 0.75);
  const dh = (dw * di.naturalHeight) / di.naturalWidth;
  const pe = easeOut(clamp01(p / 0.75));
  const gold = g.createLinearGradient(x0, y0, x1, y1);
  gold.addColorStop(0, rgba(m.deep, a));
  gold.addColorStop(0.3, rgba(m.main, a));
  gold.addColorStop(0.5, rgba(m.hi, a));
  gold.addColorStop(0.7, rgba(m.main, a));
  gold.addColorStop(1, rgba(m.deep, a));
  // centre pieces first (they open the card), slightly growing into place
  const da = a * smooth(0, 0.25, p);
  const dsc = 0.9 + 0.1 * easeOut(clamp01(p / 0.3));
  const dimg = sized(art.divider, dh * dsc);
  for (const [yy, flip] of [
    [y0, 1],
    [y1, -1],
  ] as const) {
    g.save();
    g.globalAlpha = da;
    g.translate(cx, yy);
    g.scale(dsc, flip * dsc);
    g.drawImage(dimg, -dw / 2, -dh * art.divLine, dw, dh);
    g.restore();
  }
  // gold lines running from the centre pieces out round to the corners
  g.save();
  g.strokeStyle = gold;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.shadowColor = rgba(m.main, 0.45 * a);
  g.shadowBlur = u * 0.008;
  const inX = cs * (1 - CORNER_LINE);
  const heads: [number, number][] = [];
  for (const sd of [-1, 1]) {
    const xs = cx + (sd * dw * 0.47);
    const xe = sd > 0 ? x1 - inX : x0 + inX;
    for (const yy of [y0, y1]) {
      const xh = xs + (xe - xs) * pe;
      g.beginPath();
      g.moveTo(xs, yy);
      g.lineTo(xh, yy);
      g.stroke();
      if (pe < 1) heads.push([xh, yy]);
    }
    // the sides grow from their middle once the corners are reached
    const sp = easeOut(clamp01((p - 0.55) / 0.35));
    if (sp > 0) {
      const xx = sd > 0 ? x1 : x0;
      const ym = (y0 + y1) / 2;
      const half = (H / 2 - inX) * sp;
      if (half > 0) {
        g.beginPath();
        g.moveTo(xx, ym - half);
        g.lineTo(xx, ym + half);
        g.stroke();
      }
    }
  }
  g.restore();
  g.globalCompositeOperation = 'lighter';
  for (const [hx, hy] of heads) light(g, m.hi, hx, hy, u * 0.006, a, 1.5);
  g.globalCompositeOperation = 'source-over';
  // the corners, appearing as the lines arrive
  const ca = a * smooth(0.5, 0.8, p);
  if (ca > 0.01) {
    const cimg = sized(art.corner, cs);
    const off = cs * CORNER_LINE;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        g.save();
        g.globalAlpha = ca;
        g.translate(sx > 0 ? x1 : x0, sy > 0 ? y1 : y0);
        g.scale(-sx, -sy);
        g.drawImage(cimg, -off, -off, (cs * ci.naturalWidth) / ci.naturalHeight, cs);
        g.restore();
      }
  }
  // a glint now and then on the centre pieces
  const sa = a * smooth(0.85, 1, p);
  if (sa > 0.01) {
    g.globalCompositeOperation = 'lighter';
    for (const [yy, ph] of [
      [y0, 0],
      [y1, 1.7],
    ] as const) {
      const tw = Math.pow(Math.max(0, Math.sin(t * 0.8 + ph)), 6);
      blit(g, 'star', m.hi, cx + dw * 0.04, yy - dh * 0.1, u * 0.045, sa * 0.7 * tw, Math.PI / 4);
    }
    g.globalCompositeOperation = 'source-over';
  }
  return true;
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
    const b = brandOf(s);
    // the card keeps its proportions on any wall: sized by the wall's height (or its width
    // on a narrow wall), centred – the text block decides the frame, never the wall's shape
    const Mh = v.main.h * v.ppm;
    const Mw = v.main.w * v.ppm;
    const unit = Math.min(Mh * 0.78, Mw * 0.6);
    const maxW = unit * 1.3;
    const X = v.X(cx);
    const midY = v.Y(v.main.y + v.main.h * 0.5);
    // centre the block: measure where it reaches, then shift it
    const ext = measureBrandBlock(b, m, midY, unit, maxW);
    const cy = midY - (ext.top + ext.bottom) / 2 + midY;
    const top = ext.top + (cy - midY);
    const bot = ext.bottom + (cy - midY);
    const padY = unit * 0.13;
    const fh = bot - top + padY * 2;
    const fw = Math.min(Mw * 0.9, Math.max(maxW + unit * 0.3, fh * 1.62));
    const y0 = top - padY;
    // a soft dark card behind the text, so it reads as one calm surface
    const pa = fade * smooth(0.5, 3, lt);
    if (pa > 0.01) {
      const vg = g.createRadialGradient(X, midY, 0, X, midY, fw * 0.6);
      vg.addColorStop(0, rgba(m.bgBottom, 0.55 * pa));
      vg.addColorStop(0.7, rgba('#000000', 0.35 * pa));
      vg.addColorStop(1, rgba('#000000', 0));
      g.fillStyle = vg;
      g.fillRect(X - fw * 0.6, midY - fw * 0.6, fw * 1.2, fw * 1.2);
      g.globalCompositeOperation = 'lighter';
      blit(g, 'glow', m.main, X, (top + bot) / 2, unit * 0.55, 0.06 * pa);
      g.globalCompositeOperation = 'source-over';
    }
    // the photo ornaments change between art deco and baroque from one round to the next
    const fp = clamp01((lt - 0.5) / 4.5);
    const art = Math.floor(f.time / LOOP) % 2 ? 'baroque' : 'deco';
    if (!photoFrame(g, m, X - fw / 2, y0, X + fw / 2, y0 + fh, unit, fp, fade, t, art))
      frame(g, m, X - fw / 2, y0, X + fw / 2, y0 + fh, unit, fp, fade, t);
    drawBrandBlock(g, b, m, X, cy, unit, maxW, clamp01((lt - 2.5) / 6), fade, t);
  }
  snow(g, s, v, t, { ...snowOf(s, m, 0.45), near: false });
});
