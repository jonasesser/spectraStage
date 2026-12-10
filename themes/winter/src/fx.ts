/**
 * Little effects guests (or the operator) send instead of a greeting – heart, shooting star,
 * firework, snowball, stamp, express delivery and the theme's own effects – with the sender's
 * name and a wish. The guest page shows the same animation as a preview.
 */
import type { CardColors } from './card.ts';
import { createRng, GUEST_FX_IDS, type GuestFxId } from '@spectrastage/shared';
import { effects } from './effects.ts';
import { fitFont } from './kit.ts';
import { sized, use } from './images.ts';
import TRUCK from '../assets/fx/truck_christmas.webp';

export const GUEST_FX = GUEST_FX_IDS;
export type GuestFx = GuestFxId;
/** Of them, the theme's own effects (they cover the whole wall, with the name in the middle). */
export const THEME_FX: readonly GuestFx[] = [
  'glitter',
  'shootingStar',
  'snowGust',
  'goldFirework',
  'ringOfLight',
];

/** How long one effect plays (s). */
export const FX_SEC = 8;

export const FX_LABEL: Record<GuestFx, { icon: string; de: string; en: string }> = {
  heart: { icon: '❤️', de: 'Herzen', en: 'Hearts' },
  star: { icon: '🌠', de: 'Sternschnuppe', en: 'Shooting star' },
  firework: { icon: '🎆', de: 'Feuerwerk', en: 'Firework' },
  snowball: { icon: '⚪', de: 'Schneeball', en: 'Snowball' },
  stamp: { icon: '🔖', de: 'Weihnachtsstempel', en: 'Christmas stamp' },
  truck: { icon: '🚚', de: 'Express-Lieferung', en: 'Express delivery' },
  glitter: { icon: '✨', de: 'Glitzerregen', en: 'Glitter rain' },
  shootingStar: { icon: '💫', de: 'Sternschnuppen-Regen', en: 'Shooting star shower' },
  snowGust: { icon: '🌨️', de: 'Schneegestöber', en: 'Snow gust' },
  goldFirework: { icon: '🎇', de: 'Gold-Feuerwerk', en: 'Gold firework' },
  ringOfLight: { icon: '⭕', de: 'Lichtring', en: 'Ring of light' },
};

const SANS = '"Montserrat", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
const SERIF = '"Cormorant Garamond", "Playfair Display", Georgia, "Times New Roman", serif';
const RED = '#d8424f';

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  if (r <= 0 || a <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba('#ffffff', a));
  gr.addColorStop(0.2, rgba(color, a * 0.9));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

function heartPath(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x - s * 0.9, y - s * 0.25, x - s * 0.45, y - s * 0.95, x, y - s * 0.45);
  g.bezierCurveTo(x + s * 0.45, y - s * 0.95, x + s * 0.9, y - s * 0.25, x, y + s * 0.35);
  g.closePath();
}

function sparks(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  R: number,
  p: number,
  colors: string[],
  seed: number,
  n = 48,
  grav = 0.35,
): void {
  if (p <= 0 || p >= 1) return;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(seed + i) * 0.3;
    const sp = 0.55 + 0.45 * hash(seed * 3 + i);
    const e = easeOut(p);
    const sx = x + Math.cos(a) * R * sp * e;
    const sy = y + Math.sin(a) * R * sp * e + grav * R * p * p;
    glow(g, sx, sy, R * 0.035, colors[i % colors.length]!, (1 - p) * (0.6 + 0.4 * Math.sin(p * 25 + i)));
  }
  g.globalCompositeOperation = 'source-over';
}

/**
 * Draws one guest effect over a w × h picture. `t` = seconds since it started (0..dur).
 */
/** Ready-made wishes the guest can pick for an effect (or write their own, ≤ 40 characters). */
export const FX_WISHES = [
  'Frohe Weihnachten',
  'Frohes Fest',
  'Schöne Feiertage',
  'Guten Rutsch',
  'Danke für dieses Jahr',
  'Prost!',
  'Auf ein starkes 2027!',
  'Merry Christmas',
] as const;
/** The same wishes for guests who switched the page to English (same order). */
export const FX_WISHES_EN = [
  'Merry Christmas',
  'Happy Holidays',
  "Season's Greetings",
  'Happy New Year',
  'Thanks for this year',
  'Cheers!',
  "Here's to a strong 2027!",
  'Frohe Weihnachten',
] as const;
export const FX_WISH_MAX = 40;
/** Ready-made greetings for the greeting wall: a tap fills the text, the guest may change it. */
export const GREETING_PRESETS = [
  'Frohe Weihnachten euch allen und ein gesundes, erfolgreiches neues Jahr!',
  'Danke für die tolle Zusammenarbeit in diesem Jahr – auf ein starkes nächstes!',
  'Schöne Feiertage, erholt euch gut und kommt gesund ins neue Jahr!',
  'Danke an das beste Team – ihr seid großartig!',
  'Frohes Fest und einen guten Rutsch!',
  'Merry Christmas and a happy New Year to the whole team!',
  'Thank you for a great year together – cheers to the next one!',
] as const;
/** The same greetings for guests who switched the page to English (same order). */
export const GREETING_PRESETS_EN = [
  'Merry Christmas to all of you and a healthy, successful New Year!',
  "Thank you for the great teamwork this year – here's to an even stronger next one!",
  'Happy holidays – rest well and have a healthy start to the New Year!',
  'Thank you to the best team – you are amazing!',
  'Merry Christmas and a Happy New Year!',
  'Frohe Weihnachten und einen guten Rutsch ins neue Jahr!',
  'Danke für ein tolles gemeinsames Jahr – auf das nächste!',
] as const;

/**
 * Where the lorry drives in a wider picture (the band over several walls): its length, where it
 * stops (centre) and the line it drives on – all in px of that picture.
 */
export interface FxRoad {
  length: number;
  park: number;
  ground: number;
}

/** The language of the effect being drawn (set by drawGuestFx, read by its parts). */
let fxLang: 'de' | 'en' = 'de';
const defaultWish = () => (fxLang === 'en' ? 'Merry Christmas' : 'Frohe Weihnachten');

let splatCanvas: HTMLCanvasElement | null = null;
/** A reused canvas for the snowball splat. */
function splatLayer(w: number, h: number): HTMLCanvasElement {
  splatCanvas ??= document.createElement('canvas');
  const W = Math.ceil(w);
  const H = Math.ceil(h);
  if (splatCanvas.width !== W || splatCanvas.height !== H) {
    splatCanvas.width = W;
    splatCanvas.height = H;
  }
  return splatCanvas;
}

