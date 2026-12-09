import { catalog } from '@spectrastage/catalog/manifests';
import type { ThemeManifest } from '@spectrastage/shared';

/** The themes a show can use (every installed theme). */
export function shownThemes(): ThemeManifest[] {
  return catalog.themes;
}
