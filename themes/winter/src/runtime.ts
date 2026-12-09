import type { SceneModule, ThemeRuntime } from '@spectrastage/engine';
import { baubles, bokehLights, goldenLandscape, snowfall } from './scenes/landscape.ts';
import { lightTree } from './scenes/tree.ts';
import { globalNetwork } from './scenes/network.ts';
import { harborNight } from './scenes/harbor.ts';
import { greeting } from './scenes/greeting.ts';
import { cometAcross, giftAcross, lightWave, logoReveal, snowballs } from './scenes/across.ts';
import { greetingPop, greetingWall } from './scenes/guests.ts';
import { discoBall } from './scenes/disco.ts';
import { actors, effects } from './effects.ts';

const scenes: SceneModule[] = [
  snowfall,
  goldenLandscape,
  bokehLights,
  baubles,
  lightTree,
  globalNetwork,
  harborNight,
  greeting,
  cometAcross,
  giftAcross,
  snowballs,
  lightWave,
  logoReveal,
  greetingWall,
  discoBall,
  // (played in by the server for new guest greetings – not listed in the manifest)
  greetingPop,
];

export const winterRuntime: ThemeRuntime = {
  id: 'winter',
  scenes: Object.fromEntries(scenes.map((s) => [s.id, s])),
  effects: Object.fromEntries(effects.map((e) => [e.id, e])),
  actors: Object.fromEntries(actors.map((a) => [a.id, a])),
};

export default winterRuntime;
