// The memory video's running order: the evening's worlds (same scenes and moods as the DP World
// running order), the guests' greetings in the order they arrived, an across-the-room scene
// between the worlds. Returns per-chapter session states on one show clock.
export const FPS = 25;
export const A = Date.UTC(2026, 11, 10, 17, 0, 0); // show clock origin (the evening)
const FX_MS = 8000, TXT_MS = 12000;

export function build(setup) {
  const base = setup.state;
  const src = base.playlists[0].items;
  const item = (sceneId, nth = 0) => src.filter((i) => i.scene.sceneId === sceneId)[nth];
  const across = (sceneId) => {
    for (const it of src) for (const o of it.overlays ?? []) if (o.scene.sceneId === sceneId) return o;
    throw new Error(sceneId);
  };
  const byNr = Object.fromEntries(base.greetings.map((g) => [setup.map[g.id], g]));
  // [scene, nth, greetings (nr from..to), across scene after them, lead-in s, tail s]
  const plan = [
    { scene: 'goldenLandscape', lead: 15, from: 1, to: 5, across: 'lightWave' },
    { scene: 'lightTree', lead: 8, from: 6, to: 9, across: 'giftAcross' },
    { scene: 'bokehLights', lead: 8, from: 10, to: 14, across: 'cometAcross' },
    { scene: 'greeting', nth: 1, lead: 22, from: 0, to: -1 },
    { scene: 'harborNight', lead: 8, from: 15, to: 20, across: 'logoReveal' },
    { scene: 'snowfall', lead: 8, from: 21, to: 24, across: 'snowballs' },
    { scene: 'baubles', lead: 8, from: 25, to: 28, across: 'lightWave' },
    { scene: 'globalNetwork', lead: 8, from: 29, to: 31, across: 'logoReveal' },
    { scene: 'greeting', nth: 0, lead: 26, from: 0, to: -1, warm: true },
  ];
  const items = [];
  const chapters = [];
  const greetings = [];
  let t = A;
  for (const p of plan) {
    const it = structuredClone(item(p.scene, p.nth ?? 0));
    if (p.warm) it.scene.params.mood = 'warm';
    const start = t;
    let at = start + p.lead * 1000;
    const gs = [];
    for (let n = p.from; n <= p.to; n++) {
      const g = structuredClone(byNr[n]);
      g.slot = at;
      g.dur = g.fx ? FX_MS : TXT_MS;
      at += g.dur;
      gs.push(g);
    }
    let end = gs.length ? at + 1500 : at;
    it.overlays = [];
    if (p.across) {
      const o = structuredClone(across(p.across));
      o.atSec = (end - start) / 1000;
      it.overlays.push(o);
      end += o.sec * 1000 + 2500;
    } else delete it.overlays;
    it.durationSec = (end - start) / 1000;
    delete it.ambient?.dummy;
    items.push(it);
    greetings.push(...gs);
    chapters.push({ scene: p.scene, start, end, gs: gs.map((g) => g.id), first: gs[0]?.slot, last: at });
    t = end;
  }
  const total = (t - A) / 1000;
  const states = chapters.map((c, i) => {
    const st = structuredClone(base);
    st.playlists = [{ ...base.playlists[0], id: 'memory', loop: false, items }];
    st.greetings = greetings.map((g) => ({ ...g })).filter((g) => g.slot <= c.last + 1);
    const s = st.surfaces[0];
    s.playback = { mode: 'playlist', playlistId: 'memory', anchorIndex: 0, anchorTime: A, pausedAt: null, seed: 1957591573 };
    if (c.gs.length)
      s.insert = {
        id: `gw${i}`,
        scene: { themeId: 'winter', sceneId: 'greetingPop', params: {} },
        seed: 1154975679 + i,
        startedAt: c.first,
        endAt: c.last,
        keep: true,
      };
    else delete s.insert;
    return st;
  });
  return { chapters, states, total, frames: Math.round(total * FPS) };
}

export function chapterAt(chapters, t) {
  for (let i = 0; i < chapters.length; i++) if (t < chapters[i].end) return i;
  return chapters.length - 1;
}
