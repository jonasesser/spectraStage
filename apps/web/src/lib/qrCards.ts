/**
 * Printable guest QR codes: a modern QR code (round dots, rounded eyes, colour gradient, logo or
 * emblem in the middle) and an A4 sheet with 20 cut-out cards ("Send your wishes") with crop marks,
 * in the winter theme's night blue and gold. The sheet is printed from the controller itself
 * (browser print → "Save as PDF" or straight to the printer).
 */
import QRCode from 'qrcode';

/** Colours of the code's dots; the card and the code's field are chosen separately. */
export type QrStyleId = 'logo' | 'verlauf' | 'blau' | 'gold' | 'klassisch';
export type CardBg = 'dark' | 'light';
/** The field directly behind the code (also its quiet zone). */
export type FieldBg = 'light' | 'dark';

export interface QrStyle {
  /** card background */
  card: CardBg;
  /** the field behind the code */
  field: FieldBg;
  /** its colour */
  panel: string;
  /** round dots or classic squares */
  modern: boolean;
  dots: string[];
  eye: string[];
  eyeIn: string[];
  /** colour of the round patch behind the logo (default: the panel's) */
  holeBg?: string;
}

interface Inks {
  dots: string[];
  eye: string[];
  eyeIn: string[];
}

/** Dot colours per field: dark inks on the light field, bright inks on the night-blue field. */
const INKS: Record<Exclude<QrStyleId, 'logo'>, Record<FieldBg, Inks>> = {
  verlauf: {
    light: {
      dots: ['#071a3a', '#16386f', '#7a5a22', '#9c7130'],
      eye: ['#0a1d3d', '#8a6224'],
      eyeIn: ['#0a1d3d', '#9c7130'],
    },
    dark: {
      dots: ['#cfe0ff', '#a9c4f0', '#f0cf8c', '#e9c37a'],
      eye: ['#e3ecff', '#e9c37a'],
      eyeIn: ['#cfe0ff', '#f0cf8c'],
    },
  },
  blau: {
    light: {
      dots: ['#06142e', '#123a7a', '#2457a8'],
      eye: ['#a77a32', '#8a6224'],
      eyeIn: ['#0a1d3d', '#123a7a'],
    },
    dark: {
      dots: ['#ffffff', '#cfe0ff', '#9fc4ff'],
      eye: ['#e9c37a', '#d6a85a'],
      eyeIn: ['#ffffff', '#cfe0ff'],
    },
  },
  gold: {
    light: {
      dots: ['#5c3f12', '#8a6224', '#a77a32'],
      eye: ['#0a1d3d', '#16386f'],
      eyeIn: ['#5c3f12', '#8a6224'],
    },
    dark: {
      dots: ['#fff1d2', '#f0cf8c', '#d6a85a'],
      eye: ['#fff1d2', '#d6a85a'],
      eyeIn: ['#fff1d2', '#e9c37a'],
    },
  },
  klassisch: {
    light: { dots: ['#06101f'], eye: ['#06101f'], eyeIn: ['#06101f'] },
    dark: { dots: ['#fff1d2'], eye: ['#fff1d2'], eyeIn: ['#fff1d2'] },
  },
};

const PANEL: Record<FieldBg, Record<CardBg, string>> = {
  light: { dark: '#fffdf7', light: '#ffffff' },
  dark: { dark: '#081630', light: '#0a1d3d' },
};

/**
 * Dot colours, card and field combine freely. 'logo' builds its gradient from the logo's raw
 * colours, darkened for the light field or brightened for the dark one so phones still read it.
 */
export function styleFor(
  id: QrStyleId,
  logoColors: string[] | null,
  card: CardBg = 'dark',
  field: FieldBg = 'light',
): QrStyle {
  const panel = PANEL[field][card];
  if (id !== 'logo') {
    const ink = (INKS[id] ?? INKS.verlauf)[field];
    return { card, field, panel, modern: id !== 'klassisch', ...ink };
  }
  if (!logoColors || !logoColors.length) return { card, field, panel, modern: true, ...INKS.verlauf[field] };
  const c = logoColors.map((h) => (field === 'light' ? darkInk(h) : brightInk(h)));
  const a = c[0]!,
    b = c[c.length - 1]!;
  return { card, field, panel, modern: true, dots: c, eye: [a, b], eyeIn: [a, b] };
}

const HOLE = 9; // modules kept free in the middle (~7 % of a version-4 code; level H restores 30 %)

