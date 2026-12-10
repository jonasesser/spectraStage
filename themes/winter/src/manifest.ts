import type { ParamDef, PlaylistTemplateItem, SceneManifest, ThemeManifest } from '@spectrastage/shared';

const L = (en: string, de: string) => ({ en, de });

const MOOD: ParamDef = {
  key: 'mood',
  label: L('Colours', 'Farben'),
  type: 'select',
  options: [
    { value: 'gold', label: L('Gold & night blue', 'Gold & Nachtblau') },
    { value: 'silver', label: L('Silver & ice', 'Silber & Eis') },
    { value: 'warm', label: L('Warm white & red', 'Warmweiß & Rot') },
    { value: 'blue', label: L('Royal blue & gold', 'Königsblau & Gold') },
  ],
  default: 'gold',
};
const SPEED: ParamDef = {
  key: 'speed',
  label: L('Tempo', 'Tempo'),
  type: 'number',
  min: 0.3,
  max: 2,
  step: 0.1,
  default: 1,
};
const SNOW: ParamDef = {
  key: 'snow',
  label: L('Snow', 'Schnee'),
  type: 'number',
  min: 0,
  max: 2,
  step: 0.1,
  default: 1,
};
const FLAKES: ParamDef = {
  key: 'flakes',
  label: L('Snow looks like', 'Schnee als'),
  type: 'select',
  options: [
    { value: 'crystal', label: L('Snowflakes', 'Schneeflocken') },
    { value: 'star', label: L('Little stars', 'Sternchen') },
    { value: 'soft', label: L('Soft dots', 'Weiche Punkte') },
  ],
  default: 'crystal',
};
const FLOW: ParamDef = {
  key: 'snowFlow',
  label: L('Snowfall', 'Schneefall'),
  type: 'select',
  options: [
    {
      value: 'calm',
      label: L('Calm: starts slowly, pauses now and then', 'Ruhig: beginnt langsam, pausiert ab und zu'),
    },
    { value: 'steady', label: L('Steady', 'Gleichmäßig') },
  ],
  default: 'calm',
};
const WIND: ParamDef = {
  key: 'wind',
  label: L('Wind', 'Wind'),
  type: 'number',
  min: -1,
  max: 1,
  step: 0.05,
  default: 0.15,
};
const GLOW: ParamDef = {
  key: 'glow',
  label: L('Background glow', 'Hintergrund-Schimmer'),
  type: 'number',
  min: 0,
  max: 1,
  step: 0.05,
  default: 0.5,
};
const TEXTS: ParamDef[] = [
  {
    key: 'texts',
    label: L('Texts', 'Texte'),
    type: 'select',
    options: [
      { value: 'brand', label: L('Own branding (Settings)', 'Eigenes Branding (Einstellungen)') },
      { value: 'neutral', label: L('Neutral greeting', 'Neutraler Gruß') },
    ],
    default: 'brand',
  },
  {
    key: 'lang',
    label: L('Neutral greeting in', 'Neutraler Gruß auf'),
    type: 'select',
    options: [
      { value: 'de', label: L('German', 'Deutsch') },
      { value: 'en', label: L('English', 'Englisch') },
    ],
    default: 'de',
  },
  {
    key: 'logo',
    label: L('Logo', 'Logo'),
    type: 'select',
    options: [
      { value: 'show', label: L('Show', 'Zeigen') },
      { value: 'hide', label: L('Hide', 'Ausblenden') },
    ],
    default: 'show',
  },
];
/** Photo-real image layers or the drawn version of a scene (images missing: drawn). */
const LOOK: ParamDef = {
  key: 'look',
  label: L('Look', 'Look'),
  type: 'select',
  options: [
    { value: 'images', label: L('Images', 'Bilder') },
    { value: 'drawn', label: L('Drawn', 'Gezeichnet') },
  ],
  default: 'images',
};

const base = [MOOD, SPEED, SNOW, FLOW, FLAKES, WIND, GLOW, LOOK];

function world(
  id: string,
  name: [string, string],
  description: [string, string],
  icon: string,
  colors: [string, string],
  extra: ParamDef[] = [],
): SceneManifest {
  return {
    id,
    name: L(...name),
    description: L(...description),
    kinds: ['wall', 'floor', 'other'],
    icon,
    colors,
    params: [...base, ...extra],
    world: true,
  };
}

