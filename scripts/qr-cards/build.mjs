// Builds the printable QR card sheets (A4, 4x5 cards with crop marks) as PDF via Chromium.
import QRCode from 'qrcode';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL_TARGET = process.env.QR_URL || 'https://meet.dpworld.com/wishes';
const URL_LABEL = URL_TARGET.replace(/^https?:\/\//, '');
const OUT = process.argv[2] || '.';

const font = (p) => readFileSync(`node_modules/@fontsource/${p}`).toString('base64');
const fonts = `
@font-face{font-family:Cormorant;font-style:italic;font-weight:600;src:url(data:font/woff2;base64,${font('cormorant-garamond/files/cormorant-garamond-latin-600-italic.woff2')})}
@font-face{font-family:Cormorant;font-style:normal;font-weight:600;src:url(data:font/woff2;base64,${font('cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff2')})}
@font-face{font-family:Montserrat;font-weight:500;src:url(data:font/woff2;base64,${font('montserrat/files/montserrat-latin-500-normal.woff2')})}
@font-face{font-family:Montserrat;font-weight:600;src:url(data:font/woff2;base64,${font('montserrat/files/montserrat-latin-600-normal.woff2')})}`;

// QR as crisp vector paths (one path, no anti-aliasing seams), error correction Q
const qr = QRCode.create(URL_TARGET, { errorCorrectionLevel: 'Q' });
const N = qr.modules.size;
let d = '';
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
const qrSvg = (color) =>
  `<svg viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges"><path fill="${color}" d="${d}"/></svg>`;


// ---- modern QR: round dots, rounded finder eyes, gradient, emblem/logo in the middle (ECC H) ----
const LOGO = process.env.LOGO ? readFileSync(process.env.LOGO) : null;
const LOGO_MIME = process.env.LOGO?.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
const qrH = QRCode.create(URL_TARGET, { errorCorrectionLevel: 'H' });
const M = qrH.modules.size;
const HOLE = 9; // modules kept free in the middle (~7 % of the area, ECC H restores 30 %)
let uid = 0;
function modernQr(st) {
  const id = `g${uid++}`;
  const c = M / 2, h0 = Math.floor((M - HOLE) / 2), h1 = h0 + HOLE;
  const inFinder = (x, y) => (x < 7 && y < 7) || (x >= M - 7 && y < 7) || (x < 7 && y >= M - 7);
  let dots = '';
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      if (!qrH.modules.get(x, y) || inFinder(x, y)) continue;
      if (x >= h0 && x < h1 && y >= h0 && y < h1) continue;
      dots += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${st.dot}"/>`;
    }
  const eye = (x, y) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="url(#${id}e)" stroke-width="1"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.95" fill="url(#${id}i)"/>`;
  const stops = (arr) => arr.map((col, k) => `<stop offset="${k / (arr.length - 1)}" stop-color="${col}"/>`).join('');
  const r = HOLE / 2 - 0.35;
  const emblem = LOGO
    ? `<circle cx="${c}" cy="${c}" r="${r}" fill="${st.holeBg}"/><image href="data:${LOGO_MIME};base64,${LOGO.toString('base64')}" x="${c - r * 0.78}" y="${c - r * 0.78}" width="${r * 1.56}" height="${r * 1.56}" preserveAspectRatio="xMidYMid meet"/>`
    : `<circle cx="${c}" cy="${c}" r="${r}" fill="${st.holeBg}"/><circle cx="${c}" cy="${c}" r="${r - 0.45}" fill="none" stroke="url(#${id}e)" stroke-width="0.28"/>` +
      star(c, c, r * 0.62, `url(#${id}i)`);
  return `<svg viewBox="0 0 ${M} ${M}"><defs>
<linearGradient id="${id}d" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${M}" y2="${M}">${stops(st.dots)}</linearGradient>
<linearGradient id="${id}e" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${M}" y2="${M}">${stops(st.eye)}</linearGradient>
<linearGradient id="${id}i" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${M}" y2="${M}">${stops(st.eyeIn)}</linearGradient>
</defs><g fill="url(#${id}d)">${dots}</g>${eye(0, 0)}${eye(M - 7, 0)}${eye(0, M - 7)}${emblem}</svg>`;
}
const STYLES = {
  // navy to gold along the diagonal: the show's two colours in one code
  verlauf: { card: 'dark', panel: '#fffdf7', dot: 0.43, dots: ['#071a3a', '#16386f', '#7a5a22', '#9c7130'], eye: ['#0a1d3d', '#8a6224'], eyeIn: ['#0a1d3d', '#9c7130'], holeBg: '#fffdf7' },
  // deep blue gradient with gold eyes
  blau: { card: 'dark', panel: '#fffdf7', dot: 0.43, dots: ['#06142e', '#123a7a', '#2457a8'], eye: ['#a77a32', '#8a6224'], eyeIn: ['#0a1d3d', '#123a7a'], holeBg: '#fffdf7' },
  // gold dots on night blue (inverted)
  gold: { card: 'dark', panel: '#081630', dot: 0.42, dots: ['#fff1d2', '#f0cf8c', '#d6a85a'], eye: ['#fff1d2', '#d6a85a'], eyeIn: ['#fff1d2', '#e9c37a'], holeBg: '#081630' },
  // light card, navy to gold
  hell: { card: 'light', panel: '#ffffff', dot: 0.43, dots: ['#071a3a', '#16386f', '#7a5a22', '#9c7130'], eye: ['#0a1d3d', '#8a6224'], eyeIn: ['#0a1d3d', '#9c7130'], holeBg: '#ffffff' },
};

// geometry in mm
const PAGE_W = 210, PAGE_H = 297, COLS = 4, ROWS = 5, CW = 46, CH = 54, BLEED = 2;
const GX = (PAGE_W - COLS * CW) / 2, GY = (PAGE_H - ROWS * CH) / 2;
const QR = 23; // printed QR code size (without quiet zone)
const QUIET = (QR / N) * 4; // 4-module quiet zone
const PANEL = QR + 2 * QUIET;
const QRM = 25, QUIETM = (25 / M) * 3.2;

// a small four-pointed star
const star = (cx, cy, r, fill, op = 1) =>
  `<path d="M${cx} ${cy - r}Q${cx + r * 0.16} ${cy - r * 0.16} ${cx + r} ${cy}Q${cx + r * 0.16} ${cy + r * 0.16} ${cx} ${cy + r}Q${cx - r * 0.16} ${cy + r * 0.16} ${cx - r} ${cy}Q${cx - r * 0.16} ${cy - r * 0.16} ${cx} ${cy - r}z" fill="${fill}" opacity="${op}"/>`;

// fixed sprinkle of tiny stars (same on every card, kept clear of the QR panel)
const sprinkle = [
  [3.9, 19.5, 0.5, 0.6], [42.3, 17, 0.6, 0.7], [3.2, 33, 0.35, 0.45], [43, 37.5, 0.45, 0.5],
  [4.6, 41.5, 0.3, 0.35], [41.6, 26.5, 0.3, 0.35],
];

function card(v, styleName) {
  const st = styleName ? STYLES[styleName] : null;
  if (st) v = st.card;
  const dark = v === 'dark';
  const gold = dark ? '#e9c37a' : '#a77a32';
  const stars = sprinkle.map(([x, y, r, o]) => star(x, y, r * 1.6, gold, dark ? o : o * 0.8)).join('');
  // corner flourishes (thin gold angles, inset so a slightly off cut stays invisible)
  const i = 2.4, l = 2.6;
  const corners = [
    `M${i} ${i + l}V${i}H${i + l}`, `M${CW - i - l} ${i}H${CW - i}V${i + l}`,
    `M${i} ${CH - i - l}V${CH - i}H${i + l}`, `M${CW - i - l} ${CH - i}H${CW - i}V${CH - i - l}`,
  ].map((p) => `<path d="${p}" fill="none" stroke="${gold}" stroke-width="0.22" opacity="${dark ? 0.75 : 0.7}"/>`).join('');
  return `<div class="card ${v}">
  <svg class="deco" viewBox="0 0 ${CW} ${CH}">${stars}${corners}</svg>
  <div class="head">Send your wishes</div>
  <div class="rule"><span></span><svg viewBox="-2 -2 4 4">${star(0, 0, 1.6, gold)}</svg><span></span></div>
  <div class="panel${st ? ' modern' : ''}"${st ? ` style="background:${st.panel}"` : ''}>${st ? modernQr(st) : qrSvg(dark ? '#06101f' : '#0b1d3a')}</div>
  <div class="steps">Scan · Write · See it on the wall</div>
  <div class="url">${URL_LABEL}</div>
</div>`;
}

function marks() {
  // crop marks on all grid lines, outside the bleed
  const c = '#000', w = 0.15, off = BLEED + 1.2, len = 5;
  let s = '';
  for (let k = 0; k <= COLS; k++) {
    const x = GX + k * CW;
    s += `<line x1="${x}" y1="${GY - off - len}" x2="${x}" y2="${GY - off}"/>`;
    s += `<line x1="${x}" y1="${GY + ROWS * CH + off}" x2="${x}" y2="${GY + ROWS * CH + off + len}"/>`;
  }
  for (let k = 0; k <= ROWS; k++) {
    const y = GY + k * CH;
    s += `<line x1="${GX - off - len}" y1="${y}" x2="${GX - off}" y2="${y}"/>`;
    s += `<line x1="${GX + COLS * CW + off}" y1="${y}" x2="${GX + COLS * CW + off + len}" y2="${y}"/>`;
  }
  return `<svg class="marks" viewBox="0 0 ${PAGE_W} ${PAGE_H}" stroke="${c}" stroke-width="${w}">${s}</svg>`;
}

function page(v, styleName) {
  if (styleName) v = STYLES[styleName].card;
  const bg = v === 'dark' ? '#071226' : '#fbf6ea';
  return `<section class="page">
  <div class="bleed" style="left:${GX - BLEED}mm;top:${GY - BLEED}mm;width:${COLS * CW + 2 * BLEED}mm;height:${ROWS * CH + 2 * BLEED}mm;background:${bg}"></div>
  <div class="grid">${Array.from({ length: COLS * ROWS }, () => card(v, styleName)).join('')}</div>
  ${marks()}
</section>`;
}

const css = `${fonts}
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;width:${PAGE_W}mm;height:${PAGE_H}mm;overflow:hidden;page-break-after:always;background:#fff}
.bleed{position:absolute}
.marks{position:absolute;inset:0;width:100%;height:100%}
.grid{position:absolute;left:${GX}mm;top:${GY}mm;display:grid;grid-template-columns:repeat(${COLS},${CW}mm);grid-template-rows:repeat(${ROWS},${CH}mm)}
.card{position:relative;width:${CW}mm;height:${CH}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;padding-bottom:0.4mm;overflow:hidden}
.card.dark{background:radial-gradient(ellipse 70% 55% at 50% 52%,#123063 0%,#0a1d3d 45%,#06101f 100%);color:#fff1d2}
.card.light{background:radial-gradient(ellipse 75% 60% at 50% 50%,#fffdf8 0%,#fbf6ea 60%,#f3ead3 100%);color:#0b1d3a}
.deco{position:absolute;inset:0;width:100%;height:100%}
.head{position:relative;font-family:Cormorant,serif;font-style:italic;font-weight:600;font-size:14.2pt;line-height:1;letter-spacing:0.1pt;white-space:nowrap}
.dark .head{background:linear-gradient(180deg,#fff1d2 0%,#f0cf8c 45%,#d6a85a 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.light .head{color:#0b1d3a}
.rule{position:relative;display:flex;align-items:center;gap:1.1mm;margin:1.3mm 0 2.3mm;width:19mm}
.rule span{flex:1;height:0.18mm}
.dark .rule span{background:linear-gradient(90deg,transparent,#e9c37a)}
.dark .rule span:last-child{background:linear-gradient(90deg,#e9c37a,transparent)}
.light .rule span{background:linear-gradient(90deg,transparent,#a77a32)}
.light .rule span:last-child{background:linear-gradient(90deg,#a77a32,transparent)}
.rule svg{width:2.1mm;height:2.1mm}
.panel{position:relative;width:${PANEL}mm;height:${PANEL}mm;padding:${QUIET}mm;border-radius:1.6mm}
.dark .panel{background:#fffdf7;box-shadow:0 0 0 0.3mm #e9c37a,0 0 0 0.65mm #0a1d3d,0 0 0 0.8mm rgba(233,195,122,0.55)}
.light .panel{background:#fff;box-shadow:0 0 0 0.3mm #a77a32}
.panel svg{display:block;width:${QR}mm;height:${QR}mm}
.panel.modern{width:${QRM + 2 * QUIETM}mm;height:${QRM + 2 * QUIETM}mm;padding:${QUIETM}mm;border-radius:2.2mm}
.panel.modern svg{width:${QRM}mm;height:${QRM}mm}
.steps{position:relative;margin-top:2.6mm;font-family:Montserrat,sans-serif;font-weight:600;font-size:4.1pt;letter-spacing:0.42pt;text-transform:uppercase;white-space:nowrap}
.dark .steps{color:#e9c37a}
.light .steps{color:#8a6224}
.url{position:relative;margin-top:0.9mm;font-family:Montserrat,sans-serif;font-weight:500;font-size:4.1pt;letter-spacing:0.12pt;white-space:nowrap}
.dark .url{color:rgba(255,241,210,0.72)}
.light .url{color:rgba(11,29,58,0.7)}`;

const variants = (process.env.VARIANTS || 'dark,light').split(',').filter(Boolean);
const modern = (process.env.MODERN ?? 'verlauf,blau,gold,hell').split(',').filter(Boolean);
const browser = await chromium.launch();
for (const v of variants) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${page(v)}</body></html>`;
  writeFileSync(`${OUT}/sheet-${v}.html`, html);
  const p = await browser.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  const name = v === 'dark' ? 'QR-Karten-Send-your-wishes-A4.pdf' : 'QR-Karten-Send-your-wishes-A4-hell.pdf';
  await p.pdf({ path: `${OUT}/${name}`, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await p.close();
  console.log('wrote', name, 'modules', N, 'module mm', (QR / N).toFixed(2), 'version', qr.version);
}
const pages = [];
for (const m of modern) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${page('dark', m)}</body></html>`;
  pages.push(page('dark', m));
  const p = await browser.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: `${OUT}/QR-Karten-modern-${m}-A4.pdf`, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await p.close();
  console.log('wrote modern', m, 'modules', M, 'module mm', (QRM / M).toFixed(2), 'version', qrH.version);
}
await browser.close();