/** A four-pointed star path centred on (cx, cy). */
function star(cx: number, cy: number, r: number, fill: string, op = 1): string {
  const k = r * 0.16;
  return `<path d="M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}z" fill="${fill}" opacity="${op}"/>`;
}

let uid = 0;

/** The QR code as an SVG string (viewBox in modules, no quiet zone; the card's panel provides it). */
export function qrCodeSvg(text: string, st: QrStyle, logo: string | null): string {
  const id = `ssqr${uid++}`;
  const stops = (arr: string[]) =>
    arr
      .map((col, k) => `<stop offset="${arr.length > 1 ? k / (arr.length - 1) : 0}" stop-color="${col}"/>`)
      .join('');
  if (!st.modern) {
    const q = QRCode.create(text, { errorCorrectionLevel: 'Q' });
    const n = q.modules.size;
    let d = '';
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) if (q.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="${st.dots[0]}" d="${d}"/></svg>`;
  }
  const q = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const n = q.modules.size;
  const c = n / 2;
  const h0 = Math.floor((n - HOLE) / 2);
  const h1 = h0 + HOLE;
  const inEye = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  let dots = '';
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!q.modules.get(x, y) || inEye(x, y)) continue;
      if (x >= h0 && x < h1 && y >= h0 && y < h1) continue;
      dots += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.43"/>`;
    }
  const eye = (x: number, y: number) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="url(#${id}e)" stroke-width="1"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.95" fill="url(#${id}i)"/>`;
  const r = HOLE / 2 - 0.35;
  const emblem = logo
    ? `<circle cx="${c}" cy="${c}" r="${r}" fill="${st.holeBg ?? st.panel}"/>${
        st.holeBg && st.holeBg.toLowerCase() !== st.panel.toLowerCase()
          ? `<circle cx="${c}" cy="${c}" r="${r - 0.14}" fill="none" stroke="url(#${id}e)" stroke-width="0.28"/>`
          : ''
      }<image href="${logo}" x="${c - r * 0.8}" y="${c - r * 0.8}" width="${r * 1.6}" height="${r * 1.6}" preserveAspectRatio="xMidYMid meet"/>`
    : `<circle cx="${c}" cy="${c}" r="${r}" fill="${st.panel}"/><circle cx="${c}" cy="${c}" r="${r - 0.45}" fill="none" stroke="url(#${id}e)" stroke-width="0.28"/>` +
      star(c, c, r * 0.62, `url(#${id}i)`);
  const grad = (suffix: string, cols: string[]) =>
    `<linearGradient id="${id}${suffix}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${n}" y2="${n}">${stops(cols)}</linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"><defs>${grad('d', st.dots)}${grad('e', st.eye)}${grad('i', st.eyeIn)}</defs><g fill="url(#${id}d)">${dots}</g>${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}${emblem}</svg>`;
}

/** Printed size of one module in mm (cards: 25 mm modern, 23 mm classic). */
export function moduleMm(text: string, st: QrStyle): number {
  const n = QRCode.create(text, { errorCorrectionLevel: st.modern ? 'H' : 'Q' }).modules.size;
  return (st.modern ? 25 : 23) / n;
}

/** The QR code alone on its panel (with quiet zone), e.g. to download as a file. */
export function qrStandaloneSvg(text: string, st: QrStyle, logo: string | null): string {
  const inner = qrCodeSvg(text, st, logo);
  const n = Number(/viewBox="0 0 (\d+)/.exec(inner)?.[1] ?? 33);
  const pad = st.modern ? 3.2 : 4;
  const size = n + 2 * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 20}" height="${size * 20}"><rect width="${size}" height="${size}" rx="${st.modern ? 2.4 : 0}" fill="${st.panel}"/><svg x="${pad}" y="${pad}" width="${n}" height="${n}"${inner.slice(4)}</svg>`;
}

// ---- logo colours ----

function lum(r: number, g: number, b: number): number {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** Darkens a colour until it has at least 4.5:1 contrast on white (so a phone still reads it). */
const rgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/** Darkens a colour until it has at least ~4.5:1 contrast on white. */
export function darkInk(h: string): string {
  const [r, g, b] = rgb(h);
  let k = 1;
  while (lum(r * k, g * k, b * k) > 0.18 && k > 0.05) k -= 0.04;
  return hex(r * k, g * k, b * k);
}

/** Lightens a colour (towards white, keeping its hue) until it has ~5:1 contrast on night blue. */
export function brightInk(h: string): string {
  const [r, g, b] = rgb(h);
  let t = 0;
  const mix = (v: number) => v + (255 - v) * t;
  while (lum(mix(r), mix(g), mix(b)) < 0.3 && t < 1) t += 0.03;
  return hex(mix(r), mix(g), mix(b));
}

/**
 * The logo's main colours (up to 3, most frequent first, white / grey / transparent ignored),
 * as they are (styleFor adapts them to the field).
 */
export async function logoColors(dataUrl: string): Promise<string[]> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const S = 96;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const sc = Math.min(S / (img.naturalWidth || S), S / (img.naturalHeight || S));
  g.drawImage(img, 0, 0, (img.naturalWidth || S) * sc, (img.naturalHeight || S) * sc);
  const px = g.getImageData(0, 0, S, S).data;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < px.length; i += 4) {
    const [r, gg, b, a] = [px[i]!, px[i + 1]!, px[i + 2]!, px[i + 3]!];
    if (a < 160) continue;
    const mx = Math.max(r, gg, b),
      mn = Math.min(r, gg, b);
    if (mx > 235 && mn > 235) continue; // white
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    if (sat < 0.18 && mx > 60) continue; // greys (keep near-black)
    const key = ((r >> 5) << 6) | ((gg >> 5) << 3) | (b >> 5);
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += gg;
    e.b += b;
    bins.set(key, e);
  }
  const sorted = [...bins.values()].filter((e) => e.n > 6).sort((a, b) => b.n - a.n);
  const picked: [number, number, number][] = [];
  for (const e of sorted) {
    const c: [number, number, number] = [e.r / e.n, e.g / e.n, e.b / e.n];
    if (picked.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < 70)) continue;
    picked.push(c);
    if (picked.length === 3) break;
  }
  return picked.map(([r, g, b]) => hex(r, g, b));
}