export function drawGuestFx(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: GuestFx,
  name: string,
  wish: string,
  t: number,
  dur: number,
  c: CardColors,
  road?: FxRoad,
  seed = 1,
  lang: 'de' | 'en' = 'de',
): void {
  fxLang = lang;
  const theme = effects.find((e) => e.id === kind);
  if (theme) {
    // the theme's own effect over the whole picture, the name and wish in the middle
    const u0 = Math.min(w, h);
    theme.draw(g, {
      w,
      h,
      ppm: u0 / 6,
      t,
      progress: Math.min(1, t / dur),
      duration: dur,
      seed,
      params: {},
      rng: createRng(seed),
    });
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    signature(g, w, h * 0.5, u0 * 0.85, name, wish, easeOut((t - 0.5) / 0.7) * clamp01((dur - t) / 0.8), c);
    return;
  }
  const u = Math.min(w, h);
  const out = clamp01((dur - t) / 0.8);
  g.save();
  if (kind === 'heart') {
    // hearts rise, a big one beats in the middle and bursts into little ones
    for (let i = 0; i < 26; i++) {
      const d = hash(i) * 2.5;
      const p = (t - d) / 4;
      if (p <= 0 || p >= 1) continue;
      const x = w * (0.15 + 0.7 * hash(i + 9)) + Math.sin(t * 2 + i) * u * 0.03;
      const y = h * (1.05 - p * 1.1);
      g.globalAlpha = Math.sin(p * Math.PI) * 0.85 * out;
      const hs = u * (0.04 + 0.04 * hash(i + 3));
      // mostly gold, a few red ones – festive, not Valentine's
      const base = i % 3 ? c.main : RED;
      const hg = g.createRadialGradient(x - hs * 0.3, y - hs * 0.45, hs * 0.05, x, y - hs * 0.1, hs);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.25, base);
      hg.addColorStop(1, rgba(base, 0.55));
      g.fillStyle = hg;
      g.save();
      g.translate(x, y);
      g.rotate(Math.sin(t * 1.5 + i) * 0.25);
      g.translate(-x, -y);
      heartPath(g, x, y, hs);
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
    const beat = 1 + 0.08 * Math.max(0, Math.sin(t * 7)) * (t < 5 ? 1 : 0);
    const grow = easeOut(t / 0.8) * beat * (t < 5.2 ? 1 : 1 + (t - 5.2) * 2);
    const ba = t < 5.2 ? 1 : Math.max(0, 1 - (t - 5.2) * 2.5);
    glow(g, w / 2, h * 0.45, u * 0.35 * grow, RED, 0.35 * ba);
    g.globalAlpha = ba * out;
    const bs = u * 0.22 * grow;
    const bgr = g.createRadialGradient(
      w / 2 - bs * 0.35,
      h * 0.47 - bs * 0.5,
      bs * 0.05,
      w / 2,
      h * 0.45,
      bs * 1.1,
    );
    bgr.addColorStop(0, '#ee7a84');
    bgr.addColorStop(0.35, '#c42a3c');
    bgr.addColorStop(1, '#5e0a16');
    g.fillStyle = bgr;
    heartPath(g, w / 2, h * 0.47, bs);
    g.fill();
    g.strokeStyle = rgba(c.hi, 0.9);
    g.lineWidth = u * 0.006;
    g.stroke();
    g.globalAlpha = 1;
    sparks(g, w / 2, h * 0.42, u * 0.5, (t - 5.2) / 2, [RED, c.main, '#ffb3b8'], 7, 40);
    signature(g, w, h * 0.8, u * 0.85, name, wish, easeOut((t - 0.6) / 0.6) * out, c);
  } else if (kind === 'star') {
    drawShootingStar(g, w, h, u, name, wish, t, out, c);
  } else if (kind === 'firework') {
    drawFirework(g, w, h, u, name, wish, t, out, c);
  } else if (kind === 'snowball') {
    // comes from the distance (towards the wall) and splats – the name in the snow
    const fly = clamp01(t / 1.4);
    if (fly < 1) {
      const r = u * (0.01 + 0.08 * fly * fly);
      const x = w * (0.5 + 0.25 * (1 - fly));
      const y = h * (0.75 - 0.35 * fly + Math.sin(fly * Math.PI) * -0.1);
      glow(g, x, y, r * 2.5, '#ffffff', 0.4);
      g.fillStyle = '#f4f7ff';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    } else {
      const it = t - 1.4;
      // the splat: grows in a flash, with a soft shading, a cool rim and a faint shadow so it
      // sits on the wall instead of being a flat white shape
      const R = u * 0.22 * easeOut(it / 0.25);
      const a = out;
      const cx = w / 2;
      const cy = h * 0.42;
      // an organic splat: a lumpy body (a few slow waves round the edge, never regular), some
      // short splash fingers with round blobs at their tips, and loose flecks around it
      const ph = [hash(31), hash(37), hash(41)].map((v) => v * Math.PI * 2);
      const fingers = Array.from({ length: 8 }, (_, i) => ({
        ang: (i / 8 + (hash(i + 101) - 0.5) * 0.09) * Math.PI * 2,
        len: 0.18 + 0.42 * hash(i + 111) * hash(i + 117),
        tip: 0.06 + 0.06 * hash(i + 121),
      }));
      const flecks = Array.from({ length: 11 }, (_, i) => ({
        ang: hash(i + 131) * Math.PI * 2,
        d: 1.12 + 0.55 * hash(i + 137),
        r: 0.025 + 0.04 * hash(i + 141),
      }));
      const shape = (dx: number, dy: number, k: number) => {
        const rad = (ang: number) =>
          R *
          k *
          (0.8 +
            0.1 * Math.sin(3 * ang + ph[0]!) +
            0.07 * Math.sin(5 * ang + ph[1]!) +
            0.04 * Math.sin(9 * ang + ph[2]!));
        const p = new Path2D();
        const M = 60;
        const pts = Array.from({ length: M }, (_, i) => {
          const ang = (i / M) * Math.PI * 2;
          return [cx + dx + Math.cos(ang) * rad(ang), cy + dy + Math.sin(ang) * rad(ang)] as const;
        });
        const mid = (i: number) => {
          const q0 = pts[i % M]!;
          const q1 = pts[(i + 1) % M]!;
          return [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2] as const;
        };
        p.moveTo(...mid(0));
        for (let i = 1; i <= M; i++) p.quadraticCurveTo(pts[i % M]![0], pts[i % M]![1], ...mid(i));
        p.closePath();
        const parts = [p];
        for (const f of fingers) {
          const r0 = rad(f.ang) * 0.92;
          const L = r0 + R * k * f.len;
          const tr = R * k * f.tip;
          const ux = Math.cos(f.ang);
          const uy = Math.sin(f.ang);
          const w0 = R * k * 0.11;
          const q = new Path2D();
          q.moveTo(cx + dx + ux * r0 * 0.8 - uy * w0, cy + dy + uy * r0 * 0.8 + ux * w0);
          q.quadraticCurveTo(
            cx + dx + ux * (L - tr) - uy * tr * 0.5,
            cy + dy + uy * (L - tr) + ux * tr * 0.5,
            cx + dx + ux * L - uy * tr * 0.7,
            cy + dy + uy * L + ux * tr * 0.7,
          );
          q.arc(
            cx + dx + ux * L,
            cy + dy + uy * L,
            tr * 0.72,
            f.ang + Math.PI / 2,
            f.ang - Math.PI / 2,
            true,
          );
          q.quadraticCurveTo(
            cx + dx + ux * (L - tr) + uy * tr * 0.5,
            cy + dy + uy * (L - tr) - ux * tr * 0.5,
            cx + dx + ux * r0 * 0.8 + uy * w0,
            cy + dy + uy * r0 * 0.8 - ux * w0,
          );
          q.closePath();
          parts.push(q);
        }
        for (const f of flecks) {
          const q = new Path2D();
          const x = cx + dx + Math.cos(f.ang) * R * k * f.d;
          const y = cy + dy + Math.sin(f.ang) * R * k * f.d;
          q.ellipse(x, y, R * k * f.r * 1.2, R * k * f.r, f.ang, 0, Math.PI * 2);
          parts.push(q);
        }
        return parts;
      };
      glow(g, cx, cy, R * 2, '#cfe0ff', 0.18 * a);
      // all parts drawn opaque on a layer of their own, then laid on at once (no seams where
      // the fingers meet the body)
      const L = splatLayer(w, h);
      const lg = L.getContext('2d')!;
      lg.clearRect(0, 0, w, h);
      lg.fillStyle = 'rgba(10,20,45,0.35)';
      for (const q of shape(u * 0.006, u * 0.01, 1.02)) lg.fill(q);
      lg.globalCompositeOperation = 'destination-out';
      const body = shape(0, 0, 1);
      for (const q of body) lg.fill(q);
      lg.globalCompositeOperation = 'source-over';
      const sg = lg.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R * 1.5);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.5, '#eef3fc');
      sg.addColorStop(1, '#c4d4f0');
      lg.fillStyle = sg;
      for (const q of body) lg.fill(q);
      lg.strokeStyle = 'rgba(180,205,245,0.45)';
      lg.lineWidth = Math.max(1, u * 0.002);
      lg.stroke(body[0]!);
      g.globalAlpha = a * 0.96;
      g.drawImage(L, 0, 0, w, h);
      g.globalAlpha = 1;
      // little sparkles of ice in the snow
      for (let i = 0; i < 14; i++) {
        const ang = hash(i + 80) * Math.PI * 2;
        const d = R * 0.75 * Math.sqrt(hash(i + 90));
        const tw = 0.5 + 0.5 * Math.sin(t * 6 + i * 1.7);
        g.fillStyle = `rgba(255,255,255,${a * tw})`;
        g.beginPath();
        g.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, u * 0.0025, 0, Math.PI * 2);
        g.fill();
      }
      // crumbs sliding down the wall (as before), with a soft edge
      for (let i = 0; i < 16; i++) {
        const ang = hash(i + 40) * Math.PI * 2;
        const d = R * (1.1 + hash(i + 60) * 0.9) * easeOut(it / 0.4);
        const x = cx + Math.cos(ang) * d;
        const y = cy + Math.sin(ang) * d + it * it * u * 0.03 * hash(i);
        const r = u * (0.007 + 0.006 * hash(i + 70));
        const cg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
        cg.addColorStop(0, `rgba(255,255,255,${a})`);
        cg.addColorStop(1, `rgba(214,226,248,${0.85 * a})`);
        g.fillStyle = cg;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      // the name written into the snow: elegant serif, deep winter blue, pressed in (a light
      // edge below, a darker one above), always fitting inside the splat
      const label = name || wish;
      if (label) {
        const ta = a * easeOut((it - 0.2) / 0.4);
        const px = fitFont(g, label, (q) => `italic 600 ${q}px ${SERIF}`, u * 0.075, R * 1.35);
        g.font = `italic 600 ${px}px ${SERIF}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = `rgba(255,255,255,${0.9 * ta})`;
        g.fillText(label, cx, cy + px * 0.05);
        g.fillStyle = `rgba(20,42,88,${ta})`;
        g.fillText(label, cx, cy);
        if (name && wish) {
          const sp = fitFont(g, wish.toUpperCase(), (q) => `600 ${q}px ${SANS}`, u * 0.024, R * 1.3);
          g.font = `600 ${sp}px ${SANS}`;
          g.fillStyle = `rgba(52,78,128,${0.9 * ta})`;
          g.fillText(wish.toUpperCase(), cx, cy + px * 0.85);
        }
      }
    }
  } else if (kind === 'stamp') {
    // a rubber stamp thumps onto the wall: the wish with the name
    const down = clamp01((t - 0.3) / 0.35);
    const sc = 1.8 - 0.8 * down * down;
    const a = Math.min(1, down * 3) * out;
    const shake = t > 0.65 && t < 0.9 ? Math.sin(t * 90) * u * 0.004 : 0;
    g.save();
    g.translate(w / 2 + shake, h * 0.45);
    g.rotate(-0.12);
    g.scale(sc, sc);
    const bw = u * 0.62;
    const bh = u * 0.3;
    // drawn once into its own picture with a real rubber-stamp ink: a little uneven, grainy,
    // with tiny gaps where the ink did not take – then put onto the wall
    const label = (wish || defaultWish()).toUpperCase();
    const sub = name ? `★ ${name.toUpperCase()} ★` : '★ ★ ★';
    const pad = u * 0.03;
    const img = stampImage(Math.round(bw + pad * 2), Math.round(bh + pad * 2), u, label, sub);
    g.globalAlpha = a * 0.95;
    g.drawImage(img, -bw / 2 - pad, -bh / 2 - pad, bw + pad * 2, bh + pad * 2);
    g.globalAlpha = 1;
    g.restore();
    // a puff of glitter when it lands
    sparks(g, w / 2, h * 0.45, u * 0.45, (t - 0.65) / 1.2, [RED, c.main, c.hi], 5, 36, 0.2);
  } else {
    drawDelivery(g, w, h, u, name, wish, t, dur, c, road);
  }
  g.restore();
}

/** The stamp's picture (cached per size and text): ink with grain and small gaps. */
const stampCache = new Map<string, HTMLCanvasElement>();
function stampImage(W: number, H: number, u: number, label: string, sub: string): HTMLCanvasElement {
  const key = `${W}x${H}|${label}|${sub}`;
  const hit = stampCache.get(key);
  if (hit) return hit;
  if (stampCache.size > 24) stampCache.clear();
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, W);
  cv.height = Math.max(2, H);
  const g = cv.getContext('2d')!;
  const pad = u * 0.03;
  const bw = W - pad * 2;
  const bh = H - pad * 2;
  g.translate(W / 2, H / 2);
  g.strokeStyle = RED;
  g.fillStyle = RED;
  g.lineWidth = u * 0.012;
  g.beginPath();
  g.roundRect(-bw / 2, -bh / 2, bw, bh, u * 0.02);
  g.stroke();
  g.lineWidth = u * 0.004;
  g.beginPath();
  g.roundRect(-bw / 2 + u * 0.014, -bh / 2 + u * 0.014, bw - u * 0.028, bh - u * 0.028, u * 0.014);
  g.stroke();
  // a thin rule between the two lines, like on a real company stamp
  g.lineWidth = u * 0.003;
  g.beginPath();
  g.moveTo(-bw * 0.3, bh * 0.02);
  g.lineTo(bw * 0.3, bh * 0.02);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(u * 0.004).toFixed(1)}px`;
  g.font = `800 ${u * 0.052}px ${SANS}`;
  g.fillText(label, 0, -bh * 0.17, bw * 0.86);
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(u * 0.006).toFixed(1)}px`;
  g.font = `600 ${u * 0.038}px ${SANS}`;
  g.fillText(sub, 0, bh * 0.22, bw * 0.86);
  // the ink: fine grain and a few gaps (deterministic, so every wall shows the same)
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  const n = Math.round((W * H) / 90);
  for (let i = 0; i < n; i++) {
    const x = hash(i * 3 + 1) * W;
    const y = hash(i * 3 + 2) * H;
    const r = 0.4 + hash(i * 3 + 3) * (i % 9 ? 0.9 : 2.6);
    g.globalAlpha = 0.35 + 0.5 * hash(i + 7777);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // lighter where the stamp was pressed less (one corner)
  const fade = g.createLinearGradient(0, 0, W, H);
  fade.addColorStop(0, 'rgba(0,0,0,0.28)');
  fade.addColorStop(0.45, 'rgba(0,0,0,0)');
  g.globalAlpha = 1;
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  stampCache.set(key, cv);
  return cv;
}

// ---------------------------------------------------------------------------
// Shooting star: a bright head with bloom and a lens flare, a tapered tail of light, glitter that
// falls off it and lingers – and the name written in gold where it passed.
// ---------------------------------------------------------------------------

function starPath(w: number, h: number): (p: number) => [number, number] {
  const x0 = -w * 0.12;
  const y0 = h * 0.12;
  const x1 = w * 1.12;
  const y1 = h * 0.48;
  // a gentle arc (like falling through the sky)
  return (p) => [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p * p * 0.85 + (y1 - y0) * p * 0.15];
}

function drawShootingStar(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  name: string,
  wish: string,
  t: number,
  out: number,
  c: CardColors,
): void {
  const T0 = 0.25;
  const TRAVEL = 2.6;
  const path = starPath(w, h);
  const prog = (tt: number) => clamp01((tt - T0) / TRAVEL);
  // meteors travel steadily, just a touch slower at the end
  const P = (tt: number) => {
    const x = prog(tt);
    return x * (1.15 - 0.15 * x);
  };
  const p = P(t);
  const [hx, hy] = path(p);
  const flying = t > T0 && p < 1;
  g.globalCompositeOperation = 'lighter';

  // glitter shed along the way: falls slowly, twinkles and fades (stays a while after it passed)
  const N = 140;
  for (let i = 0; i < N; i++) {
    const born = T0 + (i / N) * TRAVEL;
    const age = t - born;
    if (age < 0 || age > 3.2) continue;
    const [bx, by] = path(P(born));
    const dx = (hash(i * 3 + 1) - 0.5) * u * 0.08;
    const vy = u * (0.01 + hash(i * 3 + 2) * 0.05);
    const x = bx + dx * Math.min(1, age * 2);
    const y = by + (hash(i * 7) - 0.5) * u * 0.02 + vy * age + 0.5 * u * 0.02 * age * age;
    const life = 1 - age / 3.2;
    const tw = 0.55 + 0.45 * Math.sin(age * (9 + hash(i) * 8) + i);
    const col = i % 5 === 0 ? '#bfe0ff' : i % 3 === 0 ? c.main : c.hi;
    const r = u * (0.004 + hash(i * 5) * 0.006) * (0.6 + life * 0.6);
    glow(g, x, y, r * 4, col, life * tw * 0.9 * out);
    if (hash(i * 11) > 0.8 && life > 0.3) {
      // a few glints with little cross rays
      g.strokeStyle = rgba('#ffffff', life * tw * 0.7 * out);
      g.lineWidth = Math.max(1, u * 0.0016);
      g.beginPath();
      g.moveTo(x - r * 5, y);
      g.lineTo(x + r * 5, y);
      g.moveTo(x, y - r * 5);
      g.lineTo(x, y + r * 5);
      g.stroke();
    }
  }

  if (flying) {
    // tapered tail: a ribbon from the head back along the path, wide → thin, bright → clear
    const tail = 0.32;
    const steps = 40;
    const pts: [number, number][] = [];
    for (let k = 0; k <= steps; k++) pts.push(path(Math.max(0, p - (k / steps) * tail)));
    const ribbon = (width: number, color: string, alpha: number) => {
      const left: [number, number][] = [];
      const right: [number, number][] = [];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[Math.max(0, k - 1)]!;
        const b = pts[Math.min(pts.length - 1, k + 1)]!;
        let nx = -(b[1] - a[1]);
        let ny = b[0] - a[0];
        const l = Math.hypot(nx, ny) || 1;
        nx /= l;
        ny /= l;
        const wk = width * Math.pow(1 - k / steps, 1.6);
        left.push([pts[k]![0] + nx * wk, pts[k]![1] + ny * wk]);
        right.push([pts[k]![0] - nx * wk, pts[k]![1] - ny * wk]);
      }
      const [tx, ty] = pts[pts.length - 1]!;
      const gr = g.createLinearGradient(hx, hy, tx, ty);
      gr.addColorStop(0, rgba(color, alpha));
      gr.addColorStop(0.35, rgba(color, alpha * 0.45));
      gr.addColorStop(1, rgba(color, 0));
      g.fillStyle = gr;
      g.beginPath();
      left.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      for (let k = right.length - 1; k >= 0; k--) g.lineTo(right[k]![0], right[k]![1]);
      g.closePath();
      g.fill();
    };
    ribbon(u * 0.045, c.deep, 0.35);
    ribbon(u * 0.026, c.main, 0.65);
    ribbon(u * 0.01, '#ffffff', 0.95);
    // head: wide bloom, warm halo, white-hot core
    glow(g, hx, hy, u * 0.22, c.main, 0.28);
    glow(g, hx, hy, u * 0.08, c.hi, 0.75);
    glow(g, hx, hy, u * 0.028, '#ffffff', 1);
    // lens flare: a long thin horizontal streak and four turning rays
    const fl = g.createLinearGradient(hx - u * 0.5, hy, hx + u * 0.5, hy);
    fl.addColorStop(0, rgba(c.main, 0));
    fl.addColorStop(0.5, rgba('#ffffff', 0.55));
    fl.addColorStop(1, rgba(c.main, 0));
    g.fillStyle = fl;
    g.fillRect(hx - u * 0.5, hy - u * 0.0025, u, u * 0.005);
    g.save();
    g.translate(hx, hy);
    g.rotate(t * 1.2);
    for (let k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      const rg = g.createLinearGradient(0, 0, u * 0.09, 0);
      rg.addColorStop(0, rgba('#ffffff', 0.8));
      rg.addColorStop(1, rgba(c.hi, 0));
      g.fillStyle = rg;
      g.beginPath();
      g.moveTo(0, -u * 0.004);
      g.lineTo(u * 0.09, 0);
      g.lineTo(0, u * 0.004);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  g.globalCompositeOperation = 'source-over';

  // the name, written in gold from left to right as the star passes over it (no name: the wish)
  const big = name || wish;
  const small = name ? wish.toUpperCase() : '';
  if (!big) return;
  const fs = u * 0.13;
  g.font = `italic 600 ${fs}px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const tw = Math.min(w * 0.85, g.measureText(big).width);
  const ty = h * 0.56;
  const left = w / 2 - tw / 2;
  // how far the writing has got: follows the head, then completes
  const reveal = clamp01((hx - left) / tw) * (flying ? 1 : 0) + (p >= 1 ? 1 : 0);
  const shown = Math.min(1, reveal) * out;
  if (shown <= 0) return;
  g.save();
  g.beginPath();
  g.rect(left - fs, ty - fs, (tw + fs * 2) * Math.min(1, reveal) + 1, fs * 2);
  g.clip();
  const gr = g.createLinearGradient(0, ty - fs * 0.5, 0, ty + fs * 0.5);
  gr.addColorStop(0, rgba(c.hi, out));
  gr.addColorStop(0.55, rgba(c.main, out));
  gr.addColorStop(1, rgba(c.deep, out));
  g.shadowColor = rgba(c.main, 0.85 * out);
  g.shadowBlur = fs * 0.35;
  g.fillStyle = gr;
  g.fillText(big, w / 2, ty, w * 0.85);
  g.shadowBlur = 0;
  g.restore();
  // the pen: a spark at the writing edge
  if (reveal > 0 && reveal < 1) glow(g, left + tw * reveal, ty, fs * 0.5, c.hi, 0.9 * out);
  // a fine line and the wish under it
  const la = easeOut((t - (T0 + TRAVEL * 0.8)) / 0.8) * out;
  if (la > 0 && small) {
    const lw = tw * 0.5 * la;
    const lg = g.createLinearGradient(w / 2 - lw, 0, w / 2 + lw, 0);
    lg.addColorStop(0, rgba(c.main, 0));
    lg.addColorStop(0.5, rgba(c.hi, la));
    lg.addColorStop(1, rgba(c.main, 0));
    g.fillStyle = lg;
    g.fillRect(w / 2 - lw, ty + fs * 0.62, lw * 2, Math.max(1, u * 0.003));
    g.font = `500 ${u * 0.032}px ${SANS}`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
      `${(u * 0.006).toFixed(1)}px`;
    g.fillStyle = rgba(c.hi, 0.9 * la);
    g.fillText(small, w / 2, ty + fs * 0.95, w * 0.85);
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  }
}

