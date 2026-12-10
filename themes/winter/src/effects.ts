/**
 * Effects fired by hand (or now and then by a playlist): glitter rain, shooting stars, a gust of
 * snow, a gentle golden firework (no flashes) and a ring of light. Drawn on the surface overlay.
 */
import type { ActorModule, EffectDrawInfo, EffectModule } from '@spectrastage/engine';
import { hash01, TAU } from '@spectrastage/engine';
import SLEIGH_IMG from '../assets/fx/sleigh_reindeer.webp';
import { photoFlake } from './flakes.ts';
import { sized, use } from './images.ts';
import { blit, clamp01, easeOut, light, MOODS, rgba, smooth, streak } from './kit.ts';

const GOLD = MOODS.gold!;
/** Effects take the colour mood of the scene they play over. */
const mo = (i: EffectDrawInfo) => MOODS[String(i.params.mood ?? 'gold')] ?? GOLD;
const k = (i: EffectDrawInfo) => Math.max(1, Math.min(i.w, i.h) / 600);

const glitter: EffectModule = {
  id: 'glitter',
  draw(g, i) {
    const M = mo(i);
    g.globalCompositeOperation = 'lighter';
    const n = Math.round(200 * Math.max(0.5, Math.sqrt((i.w * i.h) / (1920 * 1080))));
    for (let j = 0; j < n; j++) {
      const x = i.rng() * i.w;
      const delay = i.rng() * 2.2;
      const sp = 0.25 + i.rng() * 0.35;
      const star = i.rng() < 0.12;
      const size = 0.6 + i.rng() * 0.8;
      const ph = i.rng() * TAU;
      const p = (i.t - delay) / 2.8;
      if (p < 0 || p > 1) continue;
      const y = (p * sp * 2.2 - 0.1) * i.h;
      const col = M.lights[j % M.lights.length]!;
      // each flake of glitter turns as it falls: it flashes up now and then, crisp, never a blob
      const tw = Math.pow(0.5 + 0.5 * Math.sin(i.t * (7 + (j % 5)) + ph), 3);
      const a = Math.sin(p * Math.PI);
      const px = x + Math.sin(i.t * 2.2 + ph) * 10 * k(i);
      if (star) blit(g, 'star', M.hi, px, y, 16 * k(i) * size, a * (0.25 + 0.75 * tw), ph);
      light(g, col, px, y, 1.6 * k(i) * size, a * (0.35 + 0.65 * tw), 0.5 + tw);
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
    g.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 3; j++) {
      const delay = j * 0.9 + i.rng() * 0.4;
      const x0 = i.rng() * i.w * 0.6;
      const y0 = i.rng() * i.h * 0.35;
      const bend = (i.rng() - 0.5) * 0.25;
      const dur = 1.5 + i.rng() * 0.4;
      const p = (i.t - delay) / dur;
      if (p < 0 || p > 1.25) continue;
      const L = Math.min(i.w, i.h) * 0.75;
      // along a gentle arc: falling a little more towards the end
      const at = (q: number): [number, number] => {
        const e = easeOut(clamp01(q));
        return [x0 + e * L, y0 + e * L * 0.36 + e * e * L * (0.08 + bend)];
      };
      const life = Math.sin(clamp01(p) * Math.PI);
      const fadeOut = 1 - smooth(0.85, 1.25, p);
      const [hx, hy] = at(p);
      // the trail: it grows while the star speeds up, then thins out and fades
      const tail = 0.18 + 0.22 * smooth(0, 0.4, p);
      const pts: [number, number][] = [];
      for (let q = 0; q <= 24; q++) pts.push(at(p - (q / 24) * tail));
      streak(g, pts, 5 * k(i), M.main, M.hi, life * fadeOut);
      if (p <= 1) {
        // the head: a crisp white-hot point with fine rays
        light(g, M.hi, hx, hy, 3 * k(i), life, 2);
        blit(g, 'star', M.hi, hx, hy, 26 * k(i), 0.7 * life, p * 2);
      }
      // a few sparks fall off and glow out behind it
      for (let sp = 0; sp < 10; sp++) {
        const st = (sp + 0.5) / 12;
        const age = p - st;
        if (age <= 0 || age > 0.5) continue;
        const [sx, sy] = at(st);
        const a = (1 - age / 0.5) * 0.8 * fadeOut;
        light(g, M.lights[sp % M.lights.length]!, sx + Math.sin(sp * 7) * 6 * k(i), sy + age * age * 60 * k(i), 1.1 * k(i), a, 0.6);
      }
    }
    g.globalCompositeOperation = 'source-over';
  },
  sound(snd) {
    snd.chime({ notes: [2093, 2637, 3136], gain: 0.035, spacing: 0.25 });
  },
};