/**
 * The logo cut to its visible part (transparent / white borders removed), as a PNG data URL, with
 * its aspect; null if the picture is empty.
 */
export async function trimLogo(dataUrl: string): Promise<{ url: string; aspect: number } | null> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const W = img.naturalWidth || 1,
    H = img.naturalHeight || 1;
  const sc = Math.min(1, 1024 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * sc)),
    h = Math.max(1, Math.round(H * sc));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3]! < 24) continue;
      if (px[i]! > 245 && px[i + 1]! > 245 && px[i + 2]! > 245 && px[i + 3]! > 250 && (x === 0 || y === 0))
        continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  if (x1 < 0) return null;
  const cw = x1 - x0 + 1,
    ch = y1 - y0 + 1;
  if (cw < 4 || ch < 4) return null;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(cv, x0, y0, cw, ch, 0, 0, cw, ch);
  return { url: out.toDataURL('image/png'), aspect: cw / ch };
}

// ---- the A4 sheet ----

const PAGE_W = 210,
  PAGE_H = 297,
  CW = 46, // card design size in mm (scaled up for fewer cards per sheet)
  CH = 54,
  BLEED = 2,
  MAX_W = 184, // the grid's room on A4 (crop marks and printer margins outside it)
  MAX_H = 270;

/** Cards per A4 sheet: columns × rows. */
export const SHEET_LAYOUTS = [
  { id: '20', cols: 4, rows: 5 },
  { id: '12', cols: 3, rows: 4 },
  { id: '6', cols: 2, rows: 3 },
  { id: '4', cols: 2, rows: 2 },
  { id: '1', cols: 1, rows: 1 },
] as const;
export type SheetLayoutId = (typeof SHEET_LAYOUTS)[number]['id'];

/** Card size (mm) and QR code size (mm) for a layout. */
export function layoutSize(id: SheetLayoutId): { scale: number; w: number; h: number; qr: number } {
  const l = SHEET_LAYOUTS.find((x) => x.id === id) ?? SHEET_LAYOUTS[0];
  const scale = Math.min(MAX_W / (l.cols * CW), MAX_H / (l.rows * CH));
  return { scale, w: CW * scale, h: CH * scale, qr: 25 * scale };
}
const SPRINKLE = [
  [3.9, 19.5, 0.5, 0.6],
  [42.3, 17, 0.6, 0.7],
  [3.2, 33, 0.35, 0.45],
  [43, 37.5, 0.45, 0.5],
  [4.6, 41.5, 0.3, 0.35],
  [41.6, 26.5, 0.3, 0.35],
] as const;

