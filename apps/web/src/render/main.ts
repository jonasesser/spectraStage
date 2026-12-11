/**
 * Offline renderer (memory videos): the show's real StageRenderer, driven frame by frame on a
 * virtual clock instead of the live one, so a headless browser can record a show at 4K in any
 * speed. Used by scripts/memory-video; not part of the live app.
 */
import { StageRenderer } from '@spectrastage/engine';
import { catalog } from '@spectrastage/catalog/manifests';
import { loadThemeRuntime } from '@spectrastage/catalog/runtime';
import type { SessionState } from '@spectrastage/shared';
import { greetingPhotosFor } from '../lib/greetingPhotos.ts';
import { brandLogoFor, showVideosFor } from '../lib/videos.ts';

let vnow = 0;
let r: StageRenderer | null = null;
let canvas = document.getElementById('c') as HTMLCanvasElement;
let conn: { authToken: string } | null = null;

const api = {
  init(token: string, width: number) {
    // (the same connection object keeps the loaded greeting photos and logos)
    if (conn?.authToken !== token) conn = { authToken: token };
    r = new StageRenderer({
      canvas,
      catalog,
      loadRuntime: loadThemeRuntime,
      now: () => vnow,
      preview: true,
      maxPixelRatio: 1,
      readable: true,
      fixedWidth: width,
      maxRenderPixels: width * Math.round((width * 9) / 16),
    });
    r.setGreetingPhotos(greetingPhotosFor(conn, false).get);
    r.setBrandLogo(brandLogoFor(conn).get);
    r.setVideos(showVideosFor(conn).url);
  },
  setState(state: SessionState, viewport: { x: number; y: number; w: number; h: number }) {
    r!.setState(state, null);
    r!.setPreviewViewport(viewport);
  },
  /** Draw the picture at show time t (ms). */
  frame(t: number) {
    const rr = r as unknown as { frame(w: number): void; lastFrame: number; gain: number };
    // a jump back in time (warm-up, pre-roll): start the frame clock afresh, picture fully up
    if (t < vnow) {
      rr.lastFrame = 0;
      rr.gain = 1;
    }
    vnow = t;
    rr.frame(t);
  },
  /**
   * A fresh renderer (on a fresh canvas) after the warm-up: no scene instance or crossfade is
   * carried over, while the images the warm-up loaded stay cached.
   */
  reset(width: number) {
    r?.dispose();
    const c = document.createElement('canvas');
    c.id = 'c';
    canvas.replaceWith(c);
    canvas = c;
    vnow = 0;
    api.init(conn!.authToken, width);
  },
  stats: () => r?.stats(),
};
(window as unknown as { __render: typeof api }).__render = api;