const snowGust: EffectModule = {
  id: 'snowGust',
  draw(g, i) {
    const M = mo(i);
    const n = Math.round(320 * Math.max(0.5, Math.sqrt((i.w * i.h) / (1920 * 1080))));
    const a = smooth(0, 0.4, i.t) * (1 - smooth(i.duration - 1, i.duration, i.t));
    g.globalCompositeOperation = 'lighter';
    for (let j = 0; j < n; j++) {
      const y0 = i.rng() * i.h;
      const sp = 0.5 + i.rng();
      const depth = i.rng();
      const x = ((i.rng() + i.t * sp * 0.45) % 1.3) * i.w * 1.0 - i.w * 0.15;
      const y = (y0 + Math.sin(i.t * 2 + j) * 20 * k(i) + i.t * 25 * k(i) * sp) % i.h;
      // three depths: far = fine crisp flakes, middle, near = large, soft and out of focus
      if (depth > 0.88) blit(g, 'glow', M.snow, x, y, (14 + depth * 10) * k(i) * sp, a * 0.35);
      else {
        const r = (0.7 + depth * 1.6) * k(i) * Math.sqrt(sp);
        // fast flakes leave a short motion blur along the gust
        if (sp > 1.1)
          streak(g, [[x, y], [x - 26 * k(i) * sp, y - 5 * k(i) * sp]], r * 1.6, M.snow, '#ffffff', a * 0.35);
        light(g, M.snow, x, y, r, a * (0.45 + 0.4 * depth), 0.4);
      }
    }
    g.globalCompositeOperation = 'source-over';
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
      if (lt > 0 && rise < 1) {
        const ry = (q: number) => i.h - (i.h - cy) * easeOut(clamp01(q));
        streak(g, [[cx, ry(rise)], [cx, ry(rise - 0.12)], [cx, ry(rise - 0.25)]], 3 * k(i), M.main, M.hi, 0.8);
        light(g, M.hi, cx, ry(rise), 2.2 * k(i), 0.9, 1);
      }
      const p = (lt - 0.9) / 2.6;
      if (p <= 0 || p >= 1) continue;
      const R = Math.min(i.w, i.h) * 0.22;
      for (let j = 0; j < 90; j++) {
        // a real burst is a sphere: seen from the front, sparks fly out at many speeds
        const hj = (n: number) => hash01(b * 7919 + j * 104729 + n * 31 + 17);
        const a = (j / 90) * TAU + b + (hj(1) - 0.5) * 0.12;
        const spd = Math.sqrt(1 - Math.pow(hj(2), 2) * 0.85);
        const pos = (q: number): [number, number] => {
          const e = easeOut(clamp01(q));
          return [cx + Math.cos(a) * R * e * spd, cy + Math.sin(a) * R * e * spd + q * q * R * 0.4];
        };
        const col = M.lights[(j + b) % M.lights.length]!;
        const al = smooth(0, 0.15, p) * (1 - p);
        // each spark draws a fine, fading trail; towards the end the sparks twinkle out
        const pts: [number, number][] = [];
        for (let q = 0; q <= 6; q++) pts.push(pos(p - q * 0.025 * (1 - p * 0.6)));
        streak(g, pts, 2.4 * k(i), col, M.hi, al * 0.8);
        const tw = p > 0.55 ? Math.pow(0.5 + 0.5 * Math.sin(p * 60 + j * 1.7), 2) : 1;
        const [x, y] = pos(p);
        light(g, col, x, y, 1.6 * k(i), al * tw, 0.8);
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
      const R = easeOut(p) * m * 0.7;
      const a = (1 - p) * 0.8;
      // a fine ring of light with a soft glow, and points of light running along it
      g.shadowColor = rgba(M.main, a);
      g.shadowBlur = m * 0.02;
      g.strokeStyle = rgba(j === 1 ? M.hi : M.main, a);
      g.lineWidth = m * 0.005 * (1 - p) + 1;
      g.beginPath();
      g.arc(i.w / 2, i.h / 2, R, 0, TAU);
      g.stroke();
      g.shadowBlur = 0;
      g.shadowColor = 'transparent';
      g.globalCompositeOperation = 'lighter';
      const n = 36;
      for (let q = 0; q < n; q++) {
        const an = (q / n) * TAU + p * (j % 2 ? -1 : 1) * 1.2;
        const tw = 0.5 + 0.5 * Math.sin(q * 2.3 + p * 20);
        light(g, M.hi, i.w / 2 + Math.cos(an) * R, i.h / 2 + Math.sin(an) * R, 1.8 * k(i), a * tw, 0.7);
      }
      g.globalCompositeOperation = 'source-over';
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

/** Facing left or right along the heading (upright actors), and a gentle tilt with it. */
function face(g: CanvasRenderingContext2D, angle: number, tilt = 0.3): void {
  const left = Math.cos(angle) < 0;
  if (left) g.scale(-1, 1);
  const a = Math.max(-tilt, Math.min(tilt, Math.sin(angle) * tilt));
  g.rotate(left ? -a : a);
}

/** A tapered limb along a gentle curve (thick at the top, fine at the hoof), added to the path. */
function limb(
  p: Path2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  w0: number,
  w1: number,
): void {
  const n = 10;
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * bx + t * t * cx;
    const y = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * by + t * t * cy;
    const dx = 2 * (1 - t) * (bx - ax) + 2 * t * (cx - bx);
    const dy = 2 * (1 - t) * (by - ay) + 2 * t * (cy - by);
    const d = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * t) / 2;
    L.push([x - (dy / d) * w, y + (dx / d) * w]);
    R.push([x + (dy / d) * w, y - (dx / d) * w]);
  }
  p.moveTo(L[0]![0], L[0]![1]);
  for (const [x, y] of L) p.lineTo(x, y);
  for (const [x, y] of R.reverse()) p.lineTo(x, y);
  p.closePath();
}

/** A leaping reindeer, head to +x, ~90 units long; `ph` swings the legs. Parts filled one by one. */
export function reindeer(ph: number): { parts: Path2D[]; antlers: Path2D } {
  const p = new Path2D();
  // torso, neck and head in one line: back, withers, neck, head, throat, chest, slim waist, haunch
  p.moveTo(-30, -12);
  p.bezierCurveTo(-16, -18, 4, -18, 18, -16);
  p.bezierCurveTo(24, -18, 28, -26, 31, -34);
  p.quadraticCurveTo(33, -40, 39, -40);
  p.bezierCurveTo(44, -40, 50, -37, 53, -34);
  p.quadraticCurveTo(56, -31, 52, -29);
  p.bezierCurveTo(47, -29, 43, -30, 40, -28);
  p.bezierCurveTo(39, -20, 36, -10, 31, -3);
  p.quadraticCurveTo(28, 5, 20, 6);
  p.bezierCurveTo(10, 5, 0, 3, -10, 5);
  p.bezierCurveTo(-22, 8, -34, 6, -36, -2);
  p.quadraticCurveTo(-36, -9, -30, -12);
  p.closePath();
  const tail = new Path2D();
  tail.moveTo(-31, -11);
  tail.quadraticCurveTo(-38, -17, -36, -21);
  tail.quadraticCurveTo(-31, -17, -27, -12);
  tail.closePath();
  const ear = new Path2D();
  ear.moveTo(34, -37);
  ear.quadraticCurveTo(28, -43, 23, -43);
  ear.quadraticCurveTo(27, -38, 33, -34);
  ear.closePath();
  // legs: the front pair tucked forward, the hind pair stretched back – a flying leap
  const a = Math.sin(ph) * 3;
  const b = Math.cos(ph) * 2.5;
  const legs = [
    [24, -1, 36 + a, 8 - b, 48 + a, 3 - b, 6.5],
    [20, 2, 30 - a, 13 + b, 43 - a, 12 + b, 6],
    [-27, -3, -40 - a, 6, -56 - a, 6 + b, 9.5],
    [-22, 0, -34 + a, 12, -50 + a, 15 - b, 8.5],
  ].map(([x0, y0, x1, y1, x2, y2, w]) => {
    const l = new Path2D();
    limb(l, x0!, y0!, x1!, y1!, x2!, y2!, w!, 2);
    return l;
  });
  // antlers: two curved beams swept back, each with three tines
  const t = new Path2D();
  for (const [ox, oy] of [
    [0, 0],
    [3, -1],
  ] as const) {
    t.moveTo(35 + ox, -39 + oy);
    t.bezierCurveTo(34 + ox, -50 + oy, 30 + ox, -58 + oy, 22 + ox, -63 + oy);
    t.moveTo(34 + ox, -48 + oy);
    t.quadraticCurveTo(40 + ox, -52 + oy, 42 + ox, -58 + oy);
    t.moveTo(30 + ox, -55 + oy);
    t.quadraticCurveTo(35 + ox, -61 + oy, 34 + ox, -68 + oy);
    t.moveTo(25 + ox, -60 + oy);
    t.quadraticCurveTo(25 + ox, -67 + oy, 21 + ox, -72 + oy);
  }
  return { parts: [...legs.slice(1, 2), ...legs.slice(3), p, tail, ear, legs[0]!, legs[2]!], antlers: t };
}

/** The sleigh (front to +x, ending at x = -58), Santa holding the reins, and his sack (own path). */
function sleighShape(): { body: Path2D; runner: Path2D; sack: Path2D } {
  const p = new Path2D();
  // body: low waist, a front scroll and a high back that curls outward at the top
  p.moveTo(-136, 8);
  p.lineTo(-84, 8);
  p.bezierCurveTo(-70, 8, -60, 0, -58, -12);
  p.bezierCurveTo(-57, -22, -64, -27, -70, -24);
  p.bezierCurveTo(-75, -21, -73, -15, -68, -16);
  p.bezierCurveTo(-72, -9, -80, -7, -92, -7);
  p.lineTo(-122, -7);
  p.bezierCurveTo(-127, -10, -131, -22, -135, -32);
  p.bezierCurveTo(-138, -39, -146, -42, -150, -37);
  p.bezierCurveTo(-153, -32, -149, -27, -145, -29);
  p.bezierCurveTo(-149, -18, -148, 2, -136, 8);
  p.closePath();
  // Santa: seated, leaning forward with the reins
  p.moveTo(-118, -8);
  p.bezierCurveTo(-122, -22, -119, -34, -112, -36);
  p.bezierCurveTo(-104, -36, -98, -30, -90, -24);
  p.quadraticCurveTo(-86, -22, -88, -19);
  p.quadraticCurveTo(-98, -22, -104, -20);
  p.lineTo(-100, -8);
  p.closePath();
  p.moveTo(-104, -43);
  p.arc(-110, -43, 7, 0, TAU);
  // his hat: the crown over the head, the tip drooping back with its bobble
  p.moveTo(-117, -45);
  p.quadraticCurveTo(-111, -57, -103, -46);
  p.quadraticCurveTo(-113, -53, -122, -45);
  p.quadraticCurveTo(-120, -46, -117, -45);
  p.closePath();
  p.moveTo(-120.5, -43);
  p.arc(-123.5, -43, 3, 0, TAU);
  // the sack of presents in the back, tied at the top (drawn darker, behind the sleigh)
  const sack = new Path2D();
  sack.moveTo(-128, -6);
  sack.bezierCurveTo(-142, -6, -146, -22, -141, -33);
  sack.bezierCurveTo(-138, -39, -133, -40, -130, -38);
  sack.lineTo(-133, -45);
  sack.lineTo(-125, -42);
  sack.bezierCurveTo(-119, -35, -117, -16, -128, -6);
  sack.closePath();
  // runners with a curl at the front, on two struts
  const r = new Path2D();
  r.moveTo(-150, 22);
  r.lineTo(-70, 22);
  r.bezierCurveTo(-54, 22, -48, 14, -50, 6);
  r.bezierCurveTo(-51, 2, -56, 2, -56, 6);
  r.moveTo(-132, 8);
  r.lineTo(-136, 22);
  r.moveTo(-90, 8);
  r.lineTo(-86, 22);
  return { body: p, runner: r, sack };
}
const SLEIGH = sleighShape();

/**
 * Santa's sleigh behind a pair of leaping reindeer: one golden silhouette like a fine Christmas
 * card, with a soft glow and a trail of glitter.
 */
const sleigh: ActorModule = {
  id: 'sleigh',
  upright: true,
  draw(g, pose, info) {
    const M = GOLD;
    const s = info.sizePx;
    const t = info.t;
    // the glitter trail behind (drawn before the facing so it always trails)
    g.save();
    g.globalCompositeOperation = 'lighter';
    const back = Math.cos(pose.angle) < 0 ? 1 : -1;
    for (let j = 0; j < 26; j++) {
      const f = j / 26;
      const x = back * (s * 1.0 + f * s * 4.2);
      const y = s * 0.12 + Math.sin(f * 6 + t * 2 + info.seed) * s * 0.16 + f * s * 0.25;
      const tw = 0.5 + 0.5 * Math.sin(t * 9 + j * 2.3 + info.seed);
      blit(g, 'star', j % 3 ? M.main : M.hi, x, y, s * (0.16 - f * 0.1), (1 - f) * 0.75 * tw);
    }
    blit(g, 'glow', M.hi, 0, 0, s * 2.2, 0.16);
    g.restore();

    // the photo sleigh with four reindeer (look "images"): it rides gently up and down
    const img = use(SLEIGH_IMG);
    if (img) {
      g.save();
      face(g, pose.angle, 0.2);
      const len = s * 4.2;
      const hh = (len * img.naturalHeight) / img.naturalWidth;
      const bob = Math.sin(t * 2.2 + info.seed) * s * 0.04;
      g.drawImage(sized(SLEIGH_IMG, hh), -s * 1.25, -hh * 0.6 + bob, len, hh);
      g.restore();
      return;
    }

    g.save();
    face(g, pose.angle, 0.2);
    const u = s / 125;
    g.scale(u, u);
    g.translate(30, 4 + Math.sin(t * 2.2 + info.seed) * 2);
    const fill = g.createLinearGradient(0, -80, 0, 24);
    fill.addColorStop(0, M.hi);
    fill.addColorStop(0.55, M.main);
    fill.addColorStop(1, M.deep);
    g.fillStyle = fill;
    g.strokeStyle = fill;
    g.shadowColor = rgba(M.main, 0.9);
    g.shadowBlur = s * 0.12;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const ph = t * 7 + info.seed;
    // reins first, so the shapes sit on top
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(-90, -21);
    g.quadraticCurveTo(-10, -16 + Math.sin(ph) * 2, 76, -30);
    g.moveTo(-90, -21);
    g.quadraticCurveTo(0, -28 + Math.sin(ph) * 2, 96, -46);
    g.stroke();
    // the far reindeer (ahead, higher and dimmer – the pair seen from the side), then the near one
    g.save();
    g.globalAlpha = 0.62;
    g.translate(46, -16);
    const far = reindeer(ph + 1.3);
    for (const q of far.parts) g.fill(q);
    g.lineWidth = 1.7;
    g.stroke(far.antlers);
    g.restore();
    g.translate(26, 0);
    const near = reindeer(ph);
    for (const q of near.parts) g.fill(q);
    g.lineWidth = 1.9;
    g.stroke(near.antlers);
    g.translate(-26, 0);
    g.save();
    g.fillStyle = M.deep;
    g.fill(SLEIGH.sack);
    g.restore();
    g.fill(SLEIGH.body);
    g.lineWidth = 3;
    g.stroke(SLEIGH.runner);
    g.restore();
  },
  sound(snd) {
    snd.chime({ notes: [1568, 1760, 1568, 1976], gain: 0.03, spacing: 0.09 });
  },
};

/** A paper sky lantern glowing warm, swaying gently on its way. */
const lantern: ActorModule = {
  id: 'lantern',
  upright: true,
  draw(g, _pose, info) {
    const s = info.sizePx;
    const t = info.t;
    const flick = 0.85 + 0.1 * Math.sin(t * 11 + info.seed) + 0.05 * Math.sin(t * 23 + info.seed * 2);
    g.save();
    g.rotate(Math.sin(t * 1.3 + info.seed) * 0.08);
    g.globalCompositeOperation = 'lighter';
    blit(g, 'glow', '#ffb45a', 0, 0, s * 2.6, 0.45 * flick);
    g.globalCompositeOperation = 'source-over';
    // paper body: wider on top, open at the bottom
    const grad = g.createLinearGradient(0, -s * 0.6, 0, s * 0.5);
    grad.addColorStop(0, rgba('#ffcf8a', 0.85));
    grad.addColorStop(0.7, rgba('#ff9a3c', 0.9 * flick));
    grad.addColorStop(1, rgba('#fff0c8', flick));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-s * 0.36, -s * 0.5);
    g.quadraticCurveTo(0, -s * 0.66, s * 0.36, -s * 0.5);
    g.lineTo(s * 0.26, s * 0.42);
    g.quadraticCurveTo(0, s * 0.5, -s * 0.26, s * 0.42);
    g.closePath();
    g.fill();
    // paper ribs and the rims: a real lantern, not a plain block
    g.save();
    g.clip();
    g.strokeStyle = rgba('#7a3d10', 0.22);
    g.lineWidth = Math.max(1, s * 0.018);
    g.beginPath();
    for (const f of [-0.5, 0, 0.5]) {
      g.moveTo(f * s * 0.36, -s * 0.62);
      g.lineTo(f * s * 0.26, s * 0.48);
    }
    g.stroke();
    const inner = g.createRadialGradient(0, s * 0.3, 0, 0, s * 0.3, s * 0.6);
    inner.addColorStop(0, rgba('#fff6dc', 0.55 * flick));
    inner.addColorStop(1, rgba('#fff6dc', 0));
    g.fillStyle = inner;
    g.fillRect(-s, -s, s * 2, s * 2);
    g.restore();
    g.strokeStyle = rgba('#ffe2b0', 0.75);
    g.lineWidth = Math.max(1, s * 0.03);
    g.beginPath();
    g.moveTo(-s * 0.36, -s * 0.5);
    g.quadraticCurveTo(0, -s * 0.66, s * 0.36, -s * 0.5);
    g.moveTo(-s * 0.26, s * 0.42);
    g.quadraticCurveTo(0, s * 0.5, s * 0.26, s * 0.42);
    g.stroke();
    // the little flame inside
    g.globalCompositeOperation = 'lighter';
    blit(g, 'glow', '#fff4dc', 0, s * 0.3, s * 0.35, flick);
    g.restore();
  },
};

