import { catalog } from '@spectrastage/catalog/manifests';
import { themeUsable, type ThemeManifest } from '@spectrastage/shared';

/**
 * Private themes are hidden until the show was unlocked with the server's fixed code. The
 * controller keeps the show's unlocked list here (updated with every snapshot) so every theme
 * picker shows only what this show may use.
 */
let unlocked: readonly string[] = [];

export function setUnlockedThemes(ids: readonly string[] | undefined): void {
  unlocked = ids ?? [];
}

/** Themes this show may use (locked private themes only once unlocked). */
export function shownThemes(): ThemeManifest[] {
  return catalog.themes.filter((t) => themeUsable(t, unlocked));
}

/** Themes anyone may pick when creating a new show (never the private ones). */
export function publicThemes(): ThemeManifest[] {
  return catalog.themes.filter((t) => !t.locked);
}

/** Whether the installed build has private themes at all (to show the unlock field). */
export const hasPrivateThemes = catalog.themes.some((t) => t.locked);
