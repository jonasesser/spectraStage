/**
 * Effects fired by hand (or now and then by a playlist): glitter rain, shooting stars, a gust of
 * snow, a gentle golden firework (no flashes) and a ring of light. Drawn on the surface overlay.
 */
import type { ActorModule, EffectDrawInfo, EffectModule } from '@spectrastage/engine';
import { TAU } from '@spectrastage/engine';
import { blit, clamp01, easeOut, MOODS, rgba, smooth } from './kit.ts';

const GOLD = MOODS.gold!;
/** Effects take the colour mood of the scene they play over. */
const mo = (i: EffectDrawInfo) => MOODS[String(i.params.mood ?? 'gold')] ?? GOLD;
const k = (i: EffectDrawInfo) => Math.max(1, Math.min(i.w, i.h) / 600);

const glitter: EffectModule = {
  id: 'glitter',
  draw(g, i) {
    const M = mo(i);
    g.globalCompositeOperation = 'lighter';
    const n = Math.round(160 * Math.max(0.5, Math.sqrt((i.w * i.h) / (1920 * 1080))));
    for (let j = 0; j < n; j++) {
      const x = i.rng() * i.w;
      const delay = i.rng() * 2.2;
      const sp = 0.25 + i.rng() * 0.35;
      const star = i.rng() < 0.15;
      const p = (i.t - delay) / 2.8;
      if (p < 0 || p > 1) continue;
      const y = (p * sp * 2.2 - 0.1) * i.h;
      const col = M.lights[j % M.lights.length]!;
      const tw = 0.5 + 0.5 * Math.sin(i.t * 14 + j);
      blit(
        g,
        star ? 'star' : 'dot',
        col,
        x + Math.sin(i.t * 3 + j) * 8 * k(i),
        y,
        (star ? 9 : 3) * k(i),
        Math.sin(p * Math.PI) * tw,
      );
    }
    g.globalCompositeOperation = 'source-over';
  },
  sound(snd) {
    snd.chime({ notes: [1568, 2093, 2637, 3136], gain: 0.035, spacing: 0.12 });
  },
};

const shootingStar: EffectModule = {
  id: 'shootingStar',
  draw(g, i) {
    const M = mo(i);
    for (let j = 0; j < 3; j++) {
      const delay = j * 0.9 + i.rng() * 0.4;
      const x0 = i.rng() * i.w * 0.6;
      const y0 = i.rng() * i.h * 0.4;
      const p = (i.t - delay) / 1.3;
      if (p < 0 || p > 1) continue;
      const L = Math.min(i.w, i.h) * 0.55;
      const e = easeOut(p);
      const x = x0 + e * L;
      const y = y0 + e * L * 0.42;
      const gr = g.createLinearGradient(x - L * 0.35, y - L * 0.15, x, y);
      gr.addColorStop(0, rgba(M.main, 0));
      gr.addColorStop(1, rgba(M.hi, Math.sin(p * Math.PI)));
      g.strokeStyle = gr;
      g.lineWidth = 3 * k(i);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - L * 0.35, y - L * 0.15);
      g.lineTo(x, y);
      g.stroke();
      blit(g, 'star', M.hi, x, y, 22 * k(i), Math.sin(p * Math.PI), p * 3);
    }
  },
  sound(snd) {
    snd.chime({ notes: [2093, 2637, 3136], gain: 0.035, spacing: 0.25 });
  },
};

const snowGust: EffectModule = {
  id: 'snowGust',
  draw(g, i) {
    const M = mo(i);
    const n = Math.round(260 * Math.max(0.5, Math.sqrt((i.w * i.h) / (1920 * 1080))));
    const a = smooth(0, 0.4, i.t) * (1 - smooth(i.duration - 1, i.duration, i.t));
    for (let j = 0; j < n; j++) {
      const y0 = i.rng() * i.h;
      const sp = 0.5 + i.rng();
      const size = (1.5 + i.rng() * 3.5) * k(i);
      const x = ((i.rng() + i.t * sp * 0.45) % 1.3) * i.w * 1.0 - i.w * 0.15;
      const y = y0 + Math.sin(i.t * 2 + j) * 20 * k(i) + i.t * 25 * k(i) * sp;
      blit(g, 'dot', M.snow, x, y % i.h, size, a * (0.4 + (0.6 * sp) / 1.5));
    }
  },
  sound(snd) {
    snd.whoosh({ duration: 2.2, gain: 0.08 });
  },
};

const goldFirework: EffectModule = {
  id: 'goldFirework',
  draw(g, i) {
    const M = mo(i);
    g.globalCompositeOperation = 'lighter';
    for (let b = 0; b < 4; b++) {
      const t0 = b * 0.9 + i.rng() * 0.3;
      const cx = (0.2 + i.rng() * 0.6) * i.w;
      const cy = (0.2 + i.rng() * 0.35) * i.h;
      const lt = i.t - t0;
      // rising trail, then a soft burst that drifts down (brightness rises slowly: no flash)
      const rise = clamp01(lt / 0.9);
      if (lt > 0 && rise < 1) blit(g, 'dot', M.main, cx, i.h - (i.h - cy) * easeOut(rise), 4 * k(i), 0.8);
      const p = (lt - 0.9) / 2.6;
      if (p <= 0 || p >= 1) continue;
      const R = Math.min(i.w, i.h) * 0.22;
      for (let j = 0; j < 48; j++) {
        const a = (j / 48) * TAU + b;
        const e = easeOut(p);
        const x = cx + Math.cos(a) * R * e;
        const y = cy + Math.sin(a) * R * e + p * p * R * 0.4;
        const col = M.lights[(j + b) % M.lights.length]!;
        blit(
          g,
          'dot',
          col,
          x,
          y,
          3.5 * k(i),
          smooth(0, 0.15, p) * (1 - p) * (0.6 + 0.4 * Math.sin(p * 30 + j)),
        );
      }
    }
    g.globalCompositeOperation = 'source-over';
  },
  sound(snd) {
    snd.chime({ notes: [784, 1047, 1319, 1568], gain: 0.04, spacing: 0.35 });
  },
};

const ringOfLight: EffectModule = {
  id: 'ringOfLight',
  draw(g, i) {
    const M = mo(i);
    const m = Math.min(i.w, i.h);
    for (let j = 0; j < 3; j++) {
      const p = clamp01(i.progress * 1.4 - j * 0.18);
      if (p <= 0 || p >= 1) continue;
      g.strokeStyle = rgba(j === 1 ? M.hi : M.main, (1 - p) * 0.8);
      g.lineWidth = m * 0.012 * (1 - p) + 1;
      g.beginPath();
      g.arc(i.w / 2, i.h / 2, easeOut(p) * m * 0.7, 0, TAU);
      g.stroke();
    }
  },
  sound(snd) {
    snd.chime({ notes: [523, 659, 784], gain: 0.05, spacing: 0.18 });
  },
};

export const effects: EffectModule[] = [glitter, shootingStar, snowGust, goldFirework, ringOfLight];

/** A small golden star that wanders across the walls. */
const goldStar: ActorModule = {
  id: 'goldStar',
  upright: true,
  draw(g, _pose, info) {
    const M = GOLD;
    const a = 0.75 + 0.25 * Math.sin(info.t * 3 + info.seed);
    blit(g, 'glow', M.main, 0, 0, info.sizePx * 1.8, 0.6 * a);
    blit(g, 'star', M.hi, 0, 0, info.sizePx * 1.2, a, info.t * 0.6);
  },
};

export const actors: ActorModule[] = [goldStar];