// ---------------------------------------------------------------------------
// Express delivery: a detailed lorry (shaded cab, glass, chrome, lit headlights, turning rims,
// container with ribs and fairy lights) drives in, settles on its suspension, gets the
// "Zugestellt" stamp and drives off – with the sender's name on the container.
// ---------------------------------------------------------------------------

function roundRectPath(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function wheel(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  blur: number,
): void {
  // tyre
  const tg = g.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.2, x, y, r);
  tg.addColorStop(0, '#2b2d33');
  tg.addColorStop(0.8, '#121318');
  tg.addColorStop(1, '#050507');
  g.fillStyle = tg;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  // sidewall line
  g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.lineWidth = r * 0.04;
  g.beginPath();
  g.arc(x, y, r * 0.86, 0, Math.PI * 2);
  g.stroke();
  // rim
  const rg = g.createLinearGradient(x - r * 0.6, y - r * 0.6, x + r * 0.6, y + r * 0.6);
  rg.addColorStop(0, '#f4f6fa');
  rg.addColorStop(0.5, '#9aa3b1');
  rg.addColorStop(1, '#d9dee6');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(x, y, r * 0.6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#5a616d';
  g.beginPath();
  g.arc(x, y, r * 0.22, 0, Math.PI * 2);
  g.fill();
  // ten lug nuts (smear into a ring when it turns fast)
  if (blur > 0.6) {
    g.strokeStyle = 'rgba(70,76,88,0.7)';
    g.lineWidth = r * 0.08;
    g.beginPath();
    g.arc(x, y, r * 0.36, 0, Math.PI * 2);
    g.stroke();
  } else
    for (let i = 0; i < 10; i++) {
      const a = angle + (i / 10) * Math.PI * 2;
      g.fillStyle = '#3e434d';
      g.beginPath();
      g.arc(x + Math.cos(a) * r * 0.36, y + Math.sin(a) * r * 0.36, r * 0.045, 0, Math.PI * 2);
      g.fill();
    }
  // rim shine
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = r * 0.04;
  g.beginPath();
  g.arc(x, y, r * 0.55, -2.4, -1.2);
  g.stroke();
}

/** The greeting printed on the side of the container (drawn and photo lorry alike). */
function deliveryText(
  g: CanvasRenderingContext2D,
  c: CardColors,
  name: string,
  wish: string,
  contX: number,
  contY: number,
  contW: number,
  H: number,
): void {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const midX = contX + contW * 0.44;
  // the wish: as big as it fits; too long for one line → two lines (never squeezed or cut)
  const text = wish || defaultWish();
  const maxW = contW * 0.7;
  const serif = (px: number) => `700 ${px}px ${SERIF}`;
  let lines = [text];
  let fs1 = fitFont(g, text, serif, H * 0.2, maxW);
  if (fs1 < H * 0.15) {
    const words = text.split(' ');
    if (words.length > 1) {
      let best = 1;
      let bestD = Infinity;
      for (let i = 1; i < words.length; i++) {
        const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      const two = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
      const longer = two[0]!.length >= two[1]!.length ? two[0]! : two[1]!;
      const f2 = fitFont(g, longer, serif, H * 0.15, maxW);
      if (f2 > fs1) {
        lines = two;
        fs1 = f2;
      }
    }
  }
  g.font = serif(fs1);
  const tg = g.createLinearGradient(0, contY + H * 0.2, 0, contY + H * 0.5);
  tg.addColorStop(0, c.hi);
  tg.addColorStop(1, c.main);
  g.fillStyle = tg;
  const wy = contY + H * (lines.length > 1 ? 0.3 : 0.36);
  lines.forEach((ln, i) => g.fillText(ln, midX, wy + (i - (lines.length - 1) / 2) * fs1 * 1.1));
  const from = name ? `${fxLang === 'en' ? 'from' : 'von'} ${name}` : fxLang === 'en' ? 'to everyone' : 'an alle';
  const fs2 = fitFont(g, from, (px) => `italic 600 ${px}px ${SERIF}`, H * 0.15, maxW);
  g.font = `italic 600 ${fs2}px ${SERIF}`;
  g.fillStyle = rgba(c.hi, 0.95);
  g.fillText(from, midX, contY + H * 0.62);
  g.font = `700 ${H * 0.065}px ${SANS}`;
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(H * 0.02).toFixed(1)}px`;
  g.fillStyle = rgba(c.main, 0.8);
  g.fillText('EXPRESS · CHRISTMAS DELIVERY', midX, contY + H * 0.82, maxW);
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';

}

/** "ZUGESTELLT ✓": a rubber stamp lands on the container while it stands. */
function deliveryStamp(
  g: CanvasRenderingContext2D,
  c: CardColors,
  t: number,
  dur: number,
  TIN: number,
  TOUT: number,
  contX: number,
  contY: number,
  contW: number,
  H: number,
): void {
  const st = clamp01((t - (TIN + 0.4)) / 0.25);
  const gone = t > dur - TOUT ? 1 : 0;
  if (st > 0 && !gone) {
    g.save();
    g.translate(contX + contW * 0.87, contY + H * 0.5);
    g.rotate(-0.22);
    const s2 = 1.7 - 0.7 * st;
    g.scale(s2, s2);
    g.globalAlpha = Math.min(1, st * 1.5);
    const sw = H * 0.42;
    const sh2 = H * 0.17;
    g.strokeStyle = '#43d17a';
    g.lineWidth = H * 0.018;
    roundRectPath(g, -sw / 2, -sh2 / 2, sw, sh2, H * 0.02);
    g.stroke();
    g.fillStyle = '#43d17a';
    g.font = `800 ${H * 0.075}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ZUGESTELLT ✓', 0, H * 0.005, sw * 0.88);
    g.restore();
    if (st >= 1)
      sparks(
        g,
        contX + contW * 0.87,
        contY + H * 0.5,
        H * 0.9,
        (t - (TIN + 0.65)) / 1.1,
        [c.main, '#43d17a', '#ffffff'],
        9,
        30,
        0.2,
      );
  }
}

