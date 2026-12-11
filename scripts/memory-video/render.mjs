// Renders frames [from, to) of the memory video with the show's real renderer (headless, 4K).
// usage: node render.mjs <setup.json> <outdir> <from> <to> [width] [step]
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { build, chapterAt, FPS, A } from './timeline.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [setupPath, out, fromS, toS, wS, stepS] = process.argv.slice(2);
const W = +(wS || 3840), H = Math.round((W * 9) / 16), step = +(stepS || 1);
const setup = JSON.parse(readFileSync(setupPath, 'utf8'));
const tl = build(setup);
const from = +fromS, to = Math.min(+toS, tl.frames);
mkdirSync(out, { recursive: true });
const name = (f) => `${out}/${String(f).padStart(6, '0')}.jpg`;
let first = from;
while (first < to && existsSync(name(first))) first += step;
if (first >= to) process.exit(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 200)); });
p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
await p.goto('http://127.0.0.1:5173/render.html');
await p.waitForFunction(() => window.__render);
await p.evaluate(([t, w]) => window.__render.init(t, w), [setup.token, W]);
const vp = { x: 0, y: 0, w: 4, h: 2.25 };
let cur = -1;
const at = (f) => A + (f * 1000) / FPS;
const draw = async (t) => {
  const c = chapterAt(tl.chapters, t);
  if (c !== cur) {
    cur = c;
    await p.evaluate(([s, v]) => window.__render.setState(s, v), [tl.states[c], vp]);
  }
  await p.evaluate((x) => window.__render.frame(x), t);
};
// warm-up: every world, every photo greeting and the frame to start at (images load in the background)
const warm = [...tl.chapters.map((c) => (c.start + c.end) / 2), ...tl.states.at(-1).greetings.filter((g) => g.photo).map((g) => g.slot + 3000)];
for (let round = 0; round < 2; round++)
  for (const t of warm) { await draw(t); await draw(t + 40); await p.waitForTimeout(round ? 150 : 700); }
// a fresh renderer: nothing of the warm-up (scene instances, crossfades) carries over
await p.evaluate((w) => window.__render.reset(w), W);
cur = -1;
// pre-roll 10 s before the first frame (longer than any crossfade; scenes that carry state settle in)
for (let f = first - 10 * FPS; f < first; f++) await draw(at(f));
await p.waitForTimeout(500);
const t0 = Date.now();
let n = 0;
for (let f = first; f < to; f++) {
  await draw(at(f));
  if ((f - from) % step) continue;
  if (existsSync(name(f))) continue;
  writeFileSync(name(f), await p.screenshot({ type: 'jpeg', quality: 95 }));
  if (++n % 50 === 0) console.log(`frame ${f} (${((Date.now() - t0) / n / 1000).toFixed(2)} s/frame)`);
}
await b.close();
console.log('done', from, to);
