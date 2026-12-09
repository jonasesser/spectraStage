/**
 * The guests' greetings (greeting wall): new ones appear right away, one after another, laid over
 * the running scene (greetingPop); the greeting wall world shows them in turn all evening, with
 * the QR code to join in. Each greeting has its fixed time (slot), so every projector shows the
 * same one at the same moment.
 */
import type { DrawState, SceneGreeting, SceneModule } from '@spectrastage/engine';
import { canvasScene } from '@spectrastage/engine';
import { drawGreetingCard } from '../card.ts';
import {
  background,
  blit,
  fitFont,
  mood,
  rgba,
  SANS,
  SERIF,
  snow,
  snowOf,
  speedOf,
  stars,
  str,
  view,
  type Mood,
} from '../kit.ts';
import { bokehLayer } from './landscape.ts';
import { ceilingPart, floorPart } from './parts.ts';

/** The greeting whose turn it is now (null between them). */
function current(s: DrawState, now: number): { g: SceneGreeting; t: number; dur: number } | null {
  const G = s.greetings;
  if (!G) return null;
  const L = G.slotMs();
  for (const g of G.list())
    if (g.slot !== undefined && now >= g.slot && now < g.slot + L)
      return { g, t: (now - g.slot) / 1000, dur: L / 1000 };
  return null;
}

function card(
  g: CanvasRenderingContext2D,
  s: DrawState,
  box: { x: number; y: number; w: number; h: number },
  it: SceneGreeting,
  m: Mood,
  t: number,
  dur: number,
): void {
  const p = it.photo ? (s.greetings?.photo(it.id) ?? null) : null;
  drawGreetingCard(g, box, it, p, { main: m.main, hi: m.hi, deep: m.deep }, t, dur);
}

/** Dark, soft backing so a greeting reads well over a bright scene. */
function backing(g: CanvasRenderingContext2D, s: DrawState, a: number): void {
  if (a <= 0) return;
  const r = Math.max(s.w, s.h) * 0.75;
  const gr = g.createRadialGradient(s.w / 2, s.h / 2, 0, s.w / 2, s.h / 2, r);
  gr.addColorStop(0, `rgba(0,0,0,${0.82 * a})`);
  gr.addColorStop(0.65, `rgba(0,0,0,${0.6 * a})`);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s.w, s.h);
}

/** Played in over the running scene while greetings are queued. */
export const greetingPop: SceneModule = canvasScene('greetingPop', (g, s, f) => {
  g.clearRect(0, 0, s.w, s.h);
  const cur = current(s, f.showTime);
  if (!cur) return;
  const m = mood(s);
  const fade = Math.min(1, cur.t / 0.6, (cur.dur - cur.t) / 0.6);
  backing(g, s, Math.max(0, fade));
  const u = Math.min(s.w, s.h);
  const bw = Math.min(s.w * 0.86, u * 1.1);
  const bh = Math.min(s.h * 0.86, u * 0.95);
  card(g, s, { x: (s.w - bw) / 2, y: (s.h - bh) / 2, w: bw, h: bh }, cur.g, m, cur.t, cur.dur);
});

/** QR code with a short line, in a light box (dark modules on a light ground scan best). */
function qrBox(
  g: CanvasRenderingContext2D,
  s: DrawState,
  x: number,
  y: number,
  size: number,
  m: Mood,
  caption: string,
): void {
  const q = s.greetings?.qr();
  if (!q) return;
  const pad = size * 0.08;
  blit(g, 'glow', m.main, x + size / 2, y + size / 2, size * 0.9, 0.45);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
  const k = size / q.size;
  g.fillStyle = '#000';
  for (let yy = 0; yy < q.size; yy++)
    for (let xx = 0; xx < q.size; xx++)
      if (q.dark(xx, yy)) g.fillRect(x + xx * k, y + yy * k, Math.ceil(k), Math.ceil(k));
  g.strokeStyle = rgba(m.main, 0.9);
  g.lineWidth = Math.max(1.5, size * 0.012);
  g.strokeRect(x - pad * 1.6, y - pad * 1.6, size + pad * 3.2, size + pad * 3.2);
  const px = fitFont(g, caption, (p) => `600 ${p}px ${SANS}`, size * 0.11, size * 1.6);
  g.font = `600 ${px}px ${SANS}`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillStyle = rgba(m.hi, 0.95);
  g.fillText(caption, x + size / 2, y + size + pad * 2.6);
}

const CAPTION: Record<string, [string, string]> = {
  de: ['Schick deinen Weihnachtsgruß!', 'Scannen & grüßen'],
  en: ['Send your Christmas greeting!', 'Scan & say hello'],
};

export const greetingWall: SceneModule = canvasScene('greetingWall', (g, s, f) => {
  const v = view(s);
  const m = mood(s);
  const t = f.time * speedOf(s);
  if (v.role === 'ground') return floorPart(g, s, v, m, t, 'carpet');
  if (v.role === 'ceiling') return ceilingPart(g, s, v, m, t);
  background(g, s, v, m);
  stars(g, s, v, m, t, 0.6, 0.45);
  bokehLayer(g, s, v, m, t * 0.6, 0.35, 0.8, 0.6);
  snow(g, s, v, t, { ...snowOf(s, m, 0.5), near: false });
  const list = s.greetings?.list() ?? [];
  const L = s.greetings?.slotMs() ?? 12000;
  const cap = CAPTION[str(s, 'lang', 'de')] ?? CAPTION.de!;
  const u = Math.min(s.w, s.h);
  if (!list.length) {
    if (v.role !== 'main') return;
    // nothing yet: the invitation
    const title = cap[0];
    const tp = fitFont(g, title, (p) => `italic 500 ${p}px ${SERIF}`, u * 0.09, s.w * 0.85);
    g.font = `italic 500 ${tp}px ${SERIF}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = rgba(m.main, 0.95);
    g.fillText(title, s.w / 2, s.h * 0.2);
    const q = u * 0.36;
    qrBox(g, s, s.w / 2 - q / 2, s.h * 0.32, q, m, cap[1]);
    return;
  }
  // the one whose turn it is (new ones first), else all of them in turn
  const cur = current(s, f.showTime);
  const slotT = Math.floor(f.showTime / L);
  const off = v.role === 'main' ? 0 : 1 + v.idx;
  if (v.role === 'side' && list.length < 2) return;
  const it =
    v.role === 'main' && cur ? cur.g : list[(((slotT + off * 3) % list.length) + list.length) % list.length]!;
  const lt = v.role === 'main' && cur ? cur.t : (f.showTime - slotT * L) / 1000;
  const dur = L / 1000;
  const hasQr = v.role === 'main' && !!s.greetings?.qr();
  const bw = Math.min(s.w * (hasQr ? 0.7 : 0.86), u * 1.1);
  const bh = Math.min(s.h * 0.86, u * 0.95);
  card(g, s, { x: hasQr ? s.w * 0.06 : (s.w - bw) / 2, y: (s.h - bh) / 2, w: bw, h: bh }, it, m, lt, dur);
  if (hasQr) {
    const q = Math.min(u * 0.2, s.w * 0.18);
    qrBox(g, s, s.w - q - s.w * 0.06, s.h - q - s.h * 0.16, q, m, cap[1]);
  }
});