// The photo lorry (look "images"): measured in the picture's own pixels (1678 × 811).
const TR = {
  w: 1678,
  h: 811,
  wheels: [264, 452, 1427] as const,
  axle: 717,
  rim: 58,
  tyre: 92,
  box: { x: 14, y: 210, w: 1206, h: 386 },
  head: [1660, 672] as const,
  stack: [1247, 150] as const,
  // the bulbs of the fairy lights and the tree on the roof
  bulbs: [
    [1407, 30, '#f5d465'], [1421, 64, '#eed890'], [1378, 89, '#f0d489'], [1445, 115, '#ebd295'],
    [1359, 129, '#f5f6f7'], [1414, 134, '#f3d57d'], [1466, 169, '#fafaf6'], [1368, 184, '#f2d99c'],
    [1433, 187, '#fbfbf7'], [53, 248, '#f4544c'], [93, 262, '#65b7ec'], [142, 267, '#d8ef7e'],
    [182, 247, '#f4d26e'], [241, 249, '#77bceb'], [388, 252, '#f25451'], [495, 266, '#f5d877'],
    [564, 266, '#f4423a'], [603, 249, '#65b5e8'], [670, 249, '#f4d676'], [715, 267, '#f45352'],
    [767, 268, '#5db2e9'], [813, 250, '#e8f5b8'], [879, 247, '#f1d272'], [914, 263, '#f24b48'],
    [955, 267, '#4eace8'], [994, 264, '#edea7b'], [1085, 248, '#f34946'], [1115, 262, '#73beed'],
    [1190, 252, '#f3d165'],
  ] as [number, number, string][],
};

