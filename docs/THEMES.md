# Writing a theme

A theme is a workspace package under `themes/<id>` with two entry points:

- `src/manifest.ts` – **data only** (no rendering imports). Used by the server for validation and
  by the controller UI: scenes (with parameter definitions), effects, actors, presets, playlist
  templates, defaults per surface kind, optional auto-playing playlists.
- `src/runtime.ts` – default export `ThemeRuntime` with scene/effect/actor modules. Loaded lazily in
  the browser.

Register it in `packages/catalog/src/manifests.ts` and `packages/catalog/src/runtime.ts`.

## Rules

1. **Deterministic**: draw as a pure function of `(time, seed, params, size)`. No `Math.random()`
   in draw code, no state accumulated frame by frame. Use `createRng(seed)`, `hash01`, `noise1`
   and `memo()` for seeded precomputation. Several projectors may show the same surface and must
   look identical; reconnecting clients must not jump.
2. **Any aspect ratio**: surfaces can be 4:1 or 1:2. Use `s.w`, `s.h` and `s.ppm` (pixels per
   meter) to size things physically.
3. **Projection-friendly**: black = no light. Keep backgrounds dark, content bright.
4. **Child-safe**: no strobe, no hard full-frame flashes. The engine's limiter caps brightness rises
   anyway, but design for it. Mark adult content `childSafe: false` / `rating: 'mature'`.
5. **Clean up**: free GPU resources in `dispose()`. Respect `quality` (0.35–1) to scale particle counts.

## Building blocks (`@spectrastage/engine`)

- `canvasScene(id, draw)` – Canvas2D scene.
- `shaderScene(id, glsl, uniforms?)` – full-screen fragment shader (`uTime`, `uRes`, `uSeed` provided).
- `hybridScene(id, glsl, uniforms, draw)` – shader background + Canvas2D foreground.
- Effects: `{ id, draw(g, info), sound?(sound, seed) }` drawn on a transparent overlay of the surface.
- Actors: `{ id, draw(g, pose, info), upright?, sound? }` – drawn at the origin facing +x; the engine
  computes the route across the stage and the pose.
- `SoundApi`: procedural `whoosh`, `ooh`, `chime`, `knock`, `rumble`, `pop`, `flutter`, `scuttle`,
  `arpeggio`, `ambience`.

## Private themes and branding

- `locked: true` in a manifest makes a theme **private**: it is hidden in every picker and refused
  by the server until the show was unlocked with the server's fixed code (`THEME_UNLOCK_CODE`,
  Settings → Private theme). Unlocking applies to that one show only.
- A private theme stays **neutral** in the repository. Names, slogans and logos never go into theme
  code: they live in the show's own branding (`state.brand`: title, second line, small line, logo),
  entered in Settings → Own branding and **deleted automatically** on the chosen day (default: three
  days). Scenes read it through `s.brand` (`title()`, `subtitle()`, `footer()`, `logo()`).
- Text parameters (`type: 'text'`, ≤ 64 characters) are available for short inputs such as links.

## Played in across the room

One-shot scenes with `world: true` play on **every** side. With `overlay: 'keep'` they lie over the
running scene (canvas scenes get a transparent canvas then). The winter theme's comet, present and
snowballs use the folded room (`s.world.room`) to paint things in the air where the audience sees
them – on the front wall at take-off, over the ceiling, on the back wall when they land – and every
side catches their light as they pass.

## Embedded YouTube videos

`basic/youtube` lays a YouTube player over the projector picture (an iframe bent onto the four
corners of its place on the surface, through the projector pose or corner calibration) and keeps it
in step with the show clock. It cannot go through WebGL: masks, soft edges and mesh fine-tuning do
not apply to it. For exact projection, upload the video file instead (play-in videos).

## Greeting wall (guest greetings)

Settings → Guest greetings creates a secret guest link (`/g/<code>`; put it into your own short
link / QR code). Guests send name, greeting and a photo without an account; on the phone the people
are cut out (MediaPipe), the guest sees a preview exactly as on the wall and sends only after
agreeing for everybody on the photo. New greetings get fixed time slots and are played in over the
running scene (`winter/greetingPop`) on the main wall or all walls; the world scene
`winter/greetingWall` shows them all in turn with the QR code. Greetings are kept until deleted;
"Download all" gives a ZIP (texts as JSON/CSV, photos, cut-outs) for a video after the party.
