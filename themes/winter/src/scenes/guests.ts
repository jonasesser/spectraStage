/**
 * The guests' greetings (greeting wall): new ones appear right away, one after another, laid over
 * the running scene (greetingPop); the greeting wall world shows them in turn all evening, with
 * the QR code to join in. Each greeting has its fixed time (slot), so every projector shows the
 * same one at the same moment.
 */
import type { DrawState, SceneGreeting, SceneModule } from '@spectrastage/engine';
import { canvasScene } from '@spectrastage/engine';
import { drawGreetingCard } from '../card.ts';
import { use } from '../images.ts';
import CARD_ROUNDED from '../../assets/card/card_rounded.webp';
import CARD_SQUARE from '../../assets/card/card_square.webp';
import CARD_ROUNDED_NAVY from '../../assets/card/card_rounded_navy.webp';
import CARD_SQUARE_NAVY from '../../assets/card/card_square_navy.webp';

/**
 * Card pictures for the greetings (look "images"), taken in turn by greeting: a see-through gold
 * frame (default) or the blue card (Live → Look → Gäste-Grüße).
 */
const CARDS = { frame: [CARD_ROUNDED, CARD_SQUARE], navy: [CARD_ROUNDED_NAVY, CARD_SQUARE_NAVY] } as const;
import { drawGuestFx, GUEST_FX, THEME_FX, type GuestFx } from '../fx.ts';
import { background, mood, snow, snowOf, speedOf, stars, str, view, type Mood } from '../kit.ts';
import { bokehLayer } from './landscape.ts';
import { ceilingPart, floorPart } from './parts.ts';