/** An ice crystal that drifts and turns slowly, catching the light now and then. */
const crystal: ActorModule = {
  id: 'crystal',
  upright: true,
  draw(g, _pose, info) {
    const M = MOODS.silver ?? GOLD;
    const s = info.sizePx;
    const t = info.t;
    const glint = Math.pow(Math.max(0, Math.sin(t * 1.7 + info.seed)), 12);
    g.save();
    g.rotate(t * 0.35 + info.seed);
    g.globalCompositeOperation = 'lighter';
    blit(g, 'glow', M.main, 0, 0, s * 1.6, 0.25 + 0.4 * glint);
    g.globalCompositeOperation = 'source-over';
    if (photoFlake(g, info.seed * 13, 0, 0, s * 0.7, 1, 0)) {
      // the real crystal, with a glint wandering over it now and then
      g.globalCompositeOperation = 'lighter';
      photoFlake(g, info.seed * 13, 0, 0, s * 0.7, 0.35 * glint, 0);
      blit(g, 'star', M.hi, s * 0.5 * Math.cos(t), s * 0.5 * Math.sin(t), s * 0.35, glint);
      g.restore();
      return;
    }
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgba(M.hi, 0.9);
    g.lineCap = 'round';
    g.lineWidth = Math.max(1.2, s * 0.045);
    g.beginPath();
    for (let a = 0; a < 6; a++) {
      const c = Math.cos((a * TAU) / 6);
      const d = Math.sin((a * TAU) / 6);
      g.moveTo(0, 0);
      g.lineTo(c * s * 0.6, d * s * 0.6);
      for (const [r, b] of [
        [0.3, 0.16],
        [0.45, 0.1],
      ] as const) {
        const x = c * s * r;
        const y = d * s * r;
        for (const side of [1, -1]) {
          const e = (a * TAU) / 6 + side * 0.9;
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(e) * s * b, y + Math.sin(e) * s * b);
        }
      }
    }
    g.stroke();
    blit(g, 'star', M.hi, s * 0.6 * Math.cos(t), s * 0.6 * Math.sin(t), s * 0.35, glint);
    g.restore();
  },
};

export const actors: ActorModule[] = [goldStar, sleigh, lantern, crystal];
