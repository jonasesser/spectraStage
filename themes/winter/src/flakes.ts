/**
 * Photo snow crystals (look "images"): seven real crystal shapes, drawn turning slowly. Sizes are
 * bucketed to octaves so each crystal is scaled down only a few times, never per frame.
 */
import F1 from '../assets/flakes/flake_1.webp';
import F2 from '../assets/flakes/flake_2.webp';
import F3 from '../assets/flakes/flake_3.webp';
import F4 from '../assets/flakes/flake_4.webp';
import F5 from '../assets/flakes/flake_5.webp';
import F6 from '../assets/flakes/flake_6.webp';
import F7 from '../assets/flakes/flake_7.webp';
import { sized, use } from './images.ts';

export const FLAKES = [F1, F2, F3, F4, F5, F6, F7];

/**
 * Draws crystal `pick` (any number, wraps) centred at x,y with radius r. Returns false when the
 * photo is not available (drawn look, or not loaded yet) so the caller draws its drawn crystal.
 */
export function photoFlake(
  g: CanvasRenderingContext2D,
  pick: number,
  x: number,
  y: number,
  r: number,
  alpha: number,
  rot: number,
): boolean {
  const url = FLAKES[((Math.floor(pick) % FLAKES.length) + FLAKES.length) % FLAKES.length]!;
  if (!use(url)) return false;
  if (alpha <= 0.003) return true;
  const d = r * 2;
  const bucket = Math.pow(2, Math.ceil(Math.log2(Math.max(16, d))));
  const img = sized(url, bucket);
  g.save();
  g.globalAlpha *= Math.min(1, alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.drawImage(img, -r, -r, d, d);
  g.restore();
  return true;
}