/** The greeting whose turn it is now (null between them). */
function current(s: DrawState, now: number): { g: SceneGreeting; t: number; dur: number } | null {
  const G = s.greetings;
  if (!G) return null;
  const L = G.slotMs();
  for (const g of G.list()) {
    const d = g.dur ?? L;
    if (g.slot !== undefined && now >= g.slot && now < g.slot + d)
      return { g, t: (now - g.slot) / 1000, dur: d / 1000 };
  }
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
  // greetings with a photo stay free (the people / the framed photo, no card behind them)
  const style = str(s, 'cards', 'frame');
  const set = style === 'navy' ? CARDS.navy : style === 'none' ? null : CARDS.frame;
  const img = it.photo || !set ? null : use(set[Math.floor(idHash(it.id, 5) * set.length)]!);
  const bg = img ? { img, aspect: img.naturalWidth / img.naturalHeight } : null;
  g.save();
  if (bg) {
    // a card lies a little turned, each one its own way, and floats gently
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    g.translate(cx, cy);
    g.rotate((idHash(it.id, 6) - 0.5) * 0.07 + Math.sin(t * 0.4 + idHash(it.id, 7) * 6) * 0.004);
    g.translate(-cx, -cy);
  }
  drawGreetingCard(g, box, it, p, { main: m.main, hi: m.hi, deep: m.deep }, t, dur, bg);
  g.restore();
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

/** A number 0..1 from a greeting id (the same on every projector). */
function idHash(id: string, k: number): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * A guest's effect, placed in the room: hearts, firework, snowball and stamp take about half of
 * a wall at a spot of their own (every effect somewhere else); the shooting star flies and the
 * lorry drives along the walls – over every wall the effect is played on.
 */
function playFx(
  g: CanvasRenderingContext2D,
  s: DrawState,
  cur: { g: SceneGreeting; t: number; dur: number },
  m: Mood,
): void {
  const v = view(s);
  if (v.role === 'ground' || v.role === 'ceiling') return;
  const kind = cur.g.fx as GuestFx;
  const id = cur.g.id;
  const lang = cur.g.lang ?? 'de';
  const colors = { main: m.main, hi: m.hi, deep: m.deep };
  const W = v.main.w;
  const H = v.main.h;
  // copies of a world box (the room ring repeats)
  const draw = (x0: number, y0: number, bw: number, bh: number, fn: (w: number, h: number) => void) => {
    const offs = v.wrap ? [-v.wrap.w, 0, v.wrap.w] : [0];
    for (const o of offs) {
      const x = x0 + o;
      if (x > v.r.x + v.r.w || x + bw < v.r.x) continue;
      g.save();
      g.translate(v.X(x), v.Y(y0));
      fn(bw * v.ppm, bh * v.ppm);
      g.restore();
    }
  };
  if (kind === 'truck' || kind === 'star') {
    // a band three walls wide around a spot on the main wall: in from the left, out to the right
    const spot = v.main.x + W * (0.38 + 0.24 * idHash(id, 1));
    const bw = W * 3;
    const x0 = spot - bw / 2;
    if (kind === 'truck') {
      const len = Math.min(W * 0.62, H * 0.8);
      draw(x0, v.main.y, bw, H, (w, h) =>
        drawGuestFx(
          g,
          w,
          h,
          kind,
          cur.g.name,
          cur.g.text,
          cur.t,
          cur.dur,
          colors,
          { length: len * v.ppm, park: w / 2, ground: h * 0.9 },
          1,
          lang,
        ),
      );
    } else {
      const y0 = v.main.y + H * (0.05 + 0.15 * idHash(id, 2));
      draw(x0, y0, bw, H * 0.7, (w, h) =>
        drawGuestFx(g, w, h, kind, cur.g.name, cur.g.text, cur.t, cur.dur, colors, undefined, 1, lang),
      );
    }
    return;
  }
  const seed = Math.floor(idHash(id, 50) * 2 ** 31);
  if (THEME_FX.includes(kind)) {
    // the theme's own effects fill the wall (each wall it is played on), the name in the middle
    const wall = v.role === 'main' ? v.main : v.r;
    draw(wall.x, wall.y, wall.w, wall.h, (w, h) =>
      drawGuestFx(
        g,
        w,
        h,
        kind,
        cur.g.name,
        cur.g.text,
        cur.t,
        cur.dur,
        colors,
        undefined,
        seed + (v.role === 'main' ? 0 : 1 + v.idx),
        lang,
      ),
    );
    return;
  }
  // the others: on this wall (the main wall, or each wall when played on all walls) at a spot
  const wall = v.role === 'main' ? v.main : v.r;
  const u = Math.min(wall.w, wall.h) * 0.58;
  const bw = Math.min(wall.w * 0.9, u * 1.35);
  const bh = Math.min(wall.h * 0.9, u);
  const k = v.role === 'main' ? 0 : 1 + v.idx;
  const cx = wall.x + bw / 2 + (wall.w - bw) * (0.15 + 0.7 * idHash(id, 3 + k));
  const cy = wall.y + bh / 2 + (wall.h - bh) * (0.2 + 0.5 * idHash(id, 9 + k));
  draw(cx - bw / 2, cy - bh / 2, bw, bh, (w, h) =>
    drawGuestFx(g, w, h, kind, cur.g.name, cur.g.text, cur.t, cur.dur, colors, undefined, seed, lang),
  );
}

/** Played in over the running scene while greetings are queued. */
export const greetingPop: SceneModule = canvasScene('greetingPop', (g, s, f) => {
  g.clearRect(0, 0, s.w, s.h);
  const cur = current(s, f.showTime);
  if (!cur) return;
  const m = mood(s);
  if (cur.g.fx) {
    // a guest's effect: over the scene, with the sender's name
    if ((GUEST_FX as readonly string[]).includes(cur.g.fx)) playFx(g, s, cur, m);
    return;
  }
  if (view(s).role === 'ground' || view(s).role === 'ceiling') return;
  const fade = Math.min(1, cur.t / 0.6, (cur.dur - cur.t) / 0.6);
  backing(g, s, Math.max(0, fade) * 0.8);
  // about two thirds of the wall, a little off the middle (each greeting elsewhere), floating gently
  const u = Math.min(s.w, s.h);
  const bw = Math.min(s.w * 0.7, u * 0.85);
  const bh = Math.min(s.h * 0.7, u * 0.72);
  const k = view(s).idx;
  const dx = (idHash(cur.g.id, 20 + k) - 0.5) * (s.w - bw) * 0.7;
  const dy = (idHash(cur.g.id, 30 + k) - 0.5) * (s.h - bh) * 0.6;
  const fl = Math.sin(cur.t * 0.5 + idHash(cur.g.id, 40) * 6) * u * 0.008;
  card(g, s, { x: (s.w - bw) / 2 + dx, y: (s.h - bh) / 2 + dy + fl, w: bw, h: bh }, cur.g, m, cur.t, cur.dur);
});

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
  // all of them in turn: greeting cards and the guests' effects (played once more, with the name)
  const all = s.greetings?.list() ?? [];
  const list = all.filter((x) => !x.fx || (GUEST_FX as readonly string[]).includes(x.fx));
  const L = s.greetings?.slotMs() ?? 12000;
  // nothing yet: just the winter night
  if (!list.length) return;
  // the one whose turn it is (new ones first), else all of them in turn
  const cur = current(s, f.showTime);
  const slotT = Math.floor(f.showTime / L);
  const off = v.role === 'main' ? 0 : 1 + v.idx;
  if (v.role === 'side' && list.length < 2) return;
  // (a new effect running right now is shown by the play-in over this scene)
  if (cur?.g.fx && v.role === 'main') return;
  const live = cur && !cur.g.fx ? cur : null;
  const it =
    v.role === 'main' && live
      ? live.g
      : list[(((slotT + off * 3) % list.length) + list.length) % list.length]!;
  const lt = v.role === 'main' && live ? live.t : (f.showTime - slotT * L) / 1000;
  const dur = L / 1000;
  if (it.fx) {
    if (v.role === 'side' && (it.fx === 'truck' || it.fx === 'star')) return; // those cross the walls
    playFx(g, s, { g: it, t: lt, dur }, m);
    return;
  }
  // each greeting at a spot of its own (a card a bit smaller, so it has room to move),
  // floating gently – never twice in the same place in a row
  const u = Math.min(s.w, s.h);
  const big = it.photo ? 1 : 0.86;
  const bw = Math.min(s.w * 0.86, u * 1.1) * big;
  const bh = Math.min(s.h * 0.86, u * 0.95) * big;
  const key = `${it.id}:${slotT}`;
  const dx = (idHash(key, 20 + off) - 0.5) * (s.w - bw) * 0.8;
  const dy = (idHash(key, 30 + off) - 0.5) * (s.h - bh) * 0.7;
  const fl = Math.sin(lt * 0.5 + idHash(it.id, 40) * 6) * u * 0.008;
  card(g, s, { x: (s.w - bw) / 2 + dx, y: (s.h - bh) / 2 + dy + fl, w: bw, h: bh }, it, m, lt, dur);
});
