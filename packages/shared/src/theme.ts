/** Theme manifest types: pure data, safe to import on the server (no rendering code). */

export type Locale = 'en' | 'de';
export type LocalizedText = { en: string; de: string };

export const SURFACE_KINDS = ['wall', 'floor', 'other'] as const;
export type SurfaceKind = (typeof SURFACE_KINDS)[number];

export type ParamDef =
  | {
      key: string;
      label: LocalizedText;
      type: 'number';
      min: number;
      max: number;
      step: number;
      default: number;
    }
  | { key: string; label: LocalizedText; type: 'boolean'; default: boolean }
  | { key: string; label: LocalizedText; type: 'color'; default: string }
  /** One of the show's guest photos (ghost photo id, '' = none / automatic). */
  | { key: string; label: LocalizedText; type: 'photo'; default: string }
  /** One of the show's uploaded videos (video id). */
  | { key: string; label: LocalizedText; type: 'video'; default: string }
  /** Short free text (≤ 64 characters), e.g. a YouTube link or video id. */
  | { key: string; label: LocalizedText; type: 'text'; default: string; placeholder?: string }
  | {
      key: string;
      label: LocalizedText;
      type: 'select';
      options: { value: string; label: LocalizedText }[];
      default: string;
    };

export type ParamValues = Record<string, number | boolean | string>;

export interface SceneManifest {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  /** Surface kinds this scene is designed for (others still allowed). */
  kinds: SurfaceKind[];
  icon: string;
  /** Two CSS colors used for the controller card gradient. */
  colors: [string, string];
  params: ParamDef[];
  /**
   * World scene: spread over the whole stage – every surface shows its own part (main wall,
   * side walls, ground, ceiling). Shown first in the controller.
   */
  world?: boolean;
  /**
   * Played in between by hand, once (not looped, not for playlists): how long one run lasts
   * at speed 1 (s).
   */
  oneShotSec?: number;
  /**
   * Played in once, it can lie over the running scene (only its figures and effects cover it):
   * 'keep' = it does so by default, 'hide' = by default the running scene fades away. Without
   * it, a scene always replaces what runs (e.g. a full-frame video).
   */
  overlay?: 'keep' | 'hide';
  /**
   * The sides a rehearsed show belongs to (e.g. only the main wall; the witch also the right wall
   * and the floor in front). It is played only there – whatever sides are selected – and the
   * other sides keep running their programme.
   */
  sides?: SceneSide[];
}

/** Sides of the house, found from the stage layout. */
export type SceneSide = 'main' | 'right' | 'left' | 'floorFront';

export interface EffectManifest {
  id: string;
  name: LocalizedText;
  icon: string;
  durationMs: number;
  cooldownMs: number;
  /** false = hidden/blocked while child-safe mode is on. */
  childSafe: boolean;
  kinds: SurfaceKind[];
}

export interface ActorManifest {
  id: string;
  name: LocalizedText;
  icon: string;
  /** Surface kinds the actor prefers to travel on (others used if none exist). */
  kinds: SurfaceKind[];
  /** Body size in meters. */
  sizeM: number;
  /** Base speed in meters per second. */
  speedMps: number;
  /** Stop-and-go: pause range at waypoints in seconds ([0,0] = continuous). */
  pauseSec: [number, number];
  /** Waypoints for random roaming (min, max). */
  waypoints: [number, number];
  childSafe: boolean;
}

export type TransitionType = 'cut' | 'crossfade' | 'fadeBlack';

export interface PlaylistTemplateItem {
  sceneId: string;
  durationSec: number;
  transition: { type: TransitionType; durationMs: number };
  params?: ParamValues;
  ambient?: { effectIds: string[]; minGapSec: number; maxGapSec: number };
}

export interface PlaylistTemplate {
  id: string;
  name: LocalizedText;
  kind: SurfaceKind;
  loop: boolean;
  items: PlaylistTemplateItem[];
}

