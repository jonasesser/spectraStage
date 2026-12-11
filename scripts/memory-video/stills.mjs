// greeting nr -> frame of the video where it is shown fully (for stills and the booklet)
import { readFileSync, writeFileSync } from 'node:fs';
import { build, FPS, A } from './timeline.mjs';
const setup = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const tl = build(setup);
const out = [];
for (const g of tl.states.at(-1).greetings) {
  const nr = setup.map[g.id];
  const t = (g.slot - A) / 1000 + (g.fx ? 3.5 : 6);
  out.push({ nr, frame: Math.round(t * FPS), videoSec: (g.slot - A) / 1000 });
}
out.sort((a, b) => a.nr - b.nr);
writeFileSync(process.argv[3], JSON.stringify({ greetings: out, chapters: tl.chapters.map((c) => ({ scene: c.scene, start: (c.start - A) / 1000, end: (c.end - A) / 1000 })), total: tl.total }, null, 1));
