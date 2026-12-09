/**
 * A turning mirror ball for later in the evening: it hangs at the top of the main wall and throws
 * its light spots over every wall, the floor and the ceiling – the whole room turns with it. The
 * colour is chosen by whoever runs the show (never by the guests).
 */
import type { SceneModule } from '@spectrastage/engine';
import { canvasScene, hash01, TAU } from '@spectrastage/engine';
import { blit, rgba, speedOf, str, view, type View } from '../kit.ts';

/** The colours the ball can glow in ('rainbow' = all of them, each spot its own). */
export const DISCO_COLORS: Record<string, string[]> = {
  rainbow: ['#ff4f8b', '#ffb43c', '#fff16a', '#5cf08a', '#4fc3ff', '#a77bff'],
  white: ['#ffffff', '#eef4ff'],
  gold: ['#ffd27a', '#ffe9b8'],
  red: ['#ff3b4e', '#ff7a6a'],
  blue: ['#3f7bff', '#7fb2ff'],
  green: ['#2fe07a', '#8cffb8'],
  pink: ['#ff5fb8', '#ffa3d6'],
  purple: ['#9b5cff', '#c7a3ff'],
};

const SPOTS = 340;

/** The ball's place: top middle of the main wall (meters, y down) and its radius. */
function ball(v: View): { x: number; y: number; r: number } {
  const r = Math.min(v.main.w, v.main.h) * 0.1;
  return { x: v.main.x + v.main.w / 2, y: v.main.y + Math.max(r * 1.6, v.main.h * 0.2), r };
}

export const discoBall: SceneModule = canvasScene('discoBall', (g, s, f) => {
  const v = view(s);
  const cols = DISCO_COLORS[str(s, 'color', 'rainbow')] ?? DISCO_COLORS.rainbow!;
  const t = f.time * speedOf(s);
  const rot = t * 0.32;
  const B = ball(v);
  // the dark room, with a faint glow of the chosen colour
  g.fillStyle = '#030308';
  g.fillRect(0, 0, s.w, s.h);
  const amb = g.createRadialGradient(s.w / 2, s.h * 0.4, 0, s.w / 2, s.h * 0.4, Math.max(s.w, s.h) * 0.8);
  amb.addColorStop(0, rgba(cols[0]!, 0.08));
  amb.addColorStop(1, rgba(cols[0]!, 0));
  g.fillStyle = amb;
  g.fillRect(0, 0, s.w, s.h);

  // the spots: fixed directions on the ball, turning around its vertical axis
  g.globalCompositeOperation = 'lighter';
  const D = Math.max(v.main.w * 0.5, 1.5);
  for (let i = 0; i < SPOTS; i++) {
    const h = (n: number) => hash01(v.seed + i * 977 + n * 131);
    const lat = Math.asin(h(1) * 2 - 1) * 0.92;
    const col = cols[Math.floor(h(3) * cols.length) % cols.length]!;
    const size = v.ppm * (0.045 + h(4) * 0.05);
    const flash = 0.55 + 0.45 * Math.sin(t * (1.5 + h(5) * 3) + h(6) * TAU);
    // a short streak behind each spot: it moves
    for (let k = 0; k < 3; k++) {
      const lon = h(2) * TAU + rot - k * 0.012;
      const p = place(v, B, lon, lat, D);
      if (!p) break;
      const a = flash * (k === 0 ? 0.95 : 0.35 / k);
      if (k === 0) blit(g, 'glow', col, v.X(p[0]), v.Y(p[1]), size * 2.6, a * 0.35);
      blit(g, 'dot', col, v.X(p[0]), v.Y(p[1]), size * (1 - k * 0.2), a);
    }
  }
  g.globalCompositeOperation = 'source-over';

  if (v.role === 'main') drawBall(g, v, B, cols, rot, t);
});

/** Where a ray from the ball lands on this surface (world meters), or null when not here. */
function place(
  v: View,
  B: { x: number; y: number },
  lon: number,
  lat: number,
  D: number,
): [number, number] | null {
  const a = ((lon % TAU) + TAU) % TAU; // 0 = straight at the viewer / the middle of the main wall
  const signed = a > Math.PI ? a - TAU : a;
  if (v.role === 'main' || v.role === 'side') {
    if (Math.abs(lat) > 0.75) return null;
    let x: number;
    if (v.wrap) x = B.x + (signed / TAU) * v.wrap.w;
    else {
      if (Math.abs(signed) > 1.35) return null;
      x = B.x + Math.tan(signed) * D;
    }
    const mid = v.walls.y + v.walls.h * 0.45;
    const y = mid - Math.tan(lat) * v.walls.h * 0.55;
    if (y < v.walls.y || y > v.walls.y + v.walls.h) return null;
    for (const xx of v.xs(x, 0.1)) if (xx > v.r.x - 0.1 && xx < v.r.x + v.r.w + 0.1) return [xx, y];
    return null;
  }
  // floor and ceiling: rings around the middle, the steeper the ray the closer to it
  const down = v.role === 'ground';
  if (down ? lat > -0.55 : lat < 0.55) return null;
  const k = (Math.PI / 2 - Math.abs(lat)) / (Math.PI / 2 - 0.55);
  const R = Math.max(v.r.w, v.r.h) * 0.62 * k;
  const x = v.r.x + v.r.w / 2 + Math.sin(signed) * R;
  const y = v.r.y + v.r.h / 2 + Math.cos(signed) * R * (down ? 1 : -1);
  return [x, y];
}