export interface PresetAssignment {
  sceneId?: string;
  playlistTemplateId?: string;
  params?: ParamValues;
}

export interface PresetManifest {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  icon: string;
  assignments: Partial<Record<SurfaceKind, PresetAssignment>>;
  /** Stage ambient actors enabled by this preset (empty = ambient off). */
  ambientActors?: string[];
}

export interface ThemeManifest {
  id: string;
  version: string;
  name: LocalizedText;
  description: LocalizedText;
  icon: string;
  rating: 'family' | 'mature';
  scenes: SceneManifest[];
  effects: EffectManifest[];
  actors: ActorManifest[];
  presets: PresetManifest[];
  playlistTemplates: PlaylistTemplate[];
  /** Default scene per surface kind when a surface switches to this theme. */
  defaults: Record<SurfaceKind, string>;
  /** Playlist templates that auto-start for newly created surfaces of a kind (template behaviour). */
  autoPlaylists?: Partial<Record<SurfaceKind, string>>;
  /** Surfaces created for a new show so the preview works before any projector is connected. */
  starterStage?: { name: LocalizedText; kind: SurfaceKind }[];
  /**
   * Private theme: hidden and refused until the show was unlocked with the server's fixed code
   * (THEME_UNLOCK_CODE). The theme itself stays neutral – private content (names, logos) only
   * ever lives in the show's own branding on the server.
   */
  locked?: boolean;
}

export interface ThemeCatalog {
  themes: ThemeManifest[];
  get(id: string): ThemeManifest | undefined;
}

export function createCatalog(themes: ThemeManifest[]): ThemeCatalog {
  const map = new Map(themes.map((t) => [t.id, t]));
  return { themes, get: (id) => map.get(id) };
}

/** The themes a show may use: locked themes only once unlocked for that show. */
export function themeUsable(theme: ThemeManifest, unlocked: readonly string[] | undefined): boolean {
  return !theme.locked || !!unlocked?.includes(theme.id);
}

/** The catalog as one show sees it (locked themes left out until unlocked). */
export function showCatalog(catalog: ThemeCatalog, unlocked: readonly string[] | undefined): ThemeCatalog {
  if (!catalog.themes.some((t) => t.locked)) return catalog;
  const themes = catalog.themes.filter((t) => themeUsable(t, unlocked));
  const map = new Map(themes.map((t) => [t.id, t]));
  return { themes, get: (id) => map.get(id) };
}

export function defaultParams(defs: readonly ParamDef[]): ParamValues {
  const out: ParamValues = {};
  for (const d of defs) out[d.key] = d.default;
  return out;
}

/** Validate and clamp user supplied params against definitions; unknown keys are dropped. */
export function sanitizeParams(defs: readonly ParamDef[], input: ParamValues | undefined): ParamValues {
  const out = defaultParams(defs);
  if (!input) return out;
  for (const d of defs) {
    const v = input[d.key];
    if (v === undefined) continue;
    switch (d.type) {
      case 'number':
        if (typeof v === 'number' && Number.isFinite(v)) out[d.key] = Math.min(d.max, Math.max(d.min, v));
        break;
      case 'boolean':
        if (typeof v === 'boolean') out[d.key] = v;
        break;
      case 'color':
        if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) out[d.key] = v.toLowerCase();
        break;
      case 'select':
        if (typeof v === 'string' && d.options.some((o) => o.value === v)) out[d.key] = v;
        break;
      case 'text':
        if (typeof v === 'string')
          out[d.key] = [...v]
            .filter((ch) => ch.charCodeAt(0) >= 32)
            .join('')
            .slice(0, 64);
        break;
      case 'photo':
      case 'video':
        if (typeof v === 'string' && /^[A-Za-z0-9_-]{0,40}$/.test(v)) out[d.key] = v;
        break;
    }
  }
  return out;
}

export function localize(text: LocalizedText, locale: Locale): string {
  return text[locale] || text.en;
}
