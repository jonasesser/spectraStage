/**
 * Playing a video or a scene "across the room" in right now, over the running show – the same
 * way the playlist does it at its times (videos on the main wall, keyed ones over the scene).
 */
import { catalog } from '@spectrastage/catalog/manifests';
import {
  sanitizeParams,
  surfacesForSides,
  worldLayout,
  type Command,
  type PlaylistItem,
  type SceneManifest,
  type SessionState,
  type Surface,
  type ThemeManifest,
} from '@spectrastage/shared';

export type ShowVideo = NonNullable<SessionState['videos']>[number];

/** The scene that plays uploaded videos (whichever theme brings it). */
export function videoPlayer(): { t: ThemeManifest; x: SceneManifest } | undefined {
  return catalog.themes
    .flatMap((t) => t.scenes.map((x) => ({ t, x })))
    .find(({ x }) => x.params.some((p) => p.type === 'video'));
}

/** Scenes made to fly over the running one ("across the room"), of these themes. */
export function acrossScenes(themes: readonly ThemeManifest[]): { t: ThemeManifest; x: SceneManifest }[] {
  return themes.flatMap((t) =>
    t.scenes.filter((x) => x.overlay === 'keep' && x.oneShotSec).map((x) => ({ t, x })),
  );
}

export function mainWall(state: SessionState): Surface | undefined {
  const main = worldLayout(state.surfaces).find((w) => w.role === 'main');
  return (
    state.surfaces.find((s) => s.id === main?.id) ??
    state.surfaces.find((s) => s.role === 'main') ??
    state.surfaces.find((s) => s.kind === 'wall')
  );
}

/** Where a scene played in shows: worlds everywhere, rehearsed shows on their sides, else the main wall. */
export function playInSurfaces(state: SessionState, x: SceneManifest | null): Surface[] {
  const main = mainWall(state);
  if (x?.world) return state.surfaces;
  const own = x?.sides ? surfacesForSides(state.surfaces, x.sides) : [];
  return own.length ? own : main ? [main] : [];
}

export function videoCommand(state: SessionState, v: ShowVideo): Command | null {
  const player = videoPlayer();
  const on = playInSurfaces(state, null);
  if (!player || !on.length) return null;
  return {
    t: 'surface.insert',
    surfaceIds: on.map((s) => s.id),
    themeId: player.t.id,
    sceneId: player.x.id,
    params: sanitizeParams(player.x.params, { video: v.id, key: v.key ?? 'none', sound: false }),
    sec: Math.min(600, Math.max(1, v.sec + 0.5)),
    // a keyed video (green screen / black) lies over the running scene
    keep: (v.key ?? 'none') !== 'none',
  };
}

export function acrossCommand(state: SessionState, t: ThemeManifest, x: SceneManifest): Command | null {
  const on = playInSurfaces(state, x);
  if (!on.length) return null;
  return {
    t: 'surface.insert',
    surfaceIds: on.map((s) => s.id),
    themeId: t.id,
    sceneId: x.id,
    params: sanitizeParams(x.params, {}),
    keep: true,
  };
}

/** What is played in by hand on the main wall right now (not the guest greetings). */
export function runningPlayIn(
  state: SessionState,
  now: number,
): { surfaceIds: string[]; key: string; endAt: number; startedAt: number } | null {
  for (const s of state.surfaces) {
    const i = s.insert;
    if (!i || now >= i.endAt || now < i.startedAt - 1000) continue;
    if (i.id.startsWith('dark-') || i.scene.sceneId === 'greetingPop') continue;
    const video = typeof i.scene.params.video === 'string' ? i.scene.params.video : '';
    const ids = state.surfaces
      .filter((x) => x.insert && x.insert.startedAt === i.startedAt && !x.insert.id.startsWith('dark-'))
      .map((x) => x.id);
    return {
      surfaceIds: ids,
      key: video ? `video:${video}` : `${i.scene.themeId}/${i.scene.sceneId}`,
      endAt: i.endAt,
      startedAt: i.startedAt,
    };
  }
  return null;
}

type Overlay = NonNullable<PlaylistItem['overlays']>[number];

/** A video / scene the playlist lays over an item at its time – played right now instead. */
export function overlayCommand(state: SessionState, o: Overlay): Command | null {
  const video = typeof o.scene.params.video === 'string' ? o.scene.params.video : '';
  if (video) {
    const v = (state.videos ?? []).find((x) => x.id === video);
    return v ? videoCommand(state, v) : null;
  }
  const t = catalog.get(o.scene.themeId);
  const x = t?.scenes.find((s) => s.id === o.scene.sceneId);
  if (!t || !x) return null;
  const on = playInSurfaces(state, x);
  if (!on.length) return null;
  return {
    t: 'surface.insert',
    surfaceIds: on.map((s) => s.id),
    themeId: t.id,
    sceneId: x.id,
    params: sanitizeParams(x.params, o.scene.params),
    sec: Math.min(600, Math.max(1, o.sec)),
    keep: true,
  };
}

/** Icon and name of an overlay for lists (a video that is gone says so). */
export function overlayInfo(
  state: SessionState,
  o: Overlay,
  text: (t: { en: string; de: string }) => string,
): { icon: string; name: string; video: boolean; missing: boolean } {
  const video = typeof o.scene.params.video === 'string' ? o.scene.params.video : '';
  if (video) {
    const v = (state.videos ?? []).find((x) => x.id === video);
    return { icon: '🎥', name: v?.name ?? '?', video: true, missing: !v };
  }
  const x = catalog.get(o.scene.themeId)?.scenes.find((s) => s.id === o.scene.sceneId);
  return { icon: x?.icon ?? '•', name: x ? text(x.name) : '?', video: false, missing: !x };
}