export interface CardTexts {
  head: string;
  steps: string;
}

/** One card (46 × 54 mm) as HTML. */
export function cardHtml(url: string, st: QrStyle, logo: string | null, t: CardTexts): string {
  const dark = st.card === 'dark';
  const gold = dark ? '#e9c37a' : '#a77a32';
  const stars = SPRINKLE.map(([x, y, r, o]) => star(x, y, r * 1.6, gold, dark ? o : o * 0.8)).join('');
  const i = 2.4,
    l = 2.6;
  const corners = [
    `M${i} ${i + l}V${i}H${i + l}`,
    `M${CW - i - l} ${i}H${CW - i}V${i + l}`,
    `M${i} ${CH - i - l}V${CH - i}H${i + l}`,
    `M${CW - i - l} ${CH - i}H${CW - i}V${CH - i - l}`,
  ]
    .map((p) => `<path d="${p}" fill="none" stroke="${gold}" stroke-width="0.22" opacity="0.72"/>`)
    .join('');
  const label = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<div class="ssq-card ssq-${st.card}">
<svg class="ssq-deco" viewBox="0 0 ${CW} ${CH}">${stars}${corners}</svg>
<div class="ssq-head">${esc(t.head)}</div>
<div class="ssq-rule"><span></span><svg viewBox="-2 -2 4 4">${star(0, 0, 1.6, gold)}</svg><span></span></div>
<div class="ssq-panel ${st.modern ? 'ssq-modern' : ''} ssq-field-${st.field}" style="background:${st.panel}">${qrCodeSvg(url, st, logo)}</div>
<div class="ssq-steps">${esc(t.steps)}</div>
<div class="ssq-url">${esc(label)}</div>
</div>`;
}

/** Styles for cards and sheet (scoped with the ssq- prefix). */
export const SHEET_CSS = `
.ssq-card{position:relative;width:${CW}mm;height:${CH}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;padding-bottom:0.4mm;overflow:hidden;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ssq-card *{box-sizing:border-box;margin:0;padding:0}
.ssq-card.ssq-dark{background:radial-gradient(ellipse 70% 55% at 50% 52%,#123063 0%,#0a1d3d 45%,#06101f 100%);color:#fff1d2}
.ssq-card.ssq-light{background:radial-gradient(ellipse 75% 60% at 50% 50%,#fffdf8 0%,#fbf6ea 60%,#f3ead3 100%);color:#0b1d3a}
.ssq-deco{position:absolute;inset:0;width:100%;height:100%}
.ssq-head{position:relative;font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;font-weight:600;font-size:14.2pt;line-height:1.05;white-space:nowrap}
.ssq-card.ssq-dark .ssq-head{background:linear-gradient(180deg,#fff1d2 0%,#f0cf8c 45%,#d6a85a 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.ssq-rule{position:relative;display:flex;align-items:center;gap:1.1mm;margin:1.3mm 0 2.3mm;width:19mm}
.ssq-rule span{flex:1;height:0.18mm;background:linear-gradient(90deg,transparent,#c99a4c)}
.ssq-rule span:last-child{background:linear-gradient(90deg,#c99a4c,transparent)}
.ssq-rule svg{width:2.1mm;height:2.1mm}
.ssq-panel{position:relative;width:${23 + 2 * (23 / 29) * 4}mm;height:${23 + 2 * (23 / 29) * 4}mm;padding:${(23 / 29) * 4}mm;border-radius:1.6mm}
.ssq-panel.ssq-modern{width:${25 + 2 * (25 / 33) * 3.2}mm;height:${25 + 2 * (25 / 33) * 3.2}mm;padding:${(25 / 33) * 3.2}mm;border-radius:2.2mm}
.ssq-panel.ssq-field-dark{box-shadow:0 0 0 0.3mm #e9c37a,0 0 0 0.65mm #0a1d3d,0 0 0 0.8mm rgba(233,195,122,0.55)!important}
.ssq-card.ssq-dark .ssq-panel{box-shadow:0 0 0 0.3mm #e9c37a,0 0 0 0.65mm #0a1d3d,0 0 0 0.8mm rgba(233,195,122,0.55)}
.ssq-card.ssq-light .ssq-panel{box-shadow:0 0 0 0.3mm #a77a32}
.ssq-panel>svg{display:block;width:100%;height:100%}
.ssq-steps{position:relative;margin-top:2.6mm;font-family:Montserrat,Arial,sans-serif;font-weight:600;font-size:4.1pt;letter-spacing:0.42pt;text-transform:uppercase;white-space:nowrap}
.ssq-card.ssq-dark .ssq-steps{color:#e9c37a}
.ssq-card.ssq-light .ssq-steps{color:#8a6224}
.ssq-url{position:relative;margin-top:0.9mm;font-family:Montserrat,Arial,sans-serif;font-weight:500;font-size:4.1pt;letter-spacing:0.12pt;white-space:nowrap;max-width:40mm;overflow:hidden;text-overflow:ellipsis}
.ssq-card.ssq-dark .ssq-url{color:rgba(255,241,210,0.72)}
.ssq-card.ssq-light .ssq-url{color:rgba(11,29,58,0.7)}
.ssq-page{position:relative;width:${PAGE_W}mm;height:${PAGE_H}mm;overflow:hidden;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ssq-bleed{position:absolute}
.ssq-grid{position:absolute;display:grid}
.ssq-cell{position:relative;overflow:hidden}
.ssq-cell>.ssq-card{transform-origin:0 0}
.ssq-marks{position:absolute;inset:0;width:100%;height:100%}`;

/** The A4 sheet: cards in the chosen layout, crop marks outside a 2 mm bleed. */
export function sheetHtml(
  url: string,
  st: QrStyle,
  logo: string | null,
  t: CardTexts,
  layout: SheetLayoutId = '20',
): string {
  const l = SHEET_LAYOUTS.find((x) => x.id === layout) ?? SHEET_LAYOUTS[0];
  const { scale, w, h } = layoutSize(l.id);
  const COLS = l.cols,
    ROWS = l.rows;
  const GX = (PAGE_W - COLS * w) / 2,
    GY = (PAGE_H - ROWS * h) / 2;
  const off = BLEED + 1.2,
    len = 5;
  let m = '';
  for (let k = 0; k <= COLS; k++) {
    const x = GX + k * w;
    m += `<line x1="${x}" y1="${GY - off - len}" x2="${x}" y2="${GY - off}"/><line x1="${x}" y1="${GY + ROWS * h + off}" x2="${x}" y2="${GY + ROWS * h + off + len}"/>`;
  }
  for (let k = 0; k <= ROWS; k++) {
    const y = GY + k * h;
    m += `<line x1="${GX - off - len}" y1="${y}" x2="${GX - off}" y2="${y}"/><line x1="${GX + COLS * w + off}" y1="${y}" x2="${GX + COLS * w + off + len}" y2="${y}"/>`;
  }
  const card = cardHtml(url, st, logo, t).replace(
    '<div class="ssq-card',
    `<div style="transform:scale(${scale})" class="ssq-card`,
  );
  const cell = `<div class="ssq-cell" style="width:${w}mm;height:${h}mm">${card}</div>`;
  return `<div class="ssq-page"><div class="ssq-bleed" style="left:${GX - BLEED}mm;top:${GY - BLEED}mm;width:${COLS * w + 2 * BLEED}mm;height:${ROWS * h + 2 * BLEED}mm;background:${st.card === 'dark' ? '#071226' : '#fbf6ea'}"></div>
<div class="ssq-grid" style="left:${GX}mm;top:${GY}mm;grid-template-columns:repeat(${COLS},${w}mm);grid-template-rows:repeat(${ROWS},${h}mm)">${Array.from({ length: COLS * ROWS }, () => cell).join('')}</div>
<svg class="ssq-marks" viewBox="0 0 ${PAGE_W} ${PAGE_H}" stroke="#000" stroke-width="0.15">${m}</svg></div>`;
}

/** Prints the sheet from this page (the controller's own fonts are already loaded here). */
export async function printSheet(html: string): Promise<void> {
  const root = document.createElement('div');
  root.id = 'ssq-print';
  root.innerHTML = html;
  const style = document.createElement('style');
  style.textContent = `${SHEET_CSS}
#ssq-print{position:fixed;left:-10000px;top:0}
@media print{@page{size:A4;margin:0}html,body{margin:0!important;padding:0!important;background:#fff!important}
body>*:not(#ssq-print){display:none!important}#ssq-print{position:static;left:0}}`;
  document.head.appendChild(style);
  document.body.appendChild(root);
  const done = () => {
    root.remove();
    style.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  await document.fonts.ready;
  window.print();
}