/** The ball itself: mirror tiles in rows, turning, some catching the light. */
function drawBall(
  g: CanvasRenderingContext2D,
  v: View,
  B: { x: number; y: number; r: number },
  cols: string[],
  rot: number,
  t: number,
): void {
  const cx = v.X(B.x);
  const cy = v.Y(B.y);
  const R = B.r * v.ppm;
  // the wire and the cap
  g.strokeStyle = 'rgba(200,200,210,0.55)';
  g.lineWidth = Math.max(1, R * 0.03);
  g.beginPath();
  g.moveTo(cx, v.Y(v.main.y));
  g.lineTo(cx, cy - R);
  g.stroke();
  g.fillStyle = '#9a9aa6';
  g.fillRect(cx - R * 0.12, cy - R * 1.04, R * 0.24, R * 0.12);
  // a soft halo in the colour
  g.globalCompositeOperation = 'lighter';
  blit(g, 'glow', cols[0]!, cx, cy, R * 3.2, 0.22);
  g.globalCompositeOperation = 'source-over';
  // the sphere: dark glass, lighter on the upper left
  const body = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
  body.addColorStop(0, '#c9ccd6');
  body.addColorStop(0.55, '#5a5e6c');
  body.addColorStop(1, '#16171e');
  g.fillStyle = body;
  g.beginPath();
  g.arc(cx, cy, R, 0, TAU);
  g.fill();
  g.save();
  g.clip();
  // the tiles: rows of latitude, columns turning with the ball
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    const la0 = -Math.PI / 2 + (r / rows) * Math.PI;
    const la1 = -Math.PI / 2 + ((r + 1) / rows) * Math.PI;
    const lam = (la0 + la1) / 2;
    const n = Math.max(6, Math.round(28 * Math.cos(lam)));
    for (let c = 0; c < n; c++) {
      const lo0 = (c / n) * TAU + rot;
      const lo1 = ((c + 0.92) / n) * TAU + rot;
      const lom = (lo0 + lo1) / 2;
      if (Math.cos(lom) <= 0.02) continue; // the back of the ball
      const pt = (la: number, lo: number): [number, number] => [
        cx + R * Math.cos(la) * Math.sin(lo),
        cy + R * Math.sin(la),
      ];
      const q = [pt(la0 + 0.01, lo0), pt(la0 + 0.01, lo1), pt(la1 - 0.01, lo1), pt(la1 - 0.01, lo0)];
      // light from the upper left, plus a flash now and then; some tiles carry the colour
      const nx = Math.cos(lam) * Math.sin(lom);
      const ny = Math.sin(lam);
      const nz = Math.cos(lam) * Math.cos(lom);
      const lit = Math.max(0, -0.45 * nx - 0.55 * ny + 0.7 * nz);
      const id = r * 97 + c;
      const fl = Math.pow(Math.max(0, Math.sin(t * 2.2 + hash01(id) * TAU)), 18);
      const tint = hash01(id + 5) < 0.3 ? cols[id % cols.length]! : '#e6e9f2';
      g.fillStyle = rgba(tint, 0.18 + lit * 0.62 + fl * 0.4);
      g.beginPath();
      g.moveTo(q[0]![0], q[0]![1]);
      for (const p of q.slice(1)) g.lineTo(p[0], p[1]);
      g.closePath();
      g.fill();
      if (fl > 0.6) {
        g.globalCompositeOperation = 'lighter';
        const [px, py] = pt(lam, lom);
        blit(g, 'star', '#ffffff', px, py, R * 0.32, (fl - 0.6) * 2.2, t);
        g.globalCompositeOperation = 'source-over';
      }
    }
  }
  g.restore();
  // a thin rim of light
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = Math.max(1, R * 0.025);
  g.beginPath();
  g.arc(cx, cy, R, 0, TAU);
  g.stroke();
}
