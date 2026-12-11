# Memory video (Erinnerungsvideo) from a show's guest greetings

Renders the greetings of a show the way they appeared on the wall, with the real
StageRenderer, offline and frame by frame (any speed, 4K), in headless Chromium.

1. Build and start the server on :3000 (fresh `DATABASE_PATH`), start the web dev server
   (`cd apps/web && npx vite --port 5173`): it serves `render.html` (src/render/main.ts),
   which drives the renderer on a virtual clock (`window.__render`).
   Do not edit web sources while rendering: Vite reloads the page and the workers stop.
2. `node setup.mjs <greetings export dir> <show package zip> setup.json` – a show like the
   evening: package imported, look/cards set, every greeting posted again through the guest API.
3. `timeline.mjs` – the running order of the video (worlds, greetings per world, across scenes).
4. `run.sh <from> <to> <log>` (wraps `render.mjs`) – frames as JPEG, resumable; run several in
   parallel on frame ranges (each warms up, starts a fresh renderer and pre-rolls 10 s).
5. Package videos (1080p, HTMLVideoElement) are composited with ffmpeg (screen blend), then
   the JPEG sequence is encoded. `stills.mjs` + `booklet.mjs` make stills and the PDF booklet.

The scripts use absolute paths of the session they were written in (/home/claude/memvid,
/tmp/...); adjust them before reuse.