function photoLorry(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  ground: number,
  body: number,
  L: number,
  H0: number,
  t: number,
  speed: number,
  c: CardColors,
  name: string,
  wish: string,
  dur: number,
  TIN: number,
  TOUT: number,
): void {
  const k = L / TR.w;
  const hh = TR.h * k;
  const top = body - hh + (ground - body) * 0.0;
  const src = sized(TRUCK, hh);
  g.drawImage(src, x, top, L, hh);
  // the rims turn (the tyres and mudguards stay where they are)
  const roll = x / (TR.tyre * k);
  for (const wx of TR.wheels) {
    const cx = x + wx * k;
    const cy = top + TR.axle * k;
    g.save();
    g.beginPath();
    g.arc(cx, cy, TR.rim * k, 0, Math.PI * 2);
    g.clip();
    g.translate(cx, cy);
    g.rotate(roll);
    g.drawImage(src, -wx * k, -TR.axle * k, L, hh);
    g.restore();
    if (speed > 0.15)
      for (let j = 0; j < 10; j++) {
        const q = (t * 3 + j / 10 + hash(wx + j)) % 1;
        const R = TR.tyre * k;
        const px = cx - R * (1 + q * 3) * (0.6 + 0.4 * hash(j));
        const py = ground - R * (0.2 + Math.sin(q * Math.PI) * 0.9 * hash(j + 9));
        g.fillStyle = `rgba(240,246,255,${0.6 * (1 - q) * Math.min(1, speed)})`;
        g.beginPath();
        g.arc(px, py, R * (0.05 + q * 0.06), 0, Math.PI * 2);
        g.fill();
      }
  }
  // steam from the stack
  const ex = x + TR.stack[0] * k;
  const ey = top + TR.stack[1] * k;
  for (let i = 0; i < 6; i++) {
    const q = (t * (0.8 + speed * 0.4) + i / 6) % 1;
    const a = (0.12 + 0.08 * Math.min(1, speed)) * (1 - q);
    const sg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    sg.addColorStop(0, `rgba(225,232,245,${a})`);
    sg.addColorStop(1, 'rgba(225,232,245,0)');
    g.save();
    g.translate(ex - q * L * 0.08 * (0.3 + speed), ey - q * H0 * 0.5);
    const rr = H0 * (0.04 + q * 0.12);
    g.scale(rr, rr);
    g.fillStyle = sg;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  const bx = x + TR.box.x * k;
  const by = top + TR.box.y * k;
  const bw = TR.box.w * k;
  const bh = TR.box.h * k;
  deliveryText(g, c, name, wish, bx, by + bh * 0.06, bw, bh * 0.94);
  // lights: the bulbs twinkle, the headlight shines
  g.globalCompositeOperation = 'lighter';
  TR.bulbs.forEach(([lx, ly, col], i) => {
    const on = 0.55 + 0.45 * Math.sin(t * 5 + i * 2.3);
    glow(g, x + lx * k, top + ly * k, bh * 0.07, col, 0.45 * on);
  });
  glow(g, x + TR.head[0] * k, top + TR.head[1] * k, bh * 0.22, '#fff3d0', 0.85);
  g.globalCompositeOperation = 'source-over';
  deliveryStamp(g, c, t, dur, TIN, TOUT, bx, by, bw, bh);
}

function drawDelivery(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  name: string,
  wish: string,
  t: number,
  dur: number,
  c: CardColors,
  road?: FxRoad,
): void {
  const L = road?.length ?? Math.min(w * 0.84, h * 1.2); // whole lorry
  const H = L * 0.3; // height of the container
  const ground = road?.ground ?? h * 0.8;
  // a long way over several walls takes a little longer
  const TIN = road ? 2.9 : 2.3;
  const TOUT = road ? 2.3 : 1.9;
  const parkX = (road?.park ?? w / 2) - L / 2;
  // position of the back of the lorry: in with braking, out with accelerating
  let x: number;
  let speed: number;
  if (t < TIN) {
    const k = t / TIN;
    x = -L * 1.08 + (parkX + L * 1.08) * (1 - Math.pow(1 - k, 2.4));
    speed = 2.4 * Math.pow(1 - k, 1.4);
  } else if (t > dur - TOUT) {
    const k = (t - (dur - TOUT)) / TOUT;
    x = parkX + (w - parkX + L * 0.1) * k * k * k;
    speed = 3 * k * k;
  } else {
    x = parkX;
    speed = 0;
  }
  // suspension: a little bounce when it stops and when it starts
  const bounce =
    Math.exp(-Math.max(0, t - TIN) * 4) * Math.sin(Math.max(0, t - TIN) * 16) * (t > TIN ? 1 : 0) * H * 0.025;
  const body = ground - bounce;
  const R = H * 0.19; // wheel radius
  const axleY = ground - R;
  const contX = x;
  const contW = L * 0.7;
  // the container sits on the chassis above the wheels (nothing covers its side)
  const contY = body - R * 2.45 - H;
  const cabX = contX + contW + L * 0.02;
  const cabW = L * 0.255;
  const cabH = H * 1.18;
  const cabY = body - R * 1.1 - cabH;
  const roll = x / R; // wheel angle

  // snowy ground and the shadow under the lorry
  const sh = g.createRadialGradient(x + L / 2, ground + R * 0.15, 0, x + L / 2, ground + R * 0.15, L * 0.6);
  sh.addColorStop(0, 'rgba(0,0,0,0.55)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.translate(0, ground + R * 0.15);
  g.scale(1, 0.12);
  g.translate(0, -(ground + R * 0.15));
  g.fillStyle = sh;
  g.fillRect(x - L * 0.1, ground - L * 0.6, L * 1.2, L * 1.2);
  g.restore();
  const roadG = g.createLinearGradient(0, ground, 0, ground + R * 0.6);
  roadG.addColorStop(0, rgba('#e9f0ff', 0.28));
  roadG.addColorStop(1, rgba('#e9f0ff', 0));
  g.fillStyle = roadG;
  g.fillRect(0, ground - R * 0.02, w, R * 0.6);

  // headlight light: a soft cone and a pool of light on the snow ahead
  const hlX = cabX + cabW;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(hlX + L * 0.22, ground);
  g.scale(1, 0.14);
  const pool = g.createRadialGradient(0, 0, 0, 0, 0, L * 0.25);
  pool.addColorStop(0, 'rgba(255,244,214,0.3)');
  pool.addColorStop(1, 'rgba(255,244,214,0)');
  g.fillStyle = pool;
  g.fillRect(-L * 0.25, -L * 0.25, L * 0.5, L * 0.5);
  g.restore();

  const photo = use(TRUCK);
  if (photo) {
    photoLorry(g, photo, x, ground, body, L, H, t, speed, c, name, wish, dur, TIN, TOUT);
    return;
  }

  // chassis
  g.fillStyle = '#16181d';
  g.fillRect(contX + L * 0.03, body - R * 2.45, L * 0.7, R * 0.32);
  g.fillRect(contX + L * 0.6, body - R * 1.5, L * 0.37, R * 0.32);
  // landing gear and a side guard between the wheels
  g.fillStyle = '#2a2d33';
  g.fillRect(contX + contW * 0.62, body - R * 2.15, R * 0.12, R * 1.2);
  g.fillStyle = '#3a3f48';
  g.fillRect(contX + contW * 0.4, body - R * 1.75, contW * 0.18, R * 0.08);
  g.fillRect(contX + contW * 0.4, body - R * 1.35, contW * 0.18, R * 0.08);

  // --- container ---
  const cg = g.createLinearGradient(0, contY, 0, contY + H);
  cg.addColorStop(0, '#24467f');
  cg.addColorStop(0.45, '#183465');
  cg.addColorStop(1, '#0d1f42');
  g.fillStyle = cg;
  roundRectPath(g, contX, contY, contW, H, H * 0.02);
  g.fill();
  // ribs: light and shadow side by side
  const ribs = 26;
  for (let i = 0; i < ribs; i++) {
    const rx = contX + (contW * (i + 0.5)) / ribs;
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(rx - contW / ribs / 4, contY + H * 0.06, contW / ribs / 4, H * 0.88);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(rx, contY + H * 0.06, contW / ribs / 4, H * 0.88);
  }
  // rails, corner castings, door gear at the back
  g.fillStyle = '#0a1630';
  g.fillRect(contX, contY, contW, H * 0.06);
  g.fillRect(contX, contY + H * 0.94, contW, H * 0.06);
  g.fillStyle = '#9aa6bd';
  for (const [qx, qy] of [
    [contX, contY],
    [contX + contW - H * 0.06, contY],
    [contX, contY + H * 0.94],
    [contX + contW - H * 0.06, contY + H * 0.94],
  ] as const)
    g.fillRect(qx, qy, H * 0.06, H * 0.06);
  g.strokeStyle = 'rgba(200,210,230,0.55)';
  g.lineWidth = Math.max(1, H * 0.012);
  for (const k of [0.025, 0.06]) {
    g.beginPath();
    g.moveTo(contX + contW * k, contY + H * 0.1);
    g.lineTo(contX + contW * k, contY + H * 0.9);
    g.stroke();
  }
  // a sheen across the side
  const sheen = g.createLinearGradient(contX, contY, contX + contW, contY + H);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.07)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.fillStyle = sheen;
  g.fillRect(contX, contY, contW, H);
  // snow on the roof
  g.fillStyle = 'rgba(244,248,255,0.95)';
  g.beginPath();
  g.moveTo(contX - H * 0.01, contY + H * 0.01);
  for (let i = 0; i <= 24; i++) {
    const xx = contX + (contW * i) / 24;
    g.lineTo(xx, contY - H * (0.025 + 0.02 * hash(i + 3)));
  }
  g.lineTo(contX + contW + H * 0.01, contY + H * 0.01);
  g.closePath();
  g.fill();
  deliveryText(g, c, name, wish, contX, contY, contW, H);

  // fairy lights in swags along the top edge
  g.strokeStyle = 'rgba(30,30,30,0.8)';
  g.lineWidth = Math.max(1, H * 0.008);
  const swags = 6;
  for (let sIdx = 0; sIdx < swags; sIdx++) {
    const xa = contX + (contW * sIdx) / swags;
    const xb = contX + (contW * (sIdx + 1)) / swags;
    const sag = H * 0.09;
    g.beginPath();
    g.moveTo(xa, contY + H * 0.04);
    g.quadraticCurveTo((xa + xb) / 2, contY + H * 0.04 + sag * 2, xb, contY + H * 0.04);
    g.stroke();
    for (let k = 1; k < 6; k++) {
      const q = k / 6;
      const lx = xa + (xb - xa) * q;
      const ly = contY + H * 0.04 + sag * 4 * q * (1 - q);
      const on = 0.55 + 0.45 * Math.sin(t * 5 + sIdx * 1.7 + k * 2.3);
      const col = [c.main, RED, '#7fd1ff', '#9dff9d', '#ffffff'][(sIdx + k) % 5]!;
      g.globalCompositeOperation = 'lighter';
      glow(g, lx, ly + H * 0.012, H * 0.05, col, 0.6 * on);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(lx, ly + H * 0.014, H * 0.008, H * 0.014, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  // --- cab (cab-over, facing right) ---
  const cx0 = cabX;
  const cy0 = cabY;
  const cw = cabW;
  const ch = cabH;
  const cabPath = () => {
    g.beginPath();
    g.moveTo(cx0, cy0 + ch * 0.1);
    g.quadraticCurveTo(cx0, cy0, cx0 + cw * 0.12, cy0);
    g.lineTo(cx0 + cw * 0.82, cy0);
    g.quadraticCurveTo(cx0 + cw * 0.97, cy0 + ch * 0.02, cx0 + cw, cy0 + ch * 0.16);
    g.lineTo(cx0 + cw, cy0 + ch);
    g.lineTo(cx0, cy0 + ch);
    g.closePath();
  };
  const paint = g.createLinearGradient(0, cy0, 0, cy0 + ch);
  paint.addColorStop(0, '#d23a45');
  paint.addColorStop(0.42, '#a01d2a');
  paint.addColorStop(0.44, '#e8505b');
  paint.addColorStop(0.47, '#a01d2a');
  paint.addColorStop(1, '#5c0f18');
  g.fillStyle = paint;
  cabPath();
  g.fill();
  // rounded front: a highlight running down the front edge
  const edge = g.createLinearGradient(cx0 + cw * 0.85, 0, cx0 + cw, 0);
  edge.addColorStop(0, 'rgba(255,255,255,0)');
  edge.addColorStop(0.6, 'rgba(255,255,255,0.22)');
  edge.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = edge;
  cabPath();
  g.fill();
  // side window with a reflection of the sky
  const wx = cx0 + cw * 0.42;
  const wy = cy0 + ch * 0.1;
  const ww = cw * 0.5;
  const wh = ch * 0.3;
  const glass = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
  glass.addColorStop(0, '#0c1a33');
  glass.addColorStop(0.5, '#2b4f86');
  glass.addColorStop(0.52, '#9cc0f0');
  glass.addColorStop(0.6, '#2b4f86');
  glass.addColorStop(1, '#0c1a33');
  g.fillStyle = glass;
  g.beginPath();
  g.moveTo(wx, wy + wh);
  g.lineTo(wx, wy + wh * 0.15);
  g.quadraticCurveTo(wx, wy, wx + ww * 0.12, wy);
  g.lineTo(wx + ww * 0.92, wy);
  g.lineTo(wx + ww, wy + wh * 0.3);
  g.lineTo(wx + ww, wy + wh);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = Math.max(1, H * 0.01);
  g.stroke();
  // door, handle, steps, mirror
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.beginPath();
  g.moveTo(wx - cw * 0.04, wy - ch * 0.02);
  g.lineTo(wx - cw * 0.04, cy0 + ch * 0.82);
  g.lineTo(cx0 + cw * 0.96, cy0 + ch * 0.82);
  g.stroke();
  g.fillStyle = '#c9ced8';
  g.fillRect(wx + ww * 0.05, cy0 + ch * 0.47, cw * 0.1, ch * 0.02);
  g.fillStyle = '#2a2d33';
  g.fillRect(cx0 + cw * 0.3, cy0 + ch * 0.86, cw * 0.26, ch * 0.03);
  g.fillRect(cx0 + cw * 0.3, cy0 + ch * 0.93, cw * 0.26, ch * 0.03);
  g.strokeStyle = '#2a2d33';
  g.lineWidth = Math.max(1.5, H * 0.015);
  g.beginPath();
  g.moveTo(cx0 + cw * 0.97, cy0 + ch * 0.2);
  g.lineTo(cx0 + cw * 1.07, cy0 + ch * 0.18);
  g.stroke();
  g.fillStyle = '#111318';
  roundRectPath(g, cx0 + cw * 1.04, cy0 + ch * 0.14, cw * 0.05, ch * 0.2, cw * 0.01);
  g.fill();
  // bumper and headlight
  g.fillStyle = '#1b1d22';
  g.fillRect(cx0 + cw * 0.7, cy0 + ch * 0.9, cw * 0.33, ch * 0.1);
  g.fillStyle = '#dfe5ee';
  g.fillRect(cx0 + cw * 0.72, cy0 + ch * 0.9, cw * 0.3, ch * 0.012);
  g.globalCompositeOperation = 'lighter';
  glow(g, cx0 + cw * 0.99, cy0 + ch * 0.83, H * 0.16, '#fff3d0', 0.9);
  // amber roof marker lights
  for (let i = 0; i < 4; i++)
    glow(g, cx0 + cw * (0.25 + i * 0.17), cy0 + ch * 0.015, H * 0.03, '#ffb347', 0.85);
  g.globalCompositeOperation = 'source-over';
  // a little Christmas tree strapped to the roof, with lights
  const tx = cx0 + cw * 0.45;
  const ty = cy0;
  const th = ch * 0.42;
  const tree = g.createLinearGradient(tx - th * 0.3, 0, tx + th * 0.3, 0);
  tree.addColorStop(0, '#1d5a35');
  tree.addColorStop(0.5, '#2f8a52');
  tree.addColorStop(1, '#174a2c');
  g.fillStyle = tree;
  for (let k = 0; k < 3; k++) {
    const yb = ty - th * (0.05 + k * 0.28);
    const half = th * (0.34 - k * 0.08);
    g.beginPath();
    g.moveTo(tx - half, yb);
    g.lineTo(tx, yb - th * 0.42);
    g.lineTo(tx + half, yb);
    g.closePath();
    g.fill();
  }
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 9; k++) {
    const q = hash(k + 50);
    const yy = ty - th * (0.1 + q * 0.75);
    const half = th * 0.3 * (1 - q * 0.8);
    glow(
      g,
      tx + (hash(k + 70) - 0.5) * 2 * half,
      yy,
      H * 0.025,
      [c.main, RED, '#ffffff'][k % 3]!,
      0.6 + 0.4 * Math.sin(t * 4 + k),
    );
  }
  glow(g, tx, ty - th * 1.0, H * 0.06, c.main, 1);
  g.globalCompositeOperation = 'source-over';
  // exhaust stack behind the cab, with steam while it drives
  const ex = cx0 - L * 0.012;
  const stack = g.createLinearGradient(ex - H * 0.02, 0, ex + H * 0.02, 0);
  stack.addColorStop(0, '#7d8592');
  stack.addColorStop(0.5, '#f2f4f8');
  stack.addColorStop(1, '#6b7380');
  g.fillStyle = stack;
  g.fillRect(ex - H * 0.02, cy0 - ch * 0.12, H * 0.04, ch * 0.75);
  for (let i = 0; i < 6; i++) {
    const q = (t * (0.8 + speed * 0.4) + i / 6) % 1;
    const a = (0.12 + 0.08 * Math.min(1, speed)) * (1 - q);
    const sg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    sg.addColorStop(0, `rgba(225,232,245,${a})`);
    sg.addColorStop(1, 'rgba(225,232,245,0)');
    g.save();
    g.translate(ex - q * L * 0.08 * (0.3 + speed), cy0 - ch * 0.14 - q * H * 0.5);
    const rr = H * (0.04 + q * 0.12);
    g.scale(rr, rr);
    g.fillStyle = sg;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  // wheels (two at the back of the trailer, one under the cab) and snow spray while moving
  const blur = Math.min(1, speed);
  for (const wxp of [contX + contW * 0.14, contX + contW * 0.3, cabX + cabW * 0.55]) {
    wheel(g, wxp, axleY, R, roll, blur);
    // mudguard
    g.fillStyle = '#121418';
    g.beginPath();
    g.arc(wxp, axleY, R * 1.12, Math.PI, Math.PI * 2);
    g.lineTo(wxp + R * 1.12, axleY - R * 0.9);
    g.closePath();
    g.fill();
    if (speed > 0.15)
      for (let k = 0; k < 10; k++) {
        const q = (t * 3 + k / 10 + hash(wxp + k)) % 1;
        const px = wxp - R * (1 + q * 3) * (0.6 + 0.4 * hash(k));
        const py = ground - R * (0.2 + Math.sin(q * Math.PI) * 0.9 * hash(k + 9));
        g.fillStyle = `rgba(240,246,255,${0.6 * (1 - q) * Math.min(1, speed)})`;
        g.beginPath();
        g.arc(px, py, R * (0.05 + q * 0.06), 0, Math.PI * 2);
        g.fill();
      }
  }

  deliveryStamp(g, c, t, dur, TIN, TOUT, contX, contY, contW, H);
}

// ---------------------------------------------------------------------------
// Firework: rockets rise with a glittering trail, burst into shells of sparks that leave streaks,
// droop under gravity, change colour and crackle out (brightness rises gently – no flashes).
// ---------------------------------------------------------------------------

/** The name in gold with the wish under it (no name: the wish in gold alone). */
export function signature(
  g: CanvasRenderingContext2D,
  w: number,
  y: number,
  u: number,
  name: string,
  wish: string,
  a: number,
  c: CardColors,
): void {
  const big = name || wish;
  const small = name ? wish.toUpperCase() : '';
  if (!big || a <= 0.01) return;
  const fs = u * 0.1;
  g.save();
  g.font = `italic 600 ${fs}px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const gr = g.createLinearGradient(0, y - fs * 0.5, 0, y + fs * 0.5);
  gr.addColorStop(0, rgba(c.hi, a));
  gr.addColorStop(0.55, rgba(c.main, a));
  gr.addColorStop(1, rgba(c.deep, a));
  g.shadowColor = rgba(c.main, 0.8 * a);
  g.shadowBlur = fs * 0.35;
  g.fillStyle = gr;
  g.fillText(big, w / 2, y, w * 0.85);
  g.shadowBlur = 0;
  g.font = `500 ${u * 0.028}px ${SANS}`;
  (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(u * 0.005).toFixed(1)}px`;
  g.fillStyle = rgba(c.hi, 0.85 * a);
  if (small) g.fillText(small, w / 2, y + fs * 0.8, w * 0.85);
  g.restore();
}

function drawFirework(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  u: number,
  name: string,
  wish: string,
  t: number,
  out: number,
  c: CardColors,
): void {
  const shells = [
    { t0: 0.1, x: 0.28, y: 0.3, cols: [c.main, c.hi], n: 70 },
    { t0: 1.0, x: 0.72, y: 0.26, cols: ['#ff6b7a', '#ffd0d6'], n: 64 },
    { t0: 1.9, x: 0.5, y: 0.2, cols: ['#ffffff', '#bfe0ff'], n: 80 },
    { t0: 3.0, x: 0.36, y: 0.24, cols: [c.main, '#ff6b7a'], n: 60 },
    { t0: 3.6, x: 0.64, y: 0.32, cols: [c.hi, c.main], n: 60 },
  ];
  const RISE = 0.9;
  const LIFE = 2.8;
  const G = u * 0.09; // gravity (px/s²)
  g.globalCompositeOperation = 'lighter';
  shells.forEach((sh, si) => {
    const lt = t - sh.t0;
    if (lt < 0 || lt > RISE + LIFE) return;
    const bx = w * sh.x;
    const by = h * sh.y;
    if (lt < RISE) {
      // the rocket: rising, slowing, a trail of glitter behind it
      const k = lt / RISE;
      const ry = h * 1.02 - (h * 1.02 - by) * (1 - Math.pow(1 - k, 2));
      const sway = Math.sin(k * 6 + si) * u * 0.004;
      glow(g, bx + sway, ry, u * 0.018, c.hi, 0.95);
      for (let i = 1; i < 14; i++) {
        const kk = Math.max(0, k - i * 0.025);
        const ty = h * 1.02 - (h * 1.02 - by) * (1 - Math.pow(1 - kk, 2));
        glow(
          g,
          bx + (hash(si * 50 + i) - 0.5) * u * 0.01,
          ty + i * u * 0.002,
          u * 0.008,
          c.main,
          (1 - i / 14) * 0.8,
        );
      }
      return;
    }
    const at = lt - RISE;
    const life = 1 - at / LIFE;
    // the burst: a soft light in the middle at first
    glow(g, bx, by, u * 0.3 * Math.min(1, at * 3), sh.cols[0]!, 0.18 * Math.max(0, 1 - at * 1.6));
    for (let i = 0; i < sh.n; i++) {
      const ang = (i / sh.n) * Math.PI * 2 + hash(si * 97 + i) * 0.15;
      const sp = u * (0.55 + hash(si * 31 + i) * 0.2) * (i % 7 === 0 ? 0.6 : 1);
      // position with drag (slows down) and gravity
      const pos = (tt: number) => {
        const d = (1 - Math.exp(-tt * 2.2)) / 2.2;
        return [bx + Math.cos(ang) * sp * d, by + Math.sin(ang) * sp * d + 0.5 * G * tt * tt] as const;
      };
      const [x, y] = pos(at);
      const col = at < 1.2 ? sh.cols[0]! : sh.cols[1]!;
      // a streak behind each spark
      const [px, py] = pos(Math.max(0, at - 0.3));
      const sg = g.createLinearGradient(px, py, x, y);
      sg.addColorStop(0, rgba(col, 0));
      sg.addColorStop(1, rgba(col, 0.75 * life * out));
      g.strokeStyle = sg;
      g.lineWidth = Math.max(1, u * 0.0045 * life);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(x, y);
      g.stroke();
      // head of the spark, crackling (twinkling) towards the end
      const crackle = at > LIFE * 0.55 ? 0.35 + 0.65 * Math.max(0, Math.sin(at * 38 + i * 2.1)) : 1;
      const open = Math.min(1, at * 2.5);
      glow(g, x, y, u * 0.008 * (0.6 + life), '#ffffff', life * crackle * out * (0.4 + 0.6 * open));
      glow(g, x, y, u * 0.022 * life * open, col, 0.45 * life * crackle * out);
    }
  });
  g.globalCompositeOperation = 'source-over';
  signature(g, w, h * 0.72, u, name, wish, easeOut((t - 1.4) / 0.8) * out, c);
}
