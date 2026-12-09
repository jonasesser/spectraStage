/**
 * Embedded YouTube videos: the video id from what people paste (links of every kind or the bare
 * id) and where the 16:9 picture sits on a surface.
 */

/** The 11-character video id of a YouTube link or id (null when there is none). */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m =
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/.exec(
      s,
    );
  return m ? m[1]! : null;
}

/** Where the 16:9 video sits on a surface of w × h (same units out as in). */
export function youtubeRect(
  w: number,
  h: number,
  fit: string,
  size = 1,
): { x: number; y: number; w: number; h: number } {
  if (fit === 'fill') {
    const vw = w * size;
    const vh = h * size;
    return { x: (w - vw) / 2, y: (h - vh) / 2, w: vw, h: vh };
  }
  const vw = Math.min(w, (h * 16) / 9) * size;
  const vh = (vw * 9) / 16;
  return { x: (w - vw) / 2, y: (h - vh) / 2, w: vw, h: vh };
}
