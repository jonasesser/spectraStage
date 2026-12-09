import type { EffectRef, Playback, Playlist, PlaylistItem, SceneRef, Transition } from './schema.ts';
import { createRng, hashInts } from './random.ts';

export interface PlaylistPosition {
  index: number;
  item: PlaylistItem;
  /** Absolute server time at which the current item started. */
  itemStart: number;
  /** Absolute server time at which the item ends (Infinity if held at the end). */
  itemEnd: number;
  /** Increments every time the playlist wraps around (for seeding). */
  cycle: number;
  ended: boolean;
}

const MAX_WALK = 100000;

/**
 * Deterministically computes which playlist item is active at `now`.
 * Every client computes the same result from the same playback anchor + synced clock,
 * so playlists continue advancing while a display is offline.
 */
export function playlistPosition(
  playlist: Playlist,
  playback: Extract<Playback, { mode: 'playlist' }>,
  now: number,
): PlaylistPosition | null {
  const items = playlist.items;
  if (items.length === 0) return null;
  const effectiveNow = playback.pausedAt ?? now;
  let index = Math.min(playback.anchorIndex, items.length - 1);
  let start = playback.anchorTime;
  let cycle = 0;
  const dur = (i: number) => (items[i] as PlaylistItem).durationSec * 1000;

  if (effectiveNow < start) {
    const item = items[index] as PlaylistItem;
    return { index, item, itemStart: start, itemEnd: start + dur(index), cycle, ended: false };
  }

  // Walk to the end of the list from the anchor.
  while (index < items.length && start + dur(index) <= effectiveNow) {
    start += dur(index);
    index++;
  }
  if (index < items.length) {
    const item = items[index] as PlaylistItem;
    return { index, item, itemStart: start, itemEnd: start + dur(index), cycle, ended: false };
  }
  if (!playlist.loop) {
    const last = items.length - 1;
    const item = items[last] as PlaylistItem;
    return { index: last, item, itemStart: start - dur(last), itemEnd: Infinity, cycle, ended: true };
  }
  // Loop: skip whole cycles arithmetically, then walk.
  const total = items.reduce((s, it) => s + it.durationSec * 1000, 0);
  const remaining = effectiveNow - start;
  const cycles = Math.floor(remaining / total);
  start += cycles * total;
  cycle = 1 + cycles;
  index = 0;
  let guard = 0;
  while (start + dur(index) <= effectiveNow && guard++ < MAX_WALK) {
    start += dur(index);
    index = (index + 1) % items.length;
    if (index === 0) cycle++;
  }
  const item = items[index] as PlaylistItem;
  return { index, item, itemStart: start, itemEnd: start + dur(index), cycle, ended: false };
}

export interface ActiveScene {
  scene: SceneRef;
  /** Unique key for this scene activation; a change means "start a new scene instance". */
  key: string;
  seed: number;
  startedAt: number;
  transition: Transition;
  /** Present when driven by a playlist. */
  position?: PlaylistPosition;
}

export function activeScene(
  playback: Playback,
  playlists: readonly Playlist[],
  now: number,
): ActiveScene | null {
  if (playback.mode === 'scene') {
    return {
      scene: playback.scene,
      key: `s:${playback.seed}:${playback.startedAt}`,
      seed: playback.seed,
      startedAt: playback.startedAt,
      transition: playback.transition,
    };
  }
  const playlist = playlists.find((p) => p.id === playback.playlistId);
  if (!playlist) return null;
  const pos = playlistPosition(playlist, playback, now);
  if (!pos) return null;
  const seed = hashInts(playback.seed, pos.cycle * 1000 + pos.index);
  return {
    scene: pos.item.scene,
    key: `p:${playlist.id}:${playback.seed}:${playback.anchorTime}:${pos.cycle}:${pos.index}`,
    seed,
    startedAt: pos.itemStart,
    transition: pos.item.transition,
    position: pos,
  };
}

const INSERT_FADE: Transition = { type: 'crossfade', durationMs: 2500 };

/**
 * What a surface shows at `now`: a scene played in between (fades in, plays once) – or its
 * playback; right after an inserted scene the scene underneath starts afresh with a crossfade.
 */
export function activeSceneFor(
  surface: {
    playback: Playback;
    insert?: { id: string; scene: SceneRef; seed: number; startedAt: number; endAt: number; keep?: boolean };
  },
  playlists: readonly Playlist[],
  now: number,
): ActiveScene | null {
  // (a scene lying over the running one leaves it alone – see overlaySceneFor)
  const ins = surface.insert?.keep ? undefined : surface.insert;
  if (ins && now >= ins.startedAt - 50 && now < ins.endAt)
    return {
      scene: ins.scene,
      key: `i:${ins.id}`,
      seed: ins.seed,
      startedAt: ins.startedAt,
      transition: INSERT_FADE,
    };
  const base = activeScene(surface.playback, playlists, now);
  if (base && ins && now >= ins.endAt && base.startedAt < ins.endAt)
    return { ...base, key: `${base.key}:after:${ins.id}`, startedAt: ins.endAt, transition: INSERT_FADE };
  return base;
}

