/**
 * One guest greeting as it appears on the wall: the people of the photo (cut out, with a golden
 * glow) or the framed photo, the text in gold, the name below. Self-contained (no engine imports)
 * so the guest page on the phone can show exactly this as a preview before sending.
 */

export interface CardColors {
  main: string;
  hi: string;
  deep: string;
}

export const CARD_GOLD: CardColors = { main: '#e9c37a', hi: '#fff1d2', deep: '#a77a32' };

export interface CardGreeting {
  name: string;
  text: string;
  /** The guest's language: English quotes for 'en'. */
  lang?: 'de' | 'en';
}

/** A card picture the greeting is written on (look "images"), kept in its aspect. */
export interface CardBackground {
  img: CanvasImageSource;
  aspect: number;
}

export interface CardPhoto {
  img: CanvasImageSource;
  aspect: number;
  /** The people are cut out (transparent background). */
  cut: boolean;
}

const SERIF = '"Cormorant Garamond", "Playfair Display", Georgia, "Times New Roman", serif';
const SANS = '"Montserrat", "Helvetica Neue", "Segoe UI", Arial, sans-serif';

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

/** Lines of `text` (words wrapped) that fit `maxW` with the current font. */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (g.measureText(t).width <= maxW || !line) line = t;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function soft(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  if (r <= 0 || a <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, a));
  gr.addColorStop(0.45, rgba(color, a * 0.3));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/**
 * Draws the greeting into the box (px). `t` = seconds since it appeared, `dur` = how long it stays
 * (it comes in at the start and fades away at the end; dur = Infinity keeps it).
 */
export function drawGreetingCard(
  g: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  item: CardGreeting,
  photo: CardPhoto | null,
  c: CardColors,
  t: number,
  dur: number,
  bg: CardBackground | null = null,
): void {
  const inA = easeOut(t / 0.9);
  const outA = Number.isFinite(dur) ? clamp01((dur - t) / 0.8) : 1;
  const a = inA * outA;
  if (a <= 0.005) return;
  const cx = box.x + box.w / 2;
  const unit0 = Math.min(box.w, box.h);
  const rise = (1 - outA) * unit0 * 0.04;
  g.save();
  g.translate(cx, box.y + box.h / 2 - rise);
  const sc = 0.9 + 0.1 * inA;
  g.scale(sc, sc);
  g.translate(-cx, -(box.y + box.h / 2));
  if (bg) {
    // the card itself, as big as fits (never stretched); the greeting goes inside its border
    let cw = box.w;
    let ch = cw / bg.aspect;
    if (ch > box.h) {
      ch = box.h;
      cw = ch * bg.aspect;
    }
    const x0 = cx - cw / 2;
    const y0 = box.y + (box.h - ch) / 2;
    g.globalAlpha = a;
    soft(g, cx, y0 + ch / 2, Math.max(cw, ch) * 0.62, c.main, 0.12);
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = Math.min(cw, ch) * 0.05;
    g.shadowOffsetY = Math.min(cw, ch) * 0.015;
    g.drawImage(bg.img, x0, y0, cw, ch);
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.globalAlpha = 1;
    box = { x: x0 + cw * 0.1, y: y0 + ch * 0.12, w: cw * 0.8, h: ch * 0.76 };
  }
  const unit = bg ? Math.min(box.w, box.h) * 1.15 : Math.min(box.w, box.h);
  const text = item.text.trim();
  const hasText = text.length > 0;
  const photoH = photo ? box.h * (hasText ? 0.6 : 0.82) : 0;
  let y = box.y + (photo ? 0 : box.h * 0.2);

  if (photo) {
    let w = photoH * photo.aspect;
    let h = photoH;
    if (w > box.w * 0.92) {
      w = box.w * 0.92;
      h = w / photo.aspect;
    }
    const px = cx - w / 2;
    const py = y + (photoH - h);
    g.globalAlpha = a;
    if (photo.cut) {
      // the people themselves, with a golden glow round them
      soft(g, cx, py + h * 0.55, Math.max(w, h) * 0.7, c.main, 0.35);
      g.shadowColor = rgba(c.main, 0.9);
      g.shadowBlur = unit * 0.035;
      g.drawImage(photo.img, px, py, w, h);
      g.shadowBlur = 0;
      g.shadowColor = 'transparent';
    } else {
      // a photo in a fine golden frame, slightly turned
      g.save();
      g.translate(cx, py + h / 2);
      g.rotate(-0.025);
      soft(g, 0, 0, Math.max(w, h) * 0.75, c.main, 0.25);
      g.drawImage(photo.img, -w / 2, -h / 2, w, h);
      g.strokeStyle = rgba(c.hi, 0.95);
      g.lineWidth = Math.max(2, unit * 0.006);
      g.strokeRect(-w / 2, -h / 2, w, h);
      g.restore();
    }
    g.globalAlpha = 1;
    y += photoH + unit * 0.03;
  }

  g.textAlign = 'center';
  g.textBaseline = 'top';
  const maxW = box.w * 0.88;
  // on a card without a photo the greeting sits in the middle of the card
  if (bg && !photo) y = box.y;
  const room = box.y + box.h - y - unit * 0.08;
  if (hasText) {
    // the biggest font with which the text fits (at most 5 lines)
    let px = unit * (photo ? 0.07 : bg ? 0.125 : 0.1);
    let lines: string[] = [];
    for (let i = 0; i < 12; i++) {
      g.font = `italic 500 ${px}px ${SERIF}`;
      lines = wrap(g, item.lang === 'en' ? `“${text}”` : `„${text}“`, maxW);
      if (lines.length * px * 1.18 <= room && lines.length <= 5) break;
      px *= 0.88;
    }
    lines = lines.slice(0, 5);
    if (bg && !photo) {
      const nameH = item.name.trim() ? unit * 0.06 : 0;
      y = box.y + (box.h - (lines.length * px * 1.18 + unit * 0.015 + nameH)) / 2;
    }
    g.fillStyle = rgba(c.main, 0.2 * a);
    for (const [i, l] of lines.entries()) g.fillText(l, cx, y + i * px * 1.18 + px * 0.04);
    g.fillStyle = rgba(c.hi, a);
    for (const [i, l] of lines.entries()) g.fillText(l, cx, y + i * px * 1.18);
    y += lines.length * px * 1.18 + unit * 0.015;
  }
  const name = item.name.trim();
  if (name) {
    const npx = unit * (bg ? 0.04 : 0.035);
    if (bg && !photo && !hasText) y = box.y + box.h / 2 - npx;
    g.font = `600 ${npx}px ${SANS}`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
      `${(npx * 0.18).toFixed(1)}px`;
    g.fillStyle = rgba(c.main, a);
    g.fillText(`— ${name.toUpperCase()}`, cx, y + unit * 0.01);
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  }
  // a few sparkles when it arrives
  if (t < 1.6) {
    const p = t / 1.6;
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + i;
      const r = unit * (0.25 + 0.35 * easeOut(p)) * (0.7 + 0.3 * Math.sin(i * 7.1));
      soft(
        g,
        cx + Math.cos(ang) * r,
        box.y + box.h * 0.45 + Math.sin(ang) * r * 0.8,
        unit * 0.025,
        c.hi,
        (1 - p) * 0.9,
      );
    }
  }
  g.restore();
}
