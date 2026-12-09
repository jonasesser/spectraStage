/**
 * Embedded YouTube videos on a projector PC. A YouTube player cannot be drawn into the WebGL
 * picture, so it is laid over it: an iframe, bent with a CSS perspective transform onto the four
 * corners where the video's place on the surface lands in this projector's picture (pose or
 * corner calibration). It is kept in step with the show clock (seeks when it drifts).
 * Limits: masks, soft edges and the mesh fine-tuning do not apply to it.
 */
import { useEffect, useRef } from 'react';
import type { StageRenderer } from '@spectrastage/engine';
import { computeHomography, youtubeId, youtubeRect, type Quad } from '@spectrastage/shared';

const W0 = 1280;
const H0 = 720;

interface Player {
  key: string;
  id: string;
  box: HTMLDivElement;
  frame: HTMLIFrameElement;
  ready: boolean;
  time: number | null;
  timeAt: number;
  duration: number;
  lastSeek: number;
  sound: boolean;
  volume: number;
}

function send(p: Player, func: string, args: unknown[] = []): void {
  p.frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: p.key }), '*');
}

function matrix3d(q: Quad): string | null {
  const h = computeHomography(
    [
      { x: 0, y: 0 },
      { x: W0, y: 0 },
      { x: W0, y: H0 },
      { x: 0, y: H0 },
    ],
    q,
  );
  if (!h) return null;
  return `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,${h[8]})`;
}

export function YouTubeLayer({
  renderer,
  now,
  hidden,
  volume,
}: {
  renderer: () => StageRenderer | null;
  now: () => number;
  /** Blackout / not running: no video (and no sound). */
  hidden: boolean;
  /** Overall volume of this projector (0..1). */
  volume: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const volRef = useRef(volume);
  volRef.current = volume;

  useEffect(() => {
    const players = new Map<string, Player>();
    const onMessage = (e: MessageEvent) => {
      if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
      let d: {
        event?: string;
        id?: string;
        info?: { currentTime?: number; duration?: number; playerState?: number };
      };
      try {
        d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const p = [...players.values()].find((x) => x.frame.contentWindow === e.source);
      if (!p) return;
      if (d.event === 'onReady' || (d.event === 'infoDelivery' && !p.ready)) {
        p.ready = true;
        if (p.sound) {
          send(p, 'unMute');
          send(p, 'setVolume', [p.volume]);
        } else send(p, 'mute');
        send(p, 'playVideo');
      }
      if (d.event === 'infoDelivery' && d.info) {
        if (typeof d.info.duration === 'number' && d.info.duration > 0) p.duration = d.info.duration;
        if (typeof d.info.currentTime === 'number') {
          p.time = d.info.currentTime;
          p.timeAt = performance.now();
        }
      }
    };
    window.addEventListener('message', onMessage);

    const tick = () => {
      const r = renderer();
      const el = host.current;
      const seen = new Set<string>();
      if (r && el && !hiddenRef.current) {
        const vw = el.clientWidth;
        const vh = el.clientHeight;
        for (const e of r.embeds().slice(0, 2)) {
          const id = youtubeId(String(e.params.url ?? ''));
          if (!id) continue;
          const fit = String(e.params.fit ?? 'contain');
          const size = typeof e.params.size === 'number' ? e.params.size : 1;
          const box = youtubeRect(e.rect.w, e.rect.h, fit, size);
          const pts = [
            [box.x, box.y],
            [box.x + box.w, box.y],
            [box.x + box.w, box.y + box.h],
            [box.x, box.y + box.h],
          ].map(([x, y]) => r.screenPoint(e.surfaceId, e.rect.x + x!, e.rect.y + y!));
          if (pts.some((p) => !p)) continue;
          const tf = matrix3d(pts.map((p) => ({ x: p![0] * vw, y: p![1] * vh })) as Quad);
          if (!tf) continue;
          const start = typeof e.params.start === 'number' ? e.params.start : 0;
          const sound = e.params.sound === true;
          const vol = Math.round(
            (typeof e.params.volume === 'number' ? e.params.volume : 70) * volRef.current,
          );
          const key = `${e.key}|${id}|${start}|${sound ? 1 : 0}`;
          seen.add(key);
          let p = players.get(key);
          if (!p) {
            const b = document.createElement('div');
            b.className = 'yt-embed';
            b.style.cssText = `position:absolute;left:0;top:0;width:${W0}px;height:${H0}px;transform-origin:0 0;pointer-events:none;background:#000;`;
            const f = document.createElement('iframe');
            const q = new URLSearchParams({
              enablejsapi: '1',
              autoplay: '1',
              mute: sound ? '0' : '1',
              controls: '0',
              disablekb: '1',
              rel: '0',
              playsinline: '1',
              iv_load_policy: '3',
              loop: '1',
              playlist: id,
              start: String(Math.floor(start)),
              origin: location.origin,
            });
            f.src = `https://www.youtube-nocookie.com/embed/${id}?${q}`;
            f.allow = 'autoplay; encrypted-media';
            f.referrerPolicy = 'strict-origin-when-cross-origin';
            f.style.cssText = 'width:100%;height:100%;border:0;display:block;';
            f.addEventListener('load', () => {
              // ask the player to report its time (infoDelivery messages)
              f.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening', id: key, channel: 'widget' }),
                '*',
              );
            });
            b.appendChild(f);
            el.appendChild(b);
            p = {
              key,
              id,
              box: b,
              frame: f,
              ready: false,
              time: null,
              timeAt: 0,
              duration: 0,
              lastSeek: 0,
              sound,
              volume: vol,
            };
            players.set(key, p);
          }
          if (p.box.style.transform !== tf) p.box.style.transform = tf;
          if (p.sound && p.ready && p.volume !== vol) {
            p.volume = vol;
            send(p, 'setVolume', [vol]);
          }
          // in step with the show: where it should be now vs. where the player says it is
          if (p.ready && p.time !== null && performance.now() - p.lastSeek > 4000) {
            let want = start + Math.max(0, now() - e.startedAt) / 1000;
            if (p.duration > 1) want = start + ((want - start) % Math.max(1, p.duration - start));
            const is = p.time + (performance.now() - p.timeAt) / 1000;
            if (Math.abs(is - want) > 1.2) {
              send(p, 'seekTo', [want, true]);
              send(p, 'playVideo');
              p.lastSeek = performance.now();
            }
          }
        }
      }
      for (const [k, p] of players)
        if (!seen.has(k)) {
          p.box.remove();
          players.delete(k);
        }
    };
    const t = window.setInterval(tick, 100);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('message', onMessage);
      for (const p of players.values()) p.box.remove();
      players.clear();
    };
  }, [renderer, now]);

  return (
    <div
      ref={host}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 1 }}
    />
  );
}