/** A scene lying over the running one: played in by hand, or timed in the playlist item. */
export interface OverlayScene extends ActiveScene {
  endAt: number;
  /** Only on the main wall (a video). */
  mainOnly?: boolean;
}

/**
 * A scene played in over the running one (that goes on underneath), while it plays – one played
 * in by hand wins over one the playlist item brings at its time.
 */
export function overlaySceneFor(
  surface: {
    playback?: Playback;
    insert?: { id: string; scene: SceneRef; seed: number; startedAt: number; endAt: number; keep?: boolean };
  },
  now: number,
  playlists?: readonly Playlist[],
): OverlayScene | null {
  const ins = surface.insert;
  if (ins?.keep && now >= ins.startedAt - 50 && now < ins.endAt)
    return {
      scene: ins.scene,
      key: `o:${ins.id}`,
      seed: ins.seed,
      startedAt: ins.startedAt,
      transition: INSERT_FADE,
      endAt: ins.endAt,
    };
  // a scene played in instead of the playback: nothing of the playlist lies over it
  if (ins && !ins.keep && now >= ins.startedAt - 50 && now < ins.endAt) return null;
  if (!playlists || surface.playback?.mode !== 'playlist') return null;
  const base = activeScene(surface.playback, playlists, now);
  const pos = base?.position;
  if (!base || !pos?.item.overlays) return null;
  for (let i = 0; i < pos.item.overlays.length; i++) {
    const o = pos.item.overlays[i]!;
    const startedAt = pos.itemStart + o.atSec * 1000;
    const endAt = Math.min(startedAt + o.sec * 1000, pos.itemEnd);
    if (now < startedAt - 50 || now >= endAt) continue;
    return {
      scene: o.scene,
      key: `${base.key}:o${i}`,
      seed: hashInts(base.seed, 0x0e1 + i),
      startedAt,
      transition: INSERT_FADE,
      endAt,
      ...(o.main ? { mainOnly: true } : {}),
    };
  }
  return null;
}

export interface ScheduledEffect {
  at: number;
  effect: EffectRef;
  seed: number;
  key: string;
}

/** Timed effect cues of the active playlist item (absolute times). */
export function itemCueSchedule(active: ActiveScene): ScheduledEffect[] {
  const pos = active.position;
  const cues = pos?.item.cues;
  if (!pos || !cues) return [];
  return cues.map((c, i) => ({
    at: pos.itemStart + c.atSec * 1000,
    effect: { themeId: c.themeId, effectId: c.effectId },
    seed: hashInts(active.seed, 0xc0e + i),
    key: `${active.key}:c${i}`,
  }));
}

/** Deterministic ambient effect schedule for one playlist item activation. */
export function ambientSchedule(active: ActiveScene): ScheduledEffect[] {
  const pos = active.position;
  const ambient = pos?.item.ambient;
  if (!pos || !ambient || ambient.effects.length === 0) return [];
  const rng = createRng(hashInts(active.seed, 0xa11b));
  const minGap = Math.min(ambient.minGapSec, ambient.maxGapSec) * 1000;
  const maxGap = Math.max(ambient.minGapSec, ambient.maxGapSec) * 1000;
  const end = Number.isFinite(pos.itemEnd) ? pos.itemEnd : pos.itemStart + 3600_000;
  const out: ScheduledEffect[] = [];
  let t = pos.itemStart + minGap + rng() * (maxGap - minGap);
  let n = 0;
  while (t < end - 1500 && n < 500) {
    const effect = ambient.effects[Math.floor(rng() * ambient.effects.length)] as EffectRef;
    out.push({ at: t, effect, seed: Math.floor(rng() * 2 ** 31), key: `${active.key}:a${n}` });
    t += minGap + rng() * (maxGap - minGap);
    n++;
  }
  return out;
}

export interface TimeWindow {
  start: number;
  end: number;
}

/**
 * When the playlist lays its timed videos / scenes over the running one on this surface, from
 * `from` up to `until` (absolute show times, sorted) – e.g. so guest greetings wait for them.
 */
export function timedOverlayWindows(
  surface: { playback?: Playback },
  playlists: readonly Playlist[],
  from: number,
  until: number,
): TimeWindow[] {
  const pb = surface.playback;
  if (pb?.mode !== 'playlist' || pb.pausedAt !== null) return [];
  const playlist = playlists.find((p) => p.id === pb.playlistId);
  if (!playlist) return [];
  const out: TimeWindow[] = [];
  let t = from;
  for (let guard = 0; guard < 200 && t < until; guard++) {
    const pos = playlistPosition(playlist, pb, t);
    if (!pos) break;
    for (const o of pos.item.overlays ?? []) {
      const start = pos.itemStart + o.atSec * 1000;
      const end = Math.min(start + o.sec * 1000, pos.itemEnd);
      if (end > from && start < until) out.push({ start, end });
    }
    if (!Number.isFinite(pos.itemEnd) || pos.itemEnd <= t) break;
    t = pos.itemEnd;
  }
  return out.sort((a, b) => a.start - b.start);
}
