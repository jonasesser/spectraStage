/**
 * The guests' greetings (greeting wall): new ones appear right away, one after another, laid over
 * the running scene (greetingPop); the greeting wall world shows them in turn all evening, with
 * the QR code to join in. Each greeting has its fixed time (slot), so every projector shows the
 * same one at the same moment.
 */
import type { DrawState, SceneGreeting, SceneModule } from '@spectrastage/engine';
import { canvasScene } from '@spectrastage/engine';
import { drawGreetingCard } from '../card.ts';
import { drawGuestFx, GUEST_FX, type GuestFx } from '../fx.ts';
import { background, mood, snow, snowOf, speedOf, stars, view, type Mood } from '../kit.ts';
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
  if (cur.g.fx) {
    // a guest's effect: over the scene, with the sender's name
    if ((GUEST_FX as readonly string[]).includes(cur.g.fx))
      drawGuestFx(g, s.w, s.h, cur.g.fx as GuestFx, cur.g.name, cur.g.text, cur.t, cur.dur, {
        main: m.main,
        hi: m.hi,
        deep: m.deep,
      });
    return;
  }
  const fade = Math.min(1, cur.t / 0.6, (cur.dur - cur.t) / 0.6);
  backing(g, s, Math.max(0, fade));
  const u = Math.min(s.w, s.h);
  const bw = Math.min(s.w * 0.86, u * 1.1);
  const bh = Math.min(s.h * 0.86, u * 0.95);
  card(g, s, { x: (s.w - bw) / 2, y: (s.h - bh) / 2, w: bw, h: bh }, cur.g, m, cur.t, cur.dur);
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
  const all = s.greetings?.list() ?? [];
  const list = all.filter((x) => !x.fx);
  const L = s.greetings?.slotMs() ?? 12000;
  // nothing yet: just the winter night
  if (!list.length) return;
  // the one whose turn it is (new ones first), else all of them in turn
  const cur = current(s, f.showTime);
  const slotT = Math.floor(f.showTime / L);
  const off = v.role === 'main' ? 0 : 1 + v.idx;
  if (v.role === 'side' && list.length < 2) return;
  // (an effect running right now is shown by the play-in over this scene)
  const live = cur && !cur.g.fx ? cur : null;
  const it =
    v.role === 'main' && live
      ? live.g
      : list[(((slotT + off * 3) % list.length) + list.length) % list.length]!;
  const lt = v.role === 'main' && live ? live.t : (f.showTime - slotT * L) / 1000;
  const dur = L / 1000;
  const u = Math.min(s.w, s.h);
  const bw = Math.min(s.w * 0.86, u * 1.1);
  const bh = Math.min(s.h * 0.86, u * 0.95);
  card(g, s, { x: (s.w - bw) / 2, y: (s.h - bh) / 2, w: bw, h: bh }, it, m, lt, dur);
});