/** Played in once over the running scene, on every side of the room. */
function across(
  id: string,
  name: [string, string],
  description: [string, string],
  icon: string,
  sec: number,
  extra: ParamDef[] = [],
): SceneManifest {
  return {
    id,
    name: L(...name),
    description: L(...description),
    kinds: ['wall', 'floor', 'other'],
    icon,
    colors: ['#05070f', '#c9a25a'],
    params: [MOOD, SPEED, LOOK, ...extra],
    world: true,
    oneShotSec: sec,
    overlay: 'keep',
  };
}

const item = (
  sceneId: string,
  durationSec: number,
  effects: string[] = ['shootingStar'],
): PlaylistTemplateItem => ({
  sceneId,
  durationSec,
  transition: { type: 'crossfade', durationMs: 5000 },
  ambient: effects.length ? { effectIds: effects, minGapSec: 40, maxGapSec: 90 } : undefined,
});

/**
 * Winter lights: an elegant, calm Christmas theme for business events – gold, silver and night
 * blue, fine lines and soft lights, no figures. Names and logos only ever come from the show's own
 * branding (or a show package the owner imports).
 */
export const winterManifest: ThemeManifest = {
  id: 'winter',
  version: '1.0.0',
  name: L('Christmas Lights', 'Weihnachtslicht'),
  description: L(
    'Elegant Christmas worlds in gold and night blue for every side of the room.',
    'Elegante Weihnachtswelten in Gold und Nachtblau für alle Seiten des Raums.',
  ),
  icon: '❄️',
  rating: 'family',
  scenes: [
    world(
      'snowfall',
      ['Snowfall', 'Schneefall'],
      [
        'Just snow: calm flakes in three depths, soft drifts.',
        'Nur Schnee: ruhige Flocken in drei Tiefen, sanfte Schneewehen.',
      ],
      '❄️',
      ['#02040b', '#cfd9ff'],
      [
        { key: 'stars', label: L('Stars', 'Sterne'), type: 'boolean', default: true },
        { key: 'drifts', label: L('Snow drifts', 'Schneewehen'), type: 'boolean', default: true },
        {
          key: 'build',
          label: L('Snowman', 'Schneemann'),
          type: 'select',
          options: [
            { value: 'snowman', label: L('Gets built at the main wall', 'Wird an der Hauptwand gebaut') },
            { value: 'none', label: L('None', 'Keiner') },
          ],
          default: 'none',
        },
      ],
    ),
    world(
      'goldenLandscape',
      ['Golden landscape', 'Goldene Winterlandschaft'],
      [
        'Snowy hills, fir trees with golden lights and the moon all round the room – as photo-real layers or drawn as golden lines.',
        'Verschneite Hügel, Tannen mit goldenen Lichtern und der Mond rundum – als fotorealistische Ebenen oder als Goldlinien gezeichnet.',
      ],
      '🌲',
      ['#03060f', '#e9c37a'],
    ),
    world(
      'lightTree',
      ['Tree of lights', 'Lichterbaum'],
      [
        'Lights fly in from every wall and form a big turning tree with a star.',
        'Lichter fliegen von allen Wänden heran und formen einen großen, drehenden Baum mit Stern.',
      ],
      '🎄',
      ['#03060f', '#ffd78a'],
      [
        {
          key: 'density',
          label: L('Lights', 'Lichter'),
          type: 'number',
          min: 0.4,
          max: 1.6,
          step: 0.1,
          default: 1,
        },
      ],
    ),
    world(
      'baubles',
      ['Baubles', 'Christbaumkugeln'],
      [
        'Gold and silver baubles swing gently under a garland of lights.',
        'Gold- und Silberkugeln schwingen sanft unter einer Lichtergirlande.',
      ],
      '🔮',
      ['#03060f', '#cfe0ff'],
    ),
    world(
      'bokehLights',
      ['Soft lights', 'Lichterglanz'],
      [
        'Out-of-focus lights drifting up – calm in-between loop.',
        'Unscharfe Lichter steigen langsam auf – ruhige Schleife für zwischendurch.',
      ],
      '✨',
      ['#05040a', '#ffcf8f'],
      [
        {
          key: 'density',
          label: L('Lights', 'Lichter'),
          type: 'number',
          min: 0.3,
          max: 2,
          step: 0.1,
          default: 1,
        },
        { key: 'size', label: L('Size', 'Größe'), type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 },
      ],
    ),
    world(
      'globalNetwork',
      ['Global network', 'Globales Netz'],
      [
        'A globe of lights; arcs connect places, streams run round the room.',
        'Ein Globus aus Lichtpunkten; Bögen verbinden Orte, Lichtströme laufen rundum.',
      ],
      '🌐',
      ['#02050d', '#9fc4ff'],
    ),
    world(
      'harborNight',
      ['Harbour at night', 'Hafen-Winternacht'],
      [
        'Cranes with strings of lights, snowy containers; a ship with a Christmas tree sails past.',
        'Kräne mit Lichterketten, verschneite Container; ein Schiff mit Weihnachtsbaum zieht vorbei.',
      ],
      '🚢',
      ['#02040b', '#e9c37a'],
    ),
    world(
      'greeting',
      ['Greeting', 'Grußbotschaft'],
      [
        'A golden ribbon frames your texts and logo (Settings → Own branding).',
        'Ein goldenes Band rahmt eure Texte und das Logo (Einstellungen → Eigenes Branding).',
      ],
      '💌',
      ['#05040a', '#f6dca0'],
      TEXTS,
    ),
    world(
      'greetingWall',
      ['Guest greetings', 'Gäste-Grüße'],
      [
        'The greetings of your guests in turn, new ones first (link in Settings).',
        'Die Grüße eurer Gäste im Wechsel, neue zuerst (Link in den Einstellungen).',
      ],
      '💬',
      ['#05040a', '#ffe9be'],
      [],
    ),
    {
      id: 'discoBall',
      name: L('Mirror ball', 'Diskokugel'),
      description: L(
        'For later in the evening: a turning mirror ball on the main wall throws its light spots over every wall, the floor and the ceiling. Pick the colour.',
        'Für später am Abend: Eine Diskokugel an der Hauptwand dreht sich und wirft ihre Lichtpunkte über alle Wände, Boden und Decke. Farbe frei wählbar.',
      ),
      kinds: ['wall', 'floor', 'other'],
      icon: '🪩',
      colors: ['#030308', '#c7a3ff'],
      params: [
        {
          key: 'color',
          label: L('Colour', 'Farbe'),
          type: 'select',
          options: [
            { value: 'rainbow', label: L('All colours', 'Bunt') },
            { value: 'white', label: L('White', 'Weiß') },
            { value: 'gold', label: L('Gold', 'Gold') },
            { value: 'red', label: L('Red', 'Rot') },
            { value: 'blue', label: L('Blue', 'Blau') },
            { value: 'green', label: L('Green', 'Grün') },
            { value: 'pink', label: L('Pink', 'Pink') },
            { value: 'purple', label: L('Purple', 'Lila') },
          ],
          default: 'rainbow',
        },
        SPEED,
      ],
      world: true,
    },
    across(
      'cometAcross',
      ['Comet across the room', 'Goldkomet quer durch den Raum'],
      [
        'Charges on the front wall, flies over everyone and bursts into a star on the back wall.',
        'Lädt sich an der Frontwand auf, fliegt über alle hinweg und zerspringt an der Rückwand zum Stern.',
      ],
      '☄️',
      10,
    ),
    across(
      'giftAcross',
      ['Present across the room', 'Geschenk-Wurf'],
      [
        'A present flies from the front to the back wall and opens with the greeting.',
        'Ein Geschenk fliegt von vorn an die Rückwand und öffnet sich mit dem Gruß.',
      ],
      '🎁',
      12,
      TEXTS,
    ),
    across(
      'snowballs',
      ['Snowballs', 'Schneeball-Schlacht'],
      [
        'Snowballs fly to and fro between the walls and burst.',
        'Schneebälle fliegen zwischen den Wänden hin und her und zerplatzen.',
      ],
      '⚪',
      12,
    ),
    across(
      'lightWave',
      ['Wave of light', 'Lichterwelle rundherum'],
      [
        'A golden wave runs round all walls, over floor and ceiling.',
        'Eine goldene Welle läuft um alle Wände, über Boden und Decke.',
      ],
      '🌊',
      8,
    ),
    across(
      'logoReveal',
      ['Logo reveal', 'Logo-Auftritt'],
      [
        'Lights from every wall gather into your logo (or a star) with the headline.',
        'Lichter von allen Wänden formen euer Logo (oder einen Stern) mit Überschrift.',
      ],
      '🌟',
      14,
      TEXTS,
    ),
  ],
  effects: [
    {
      id: 'glitter',
      name: L('Glitter rain', 'Glitzerregen'),
      icon: '✨',
      durationMs: 5500,
      cooldownMs: 1500,
      childSafe: true,
      kinds: ['wall', 'floor', 'other'],
    },
    {
      id: 'shootingStar',
      name: L('Shooting stars', 'Sternschnuppen'),
      icon: '🌠',
      durationMs: 4000,
      cooldownMs: 1500,
      childSafe: true,
      kinds: ['wall', 'floor', 'other'],
    },
    {
      id: 'snowGust',
      name: L('Snow gust', 'Schneegestöber'),
      icon: '🌨️',
      durationMs: 6000,
      cooldownMs: 2000,
      childSafe: true,
      kinds: ['wall', 'floor', 'other'],
    },
    {
      id: 'goldFirework',
      name: L('Gold firework (soft)', 'Gold-Feuerwerk (sanft)'),
      icon: '🎆',
      durationMs: 6500,
      cooldownMs: 2500,
      childSafe: true,
      kinds: ['wall', 'other'],
    },
    {
      id: 'ringOfLight',
      name: L('Ring of light', 'Lichtring'),
      icon: '⭕',
      durationMs: 2500,
      cooldownMs: 800,
      childSafe: true,
      kinds: ['wall', 'floor', 'other'],
    },
  ],
  actors: [
    {
      id: 'goldStar',
      name: L('Wandering star', 'Wandernder Stern'),
      icon: '⭐',
      kinds: ['wall', 'other'],
      sizeM: 0.18,
      speedMps: 0.5,
      pauseSec: [0, 1],
      waypoints: [4, 7],
      childSafe: true,
    },
    {
      id: 'sleigh',
      name: L('Reindeer sleigh', 'Rentierschlitten'),
      icon: '🦌',
      kinds: ['wall', 'other'],
      sizeM: 0.4,
      speedMps: 1.1,
      pauseSec: [0, 0],
      waypoints: [3, 5],
      childSafe: true,
    },
    {
      id: 'lantern',
      name: L('Sky lantern', 'Himmelslaterne'),
      icon: '🏮',
      kinds: ['wall', 'other'],
      sizeM: 0.2,
      speedMps: 0.25,
      pauseSec: [0.5, 2],
      waypoints: [3, 6],
      childSafe: true,
    },
    {
      id: 'crystal',
      name: L('Ice crystal', 'Eiskristall'),
      icon: '❄️',
      kinds: ['wall', 'floor', 'other'],
      sizeM: 0.22,
      speedMps: 0.35,
      pauseSec: [0, 1.5],
      waypoints: [4, 7],
      childSafe: true,
    },
  ],
  presets: [
    {
      id: 'evening',
      name: L('Christmas evening', 'Weihnachtsabend'),
      description: L(
        'All worlds in turn, with the greeting now and then.',
        'Alle Welten im Wechsel, zwischendurch der Gruß.',
      ),
      icon: '🎄',
      assignments: {
        wall: { playlistTemplateId: 'evening' },
        floor: { playlistTemplateId: 'evening' },
        other: { playlistTemplateId: 'evening' },
      },
    },
    {
      id: 'neutral',
      name: L('Neutral winter', 'Neutraler Winter'),
      description: L(
        'Only snow, lights and landscape – no texts, no logo.',
        'Nur Schnee, Lichter und Landschaft – keine Texte, kein Logo.',
      ),
      icon: '❄️',
      assignments: {
        wall: { playlistTemplateId: 'neutral' },
        floor: { playlistTemplateId: 'neutral' },
        other: { playlistTemplateId: 'neutral' },
      },
    },
    {
      id: 'justSnow',
      name: L('Just snow', 'Nur Schnee'),
      description: L('Calm snowfall everywhere.', 'Ruhiger Schneefall überall.'),
      icon: '🌨️',
      assignments: {
        wall: { sceneId: 'snowfall' },
        floor: { sceneId: 'snowfall' },
        other: { sceneId: 'snowfall' },
      },
    },
  ],
  playlistTemplates: [
    {
      id: 'evening',
      name: L('Christmas evening', 'Weihnachtsabend'),
      kind: 'wall',
      loop: true,
      items: [
        item('snowfall', 120),
        item('goldenLandscape', 180),
        item('lightTree', 144, ['glitter']),
        item('greeting', 68, []),
        item('baubles', 150),
        item('harborNight', 160),
        item('bokehLights', 120, ['shootingStar', 'glitter']),
        item('globalNetwork', 150),
        item('greetingWall', 96, []),
        item('greeting', 68, []),
      ],
    },
    {
      id: 'neutral',
      name: L('Neutral winter', 'Neutraler Winter'),
      kind: 'wall',
      loop: true,
      items: [
        item('snowfall', 150),
        item('goldenLandscape', 180),
        item('bokehLights', 120),
        item('baubles', 150),
        item('lightTree', 144, ['glitter']),
      ],
    },
  ],
  starterStage: [{ name: L('Wall', 'Wand'), kind: 'wall' }],
  defaults: { wall: 'snowfall', floor: 'snowfall', other: 'snowfall' },
};
