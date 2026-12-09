import { catalog } from '@spectrastage/catalog/manifests';
import type { SessionState, ThemeManifest } from '@spectrastage/shared';

/** The themes a show can use (every installed theme). */
export function shownThemes(): ThemeManifest[] {
  return catalog.themes;
}

/**
 * The themes this show actually plays: its theme, the neutral basic one and every theme on a side
 * or in a playlist right now – so a Christmas show does not offer Halloween creatures.
 */
export function themesInUse(state: SessionState): ThemeManifest[] {
  const ids = new Set<string>([state.defaultThemeId, 'basic']);
  for (const s of state.surfaces) {
    if (s.playback.mode === 'scene') ids.add(s.playback.scene.themeId);
    else {
      const id = s.playback.playlistId;
      for (const it of state.playlists.find((p) => p.id === id)?.items ?? []) ids.add(it.scene.themeId);
    }
  }
  return catalog.themes.filter((t) => ids.has(t.id));
}
