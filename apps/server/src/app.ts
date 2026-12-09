import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  ClientMessageSchema,
  OutputSchema,
  PlaylistSchema,
  GUEST_FX_IDS,
  PROTOCOL_VERSION,
  StageAmbientSchema,
  SurfaceSchema,
  type ServerMessage,
  type ThemeCatalog,
} from '@spectrastage/shared';
import type { Config } from './config.ts';
import { Store, type TokenRow } from './db.ts';
import { Hub, HubError, type Client } from './hub.ts';
import { clientIp, createLimiter } from './security.ts';
import { zipStream } from './zip.ts';
import {
  copyEntry,
  PACKAGE_FILE,
  PackageSchema,
  packagePlaylists,
  pngAspect,
  readEntry,
  zipEntries,
} from './package.ts';

export interface AppContext {
  app: FastifyInstance;
  hub: Hub;
  store: Store;
  close: () => Promise<void>;
}

const VERSION = '1.0.0';
const nameSchema = z.string().trim().min(1).max(60);
/** Guest text without control characters (line breaks stay). */
const cleanText = (v: string) => [...v].filter((ch) => ch.charCodeAt(0) >= 32 || ch === '\n').join('');

export async function buildApp(config: Config, catalog: ThemeCatalog): Promise<AppContext> {
  const app = Fastify({
    logger: config.testMode
      ? false
      : {
          level: config.logLevel,
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        },
    trustProxy: config.trustProxy,
    bodyLimit: 256 * 1024,
  });
  const store = new Store(config.databasePath);
  const hub = new Hub(store, config, catalog, app.log);
  const limiter = createLimiter(config.testMode);
  // uploaded videos live next to the database, one folder per show
  const videoRoot = resolve(dirname(config.databasePath), 'videos');
  const videoDir = (sessionId: string) => join(videoRoot, sessionId.replace(/[^A-Za-z0-9_-]/g, ''));
  const videoFile = (sessionId: string, id: string) =>
    join(videoDir(sessionId), `${id.replace(/[^A-Za-z0-9_-]/g, '')}.bin`);
  hub.onVideoGone = (sessionId, id) => {
    try {
      unlinkSync(videoFile(sessionId, id));
      unlinkSync(`${videoFile(sessionId, id)}.type`);
    } catch {
      /* already gone */
    }
  };
  const greetingFile = (sessionId: string, id: string, cut = false) =>
    videoFile(sessionId, `g-${id}${cut ? '-cut' : ''}`);
  hub.onGreetingGone = (sessionId, id) => {
    for (const cut of [false, true]) rmSync(greetingFile(sessionId, id, cut), { force: true });
  };
  // video uploads arrive as a raw stream (written straight to disk, not held in memory)
  const AUDIO_TYPES = [
    'audio/mpeg',
    'audio/mp3',
    'audio/ogg',
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/mp4',
    'audio/x-m4a',
    'audio/aac',
    'audio/webm',
    'audio/flac',
  ];
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  for (const type of [
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'application/zip',
    'application/x-zip-compressed',
    ...AUDIO_TYPES,
    ...IMAGE_TYPES,
  ])
    app.addContentTypeParser(type, (_req, payload, done) => done(null, payload));

  await app.register(websocket, { options: { maxPayload: 256 * 1024 } });

  // Security headers for every response.
  // the guest page alone may be framed by the sites set in GUEST_FRAME_ANCESTORS
  const guestFrame = config.guestFrameAncestors.length ? config.guestFrameAncestors.join(' ') : null;
  app.addHook('onSend', async (req, reply, payload) => {
    const framable = !!guestFrame && /^\/g\/[^/?#]+\/?(\?|$)/.test(req.url);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    if (!framable) reply.header('X-Frame-Options', 'DENY');
    reply.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    reply.header(
      'Content-Security-Policy',
      `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; media-src 'self' blob:; connect-src 'self' ws: wss: data: blob: https://generativelanguage.googleapis.com https://api.openai.com; worker-src 'self' blob:; frame-src https://www.youtube-nocookie.com https://www.youtube.com; frame-ancestors ${framable ? guestFrame : "'none'"}; base-uri 'none'`,
    );
    return payload;
  });

  const tooMany = (reply: FastifyReply) =>
    reply.code(429).send({ error: 'rate_limited', message: 'Too many requests, please wait a moment.' });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HubError)
      return reply.code(err.status).send({ error: err.code, message: err.message });
    if (err instanceof z.ZodError)
      return reply.code(400).send({ error: 'invalid', message: 'Invalid request' });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error({ err }, 'request failed');
    return reply
      .code(status)
      .send({ error: 'error', message: status >= 500 ? 'Internal error' : (err as Error).message });
  });

  function auth(req: FastifyRequest, kinds: TokenRow['kind'][]): TokenRow {
    const h = req.headers.authorization;
    const token = typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : '';
    const row = hub.resolveToken(token);
    if (!row || !kinds.includes(row.kind)) throw new HubError(401, 'unauthorized', 'Not authorized');
    return row;
  }

  // ---------------------------------------------------------------------------
  // REST API
  // ---------------------------------------------------------------------------
  app.get('/api/health', async () => ({ ok: true, version: VERSION, time: Date.now() }));

  app.post('/api/sessions', async (req, reply) => {
    if (!limiter.take('createSession', clientIp(req, config))) return tooMany(reply);
    const body = z
      .object({
        name: nameSchema.optional(),
        themeId: z.string().max(64).optional(),
        locale: z.enum(['de', 'en']).optional(),
      })
      .parse(req.body ?? {});
    const { state, ownerToken, ownerId } = hub.createSession(
      body.name ?? 'Meine Show',
      body.themeId,
      body.locale,
    );
    return reply.code(201).send({ sessionId: state.id, ownerToken, controllerId: ownerId });
  });

  app.post('/api/sessions/recover', async (req, reply) => {
    if (!limiter.take('recover', clientIp(req, config))) return tooMany(reply);
    const body = z.object({ recoveryKey: z.string().min(20).max(200) }).parse(req.body);
    const row = hub.resolveToken(body.recoveryKey.trim());
    if (!row || row.kind !== 'owner')
      return reply.code(401).send({ error: 'unauthorized', message: 'Unknown recovery key' });
    return { sessionId: row.session_id, controllerId: row.subject_id };
  });

  app.post('/api/sessions/rotate-owner', async (req) => {
    const row = auth(req, ['owner']);
    return { ownerToken: hub.rotateOwner(row) };
  });

  app.delete('/api/sessions/current', async (req) => {
    const row = auth(req, ['owner']);
    hub.deleteSession(row.session_id);
    rmSync(videoDir(row.session_id), { recursive: true, force: true });
    return { ok: true };
  });

  app.post('/api/pairing-code', async (req, reply) => {
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const row = auth(req, ['owner', 'controller']);
    return hub.issueCode(row.session_id, 'pair');
  });

  app.post('/api/invites', async (req, reply) => {
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const row = auth(req, ['owner']);
    return hub.issueCode(row.session_id, 'invite');
  });

  app.post('/api/pair', async (req, reply) => {
    const ip = clientIp(req, config);
    if (!limiter.take('pair', ip) || !limiter.take('globalFailedPair', 'all', Date.now(), 0))
      return tooMany(reply);
    const body = z.object({ code: z.string().min(4).max(20), name: nameSchema }).parse(req.body);
    const res = hub.requestPairing(body.code, body.name);
    if (!res) {
      limiter.take('globalFailedPair', 'all');
      return reply.code(404).send({ error: 'invalid_code', message: 'Code unknown or expired' });
    }
    return reply.code(201).send(res);
  });

  app.post('/api/join', async (req, reply) => {
    if (!limiter.take('join', clientIp(req, config))) return tooMany(reply);
    const body = z.object({ code: z.string().min(4).max(20), name: nameSchema }).parse(req.body);
    const res = hub.redeemInvite(body.code, body.name);
    if (!res) return reply.code(404).send({ error: 'invalid_code', message: 'Invite unknown or expired' });
    return reply.code(201).send(res);
  });

  app.get('/api/sessions/export', async (req) => {
    const row = auth(req, ['owner', 'controller']);
    const state = hub.getState(row.session_id);
    if (!state) throw new HubError(404, 'not_found', 'Show not found');
    return {
      format: 'spectrastage-show',
      version: 1,
      exportedAt: Date.now(),
      show: {
        name: state.name,
        kidsSafe: state.kidsSafe,
        defaultThemeId: state.defaultThemeId,
        surfaces: state.surfaces,
        outputs: state.outputs,
        playlists: state.playlists,
        ambient: state.ambient,
      },
    };
  });

  app.post('/api/sessions/import', async (req) => {
    const row = auth(req, ['owner']);
    const body = z
      .object({
        format: z.literal('spectrastage-show'),
        show: z.object({
          kidsSafe: z.boolean().optional(),
          defaultThemeId: z.string().max(64).optional(),
          surfaces: z.array(SurfaceSchema).max(32).optional(),
          outputs: z.array(OutputSchema).max(16).optional(),
          playlists: z.array(PlaylistSchema).max(100).optional(),
          ambient: StageAmbientSchema.optional(),
        }),
      })
      .parse(req.body);
    hub.importState(row.session_id, body.show, 'import');
    return { ok: true };
  });

  // Ghost photos of the zombie camera (pictures of guests): only members of the show.
  app.post('/api/ghosts', { bodyLimit: 1100 * 1024 }, async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const body = z
      .object({
        image: z
          .string()
          .max(1_000_000)
          .regex(/^data:image\/(webp|png|jpeg);base64,/),
        release: z.boolean().optional(),
        u: z.number().min(0).max(1).optional(),
        kind: z.enum(['original', 'filter', 'ai']).optional(),
        group: z.string().max(40).optional(),
      })
      .parse(req.body);
    const [head, b64] = body.image.split(',', 2);
    const mime = head!.slice(5, head!.indexOf(';'));
    const id = hub.addGhost(
      row.session_id,
      mime,
      Buffer.from(b64 ?? '', 'base64'),
      (body.release ?? true) && body.kind !== 'original',
      body.u,
      body.kind,
      body.group,
    );
    if (!id) throw new HubError(404, 'not_found', 'Show not found');
    return reply.code(201).send({ id });
  });

  app.get('/api/ghosts/:id', async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const g = hub.ghostImage(row.session_id, id);
    if (!g) return reply.code(404).send({ error: 'not_found', message: 'Ghost not found' });
    return reply
      .header('Content-Type', g.mime)
      .header('Cache-Control', 'private, max-age=86400')
      .send(g.data);
  });

  // Videos (e.g. made with Kling) to play in once: upload (raw body), fetch.
  const VIDEO_MAX = 250 * 1024 * 1024;
  app.post('/api/videos', { bodyLimit: VIDEO_MAX }, async (req, reply) => {
    const row = auth(req, ['owner', 'controller']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const q = z
      .object({ name: z.string().max(80).default('Video'), sec: z.coerce.number().min(0.5).max(600) })
      .parse(req.query);
    const mime = String(req.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim();
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(mime))
      throw new HubError(415, 'unsupported', 'Only mp4 / webm videos');
    const id = randomBytes(9).toString('base64url');
    mkdirSync(videoDir(row.session_id), { recursive: true });
    const file = videoFile(row.session_id, id);
    let n = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        n += chunk.length;
        cb(n > VIDEO_MAX ? new Error('too large') : null, chunk);
      },
    });
    try {
      await pipeline(req.body as NodeJS.ReadableStream, count, createWriteStream(file));
    } catch {
      rmSync(file, { force: true });
      throw new HubError(413, 'too_large', 'Video too large');
    }
    // the type is kept in a little side file
    createWriteStream(`${file}.type`).end(mime);
    if (!hub.addVideo(row.session_id, id, q.name, q.sec)) {
      rmSync(file, { force: true });
      throw new HubError(404, 'not_found', 'Show not found');
    }
    return reply.code(201).send({ id });
  });

  app.get('/api/videos/:id', async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const file = videoFile(row.session_id, id);
    if (!existsSync(file)) return reply.code(404).send({ error: 'not_found', message: 'Video not found' });
    let type = 'video/mp4';
    try {
      type =
        (await import('node:fs/promises').then((f) => f.readFile(`${file}.type`, 'utf8'))).trim() || type;
    } catch {
      /* default */
    }
    return reply
      .header('Content-Type', type)
      .header('Content-Length', statSync(file).size)
      .header('Cache-Control', 'private, max-age=86400')
      .send(createReadStream(file));
  });

  // Own sound recordings (to replace built-in sounds): upload (raw body), fetch.
  const SOUND_MAX = 8 * 1024 * 1024;
  app.post('/api/sounds', { bodyLimit: SOUND_MAX }, async (req, reply) => {
    const row = auth(req, ['owner', 'controller']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const q = z.object({ name: z.string().max(80).default('Klang') }).parse(req.query);
    const mime = String(req.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim();
    if (!AUDIO_TYPES.includes(mime)) throw new HubError(415, 'unsupported', 'Only audio files');
    const id = randomBytes(9).toString('base64url');
    mkdirSync(videoDir(row.session_id), { recursive: true });
    const file = videoFile(row.session_id, `s-${id}`);
    let n = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        n += chunk.length;
        cb(n > SOUND_MAX ? new Error('too large') : null, chunk);
      },
    });
    try {
      await pipeline(req.body as NodeJS.ReadableStream, count, createWriteStream(file));
    } catch {
      rmSync(file, { force: true });
      throw new HubError(413, 'too_large', 'Sound too large');
    }
    createWriteStream(`${file}.type`).end(mime);
    if (!hub.addSound(row.session_id, id, q.name)) {
      rmSync(file, { force: true });
      throw new HubError(404, 'not_found', 'Show not found');
    }
    return reply.code(201).send({ id });
  });

  app.get('/api/sounds/:id', async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const file = videoFile(row.session_id, `s-${id}`);
    if (!existsSync(file)) return reply.code(404).send({ error: 'not_found', message: 'Sound not found' });
    let type = 'audio/mpeg';
    try {
      type =
        (await import('node:fs/promises').then((f) => f.readFile(`${file}.type`, 'utf8'))).trim() || type;
    } catch {
      /* default */
    }
    return reply
      .header('Content-Type', type)
      .header('Content-Length', statSync(file).size)
      .header('Cache-Control', 'private, max-age=86400')
      .send(createReadStream(file));
  });

  // Logo of the show's private branding (temporary; removed with the branding).
  const LOGO_MAX = 3 * 1024 * 1024;
  app.post('/api/brand/logo', { bodyLimit: LOGO_MAX }, async (req, reply) => {
    const row = auth(req, ['owner', 'controller']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const q = z
      .object({
        aspect: z.coerce.number().min(0.05).max(20).default(1),
        name: z.string().max(60).default('Logo'),
      })
      .parse(req.query);
    const mime = String(req.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim();
    if (!IMAGE_TYPES.includes(mime)) throw new HubError(415, 'unsupported', 'Only png / jpeg / webp');
    const id = randomBytes(9).toString('base64url');
    mkdirSync(videoDir(row.session_id), { recursive: true });
    const file = videoFile(row.session_id, `l-${id}`);
    let n = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        n += chunk.length;
        cb(n > LOGO_MAX ? new Error('too large') : null, chunk);
      },
    });
    try {
      await pipeline(req.body as NodeJS.ReadableStream, count, createWriteStream(file));
    } catch {
      rmSync(file, { force: true });
      throw new HubError(413, 'too_large', 'Logo too large');
    }
    createWriteStream(`${file}.type`).end(mime);
    if (!hub.setLogo(row.session_id, id, q.aspect, q.name)) {
      rmSync(file, { force: true });
      throw new HubError(404, 'not_found', 'Show not found');
    }
    return reply.code(201).send({ id });
  });

  app.get('/api/brand/logo/:id', async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const st = hub.getState(row.session_id);
    const file = videoFile(row.session_id, `l-${id}`);
    const known = st?.brand?.logoId === id || !!st?.brand?.logos?.some((l) => l.id === id);
    if (!known || !existsSync(file))
      return reply.code(404).send({ error: 'not_found', message: 'Logo not found' });
    let type = 'image/png';
    try {
      type =
        (await import('node:fs/promises').then((f) => f.readFile(`${file}.type`, 'utf8'))).trim() || type;
    } catch {
      /* default */
    }
    return reply
      .header('Content-Type', type)
      .header('Content-Length', statSync(file).size)
      .header('Cache-Control', 'private, no-store')
      .send(createReadStream(file));
  });

  // ---------------------------------------------------------------------------
  // Show package (private logos, videos, texts – never in the repository): owner imports it
  // ---------------------------------------------------------------------------
  const PACKAGE_MAX = 1536 * 1024 * 1024;
  app.post('/api/package', { bodyLimit: PACKAGE_MAX }, async (req, reply) => {
    const row = auth(req, ['owner']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    mkdirSync(videoDir(row.session_id), { recursive: true });
    const tmp = join(videoDir(row.session_id), `pkg-${randomBytes(6).toString('hex')}.zip`);
    let n = 0;
    const count = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        n += chunk.length;
        cb(n > PACKAGE_MAX ? new Error('too large') : null, chunk);
      },
    });
    try {
      await pipeline(req.body as NodeJS.ReadableStream, count, createWriteStream(tmp));
      const entries = await zipEntries(tmp);
      const desc = entries.get(PACKAGE_FILE);
      if (!desc) throw new HubError(400, 'no_manifest', `${PACKAGE_FILE} missing`);
      const pkg = PackageSchema.parse(JSON.parse((await readEntry(tmp, desc)).toString('utf8')));
      if (pkg.version > 1)
        app.log.warn({ version: pkg.version }, 'newer show package – unknown parts skipped');
      const skipped: string[] = [];
      const logos: { id: string; pkg: string; name: string; aspect: number; kind?: 'logo' | 'frame' | 'ornament' }[] = [];
      for (const l of pkg.logos ?? []) {
        const e = entries.get(l.file);
        if (!e) {
          skipped.push(l.file);
          continue;
        }
        const head = await readEntry(tmp, { ...e, size: Math.min(e.size, 32) });
        const aspect = pngAspect(head);
        if (!aspect) {
          skipped.push(`${l.file} (only PNG)`);
          continue;
        }
        const fid = randomBytes(9).toString('base64url');
        const file = videoFile(row.session_id, `l-${fid}`);
        await copyEntry(tmp, e, file);
        createWriteStream(`${file}.type`).end('image/png');
        logos.push({ id: fid, pkg: l.id, name: l.name, aspect, ...(l.kind ? { kind: l.kind } : {}) });
      }
      const videos: {
        id: string;
        pkg: string;
        name: string;
        sec: number;
        key?: 'none' | 'green' | 'black';
      }[] = [];
      for (const v of pkg.videos ?? []) {
        const e = entries.get(v.file);
        if (!e || !/\.(mp4|webm)$/i.test(v.file)) {
          skipped.push(v.file);
          continue;
        }
        const fid = randomBytes(9).toString('base64url');
        const file = videoFile(row.session_id, fid);
        await copyEntry(tmp, e, file);
        createWriteStream(`${file}.type`).end(
          v.file.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4',
        );
        videos.push({ id: fid, pkg: v.id, name: v.name, sec: v.sec, ...(v.key ? { key: v.key } : {}) });
      }
      const pl = packagePlaylists(pkg, hub.catalog, new Map(videos.map((v) => [v.pkg, v])), () =>
        randomBytes(9).toString('base64url'),
      );
      skipped.push(...pl.skipped);
      const until = pkg.brand?.until ? new Date(`${pkg.brand.until}T23:59:00`).getTime() : undefined;
      hub.applyPackage(row.session_id, {
        ...(pkg.brand
          ? {
              brand: {
                ...(pkg.brand.title !== undefined ? { title: pkg.brand.title } : {}),
                ...(pkg.brand.subtitle !== undefined ? { subtitle: pkg.brand.subtitle } : {}),
                ...(pkg.brand.footer !== undefined ? { footer: pkg.brand.footer } : {}),
                ...(pkg.brand.activeLogo ? { activeLogo: pkg.brand.activeLogo } : {}),
                ...(until ? { until } : {}),
              },
            }
          : {}),
        logos,
        videos,
        playlists: pl.playlists,
        // the package's first running order starts at once: logos and videos are in it
        ...(pl.playlists[0] ? { play: pl.playlists[0].id } : {}),
      });
      return reply.code(201).send({
        ok: true,
        name: pkg.name,
        logos: logos.length,
        videos: videos.length,
        playlists: pl.playlists.length,
        playing: pl.playlists[0]?.name ?? null,
        skipped,
      });
    } catch (err) {
      if (err instanceof HubError) throw err;
      if (err instanceof z.ZodError)
        throw new HubError(400, 'invalid_package', `${PACKAGE_FILE} is not valid`);
      throw new HubError(400, 'invalid_package', (err as Error).message || 'Package could not be read');
    } finally {
      rmSync(tmp, { force: true });
    }
  });

  // ---------------------------------------------------------------------------
  // Greeting wall: guests (no account – only the secret link) send a greeting with a photo
  // ---------------------------------------------------------------------------
  app.get('/api/guest/:code', async (req, reply) => {
    if (!limiter.take('guestRead', clientIp(req, config))) return tooMany(reply);
    const { code } = z.object({ code: z.string().max(64) }).parse(req.params);
    const sid = hub.guestSession(code);
    if (!sid) return reply.code(404).send({ error: 'not_found', message: 'Link not valid' });
    return { open: hub.guestOpen(sid), weather: hub.guestWeatherAllowed(sid) };
  });

  app.post('/api/guest/:code', { bodyLimit: 10 * 1024 * 1024 }, async (req, reply) => {
    if (!limiter.take('guest', clientIp(req, config))) return tooMany(reply);
    const { code } = z.object({ code: z.string().max(64) }).parse(req.params);
    const sid = hub.guestSession(code);
    if (!sid) return reply.code(404).send({ error: 'not_found', message: 'Link not valid' });
    const body = z
      .object({
        name: z.string().trim().max(40).default(''),
        text: z.string().trim().max(240).default(''),
        photo: z
          .string()
          .max(4_800_000)
          .regex(/^data:image\/(jpeg|webp|png);base64,/)
          .optional(),
        /** The people cut out on the phone (the guest saw it in the preview). */
        cut: z
          .string()
          .max(4_800_000)
          .regex(/^data:image\/(webp|png);base64,/)
          .optional(),
        /** The guest wants the whole photo shown. */
        whole: z.boolean().optional(),
        aspect: z.number().min(0.1).max(10).optional(),
        /** Only an effect (heart, firework …) with the name instead of a greeting. */
        fx: z.enum(GUEST_FX_IDS).optional(),
        /** A wish for the whole show: more / less snow or a colour mood. */
        wish: z.enum(['snowMore', 'snowLess', 'gold', 'silver', 'warm', 'blue']).optional(),
        consent: z.literal(true).optional(),
        lang: z.enum(['de', 'en']).optional(),
      })
      .parse(req.body);
    if (body.wish) {
      if (!body.name) throw new HubError(400, 'name', 'A name is needed');
      const r = hub.guestWeather(
        sid,
        cleanText(body.name).replace(/\n/g, ' '),
        body.wish === 'snowMore'
          ? { snow: 1 }
          : body.wish === 'snowLess'
            ? { snow: -1 }
            : { mood: body.wish },
        body.lang,
      );
      if (r !== 'ok')
        throw new HubError(
          r === 'busy' ? 429 : 403,
          r,
          r === 'busy' ? 'Just changed – try again soon' : 'Not possible',
        );
      return reply.code(201).send({ ok: true, wait: 0 });
    }
    if (body.fx) {
      // the wish shown with it (short); name and wish may each be left out, not both
      body.text = (body.text ?? '').slice(0, 40);
      if (!body.name && !body.text.trim()) throw new HubError(400, 'empty', 'Nothing to send');
      delete body.photo;
      delete body.cut;
    } else {
      if (!body.consent) throw new HubError(400, 'consent', 'Consent needed');
      if (!body.text && !body.photo) throw new HubError(400, 'empty', 'Nothing to send');
    }
    const id = randomBytes(9).toString('base64url');
    let file: string | null = null;
    if (body.photo) {
      const [head, b64] = body.photo.split(',', 2);
      const mime = head!.slice(5, head!.indexOf(';'));
      mkdirSync(videoDir(sid), { recursive: true });
      file = greetingFile(sid, id);
      await import('node:fs/promises').then(async (f) => {
        await f.writeFile(file!, Buffer.from(b64 ?? '', 'base64'));
        await f.writeFile(`${file}.type`, mime);
        if (body.cut && !body.whole) {
          const [ch, cb] = body.cut.split(',', 2);
          const cf = greetingFile(sid, id, true);
          await f.writeFile(cf, Buffer.from(cb ?? '', 'base64'));
          await f.writeFile(`${cf}.type`, ch!.slice(5, ch!.indexOf(';')));
        }
      });
    }
    const r = hub.addGreeting(sid, {
      id,
      name: cleanText(body.name).replace(/\n/g, ' '),
      text: cleanText(body.text),
      photo: !!file,
      ...(file && body.aspect ? { aspect: body.aspect } : {}),
      ...(file && body.cut && !body.whole ? { cut: true } : {}),
      ...(file && body.whole ? { whole: true } : {}),
      ...(body.fx ? { fx: body.fx } : {}),
      ...(body.lang === 'en' ? { lang: 'en' as const } : {}),
    });
    if (r !== 'ok') {
      if (file) hub.onGreetingGone?.(sid, id);
      throw new HubError(
        r === 'closed' ? 403 : 409,
        r,
        r === 'closed' ? 'Greetings are closed' : 'Too many greetings',
      );
    }
    return reply.code(201).send({ ok: true });
  });

  /** Greeting photo for the show (members): the original, or the cut-out (?cut=1). */
  app.get('/api/greetings/:id/photo', async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const cut = (req.query as { cut?: string }).cut === '1';
    const file = greetingFile(row.session_id, id, cut);
    if (!hub.greetingExists(row.session_id, id) || !existsSync(file))
      return reply.code(404).send({ error: 'not_found', message: 'Photo not found' });
    let type = 'image/jpeg';
    try {
      type =
        (await import('node:fs/promises').then((f) => f.readFile(`${file}.type`, 'utf8'))).trim() || type;
    } catch {
      /* default */
    }
    return reply
      .header('Content-Type', type)
      .header('Content-Length', statSync(file).size)
      .header('Cache-Control', 'private, max-age=86400')
      .send(createReadStream(file));
  });

  /** A projector PC hands in the cut-out version of a greeting photo (people without background). */
  app.put('/api/greetings/:id/cut', { bodyLimit: 6 * 1024 * 1024 }, async (req, reply) => {
    const row = auth(req, ['owner', 'controller', 'device']);
    if (!limiter.take('rest', clientIp(req, config))) return tooMany(reply);
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const mime = String(req.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim();
    if (!['image/png', 'image/webp'].includes(mime))
      throw new HubError(415, 'unsupported', 'Only png / webp');
    if (!hub.greetingExists(row.session_id, id)) throw new HubError(404, 'not_found', 'Greeting not found');
    const file = greetingFile(row.session_id, id, true);
    if (existsSync(file)) return reply.code(200).send({ ok: true });
    const tmp = `${file}.${randomBytes(4).toString('hex')}.part`;
    try {
      await pipeline(req.body as NodeJS.ReadableStream, createWriteStream(tmp));
      await import('node:fs/promises').then(async (f) => {
        await f.writeFile(`${file}.type`, mime);
        await f.rename(tmp, file);
      });
    } catch {
      rmSync(tmp, { force: true });
      throw new HubError(413, 'too_large', 'Picture too large');
    }
    hub.markGreetingCut(row.session_id, id);
    return reply.code(201).send({ ok: true });
  });

  /** Everything for a video after the party: texts (JSON + CSV), photos and cut-outs (ZIP). */
  app.get('/api/greetings/export', async (req, reply) => {
    const row = auth(req, ['owner', 'controller']);
    const list = [...hub.greetingsOf(row.session_id)].sort((a, b) => a.at - b.at);
    const fs = await import('node:fs/promises');
    const read = (p: string) => fs.readFile(p).catch(() => null);
    const ext = async (p: string) => {
      const t = (await fs.readFile(`${p}.type`, 'utf8').catch(() => 'image/jpeg')).trim();
      return t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg';
    };
    const slug = (v: string) =>
      v
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 30) || 'gast';
    const rows = list.map((g, i) => ({
      nr: i + 1,
      file: `${String(i + 1).padStart(3, '0')}-${slug(g.name)}`,
      ...g,
    }));
    const csv = [
      'nr;zeit;name;text;foto;effekt',
      ...rows.map((r) =>
        [r.nr, new Date(r.at).toISOString(), r.name, r.text, r.photo ? r.file : '', r.fx ?? '']
          .map((v) => `"${String(v).replace(/"/g, '""').replace(/\n/g, ' ')}"`)
          .join(';'),
      ),
    ].join('\r\n');
    const entries = [
      { name: 'gruesse.json', data: async () => Buffer.from(JSON.stringify(rows, null, 1), 'utf8') },
      { name: 'gruesse.csv', data: async () => Buffer.from(`\ufeff${csv}`, 'utf8') },
      ...rows.flatMap((r) =>
        r.photo
          ? [
              {
                name: `fotos/${r.file}.EXT`,
                data: () => read(greetingFile(row.session_id, r.id)),
                ext: () => ext(greetingFile(row.session_id, r.id)),
              },
              {
                name: `freigestellt/${r.file}.EXT`,
                data: () => read(greetingFile(row.session_id, r.id, true)),
                ext: () => ext(greetingFile(row.session_id, r.id, true)),
              },
            ]
          : [],
      ),
    ];
    // file extensions from the stored types
    const named = await Promise.all(
      entries.map(async (e) =>
        'ext' in e ? { name: e.name.replace('EXT', await e.ext()), data: e.data } : e,
      ),
    );
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', 'attachment; filename="gruesse.zip"')
      .header('Cache-Control', 'no-store')
      .send(zipStream(named));
  });

  app.get('/api/sessions/audit', async (req) => {
    const row = auth(req, ['owner', 'controller']);
    return { entries: hub.audit(row.session_id) };
  });

  // ---------------------------------------------------------------------------
  // WebSocket
  // ---------------------------------------------------------------------------
  const allowedOrigin = config.publicUrl ? new URL(config.publicUrl).origin : null;

  app.get('/ws', { websocket: true }, (socket, req) => {
    const ip = clientIp(req, config);
    const origin = req.headers.origin;
    const send = (msg: ServerMessage) => socket.readyState === 1 && socket.send(JSON.stringify(msg));
    if (!limiter.take('wsConnect', ip)) {
      send({ type: 'error', code: 'rate_limited', message: 'Too many connections' });
      socket.close(4429, 'rate limited');
      return;
    }
    if (allowedOrigin && origin && origin !== allowedOrigin) {
      socket.close(4403, 'origin not allowed');
      return;
    }
    let client: Client | null = null;
    const helloTimer = setTimeout(() => !client && socket.close(4408, 'hello timeout'), 10_000);

    socket.on('pong', () => {
      if (client) client.alive = true;
    });

    socket.on('message', (raw: Buffer) => {
      if (!limiter.take('wsMessage', ip)) {
        send({ type: 'error', code: 'rate_limited', message: 'Slow down' });
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString('utf8'));
      } catch {
        socket.close(4400, 'bad json');
        return;
      }
      const res = ClientMessageSchema.safeParse(parsed);
      if (!res.success) {
        const id = (parsed as { id?: unknown })?.id;
        if (typeof id === 'string' && (parsed as { type?: unknown }).type === 'cmd') {
          send({ type: 'nack', id, code: 'invalid', message: 'Invalid command' });
        } else send({ type: 'error', code: 'protocol', message: 'Invalid message' });
        return;
      }
      const msg = res.data;
      if (msg.type === 'ping') {
        send({ type: 'pong', t: msg.t, serverTime: Date.now() });
        return;
      }
      if (!client) {
        if (msg.type !== 'hello') {
          socket.close(4401, 'hello required');
          return;
        }
        if (msg.protocol !== PROTOCOL_VERSION) {
          send({ type: 'error', code: 'protocol', message: 'Please reload the page (new version).' });
          socket.close(4426, 'protocol mismatch');
          return;
        }
        let row = hub.resolveToken(msg.token);
        if (!row) {
          send({ type: 'error', code: 'unauthorized', message: 'Unknown or revoked token' });
          socket.close(4401, 'unauthorized');
          return;
        }
        let role = row.kind as Client['role'];
        if (row.kind === 'pending') {
          // Approved while disconnected? Hand out the device token now.
          const token = hub.upgradePending(row);
          if (token) {
            send({ type: 'approved', deviceToken: token, deviceId: row.subject_id });
            row = { ...row, kind: 'device' };
            role = 'device';
          }
        }
        clearTimeout(helloTimer);
        client = {
          ws: socket,
          role,
          sessionId: row.session_id,
          subjectId: row.subject_id,
          clientId: msg.clientId,
          alive: true,
        };
        send({
          type: 'welcome',
          role,
          subjectId: row.subject_id,
          sessionId: row.session_id,
          serverTime: Date.now(),
          protocol: PROTOCOL_VERSION,
        });
        if (!hub.attach(client)) {
          send({ type: 'error', code: 'revoked', message: 'Access was revoked' });
          socket.close(4401, 'revoked');
          client = null;
        }
        return;
      }
      switch (msg.type) {
        case 'hello':
          return;
        case 'cmd':
          send(hub.execute(client, msg.id, msg.cmd));
          return;
        case 'telemetry':
          hub.handleTelemetry(client, msg.telemetry);
          return;
        case 'preview':
          hub.relayPreview(client, msg.outputId, msg.profile, msg.focus);
          return;
        case 'rtc':
          hub.relayRtc(client, msg.to, msg.data);
          return;
      }
    });

    socket.on('close', () => {
      clearTimeout(helloTimer);
      if (client) hub.detach(client);
    });
    socket.on('error', () => socket.terminate());
  });

  // Transport-level liveness: ping every 20s, drop sockets that missed one round (< Cloudflare's 100s idle).
  const heartbeat = setInterval(() => {
    for (const c of hub.allClients()) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 20_000);
  const scheduler = setInterval(() => hub.scheduleTick(), 15_000);
  // greetings waiting for a play-in to end get their turn soon after
  const greeter = setInterval(() => hub.pumpAllGreetings(), 2_000);
  const sweeper = setInterval(() => {
    hub.sweep();
    limiter.sweep();
  }, 60_000);

  // ---------------------------------------------------------------------------
  // Static web app
  // ---------------------------------------------------------------------------
  const webRoot = config.webRoot ? resolve(config.webRoot) : null;
  if (webRoot && existsSync(join(webRoot, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webRoot,
      wildcard: false,
      // We set Cache-Control ourselves (immutable hashed assets, no-cache for HTML/SW).
      cacheControl: false,
      setHeaders(res, path) {
        if (path.includes(`${join(webRoot, 'assets')}`))
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache');
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (
        req.method !== 'GET' ||
        req.url.startsWith('/api/') ||
        req.url.startsWith('/ws') ||
        req.url.startsWith('/assets/')
      ) {
        return reply.code(404).send({ error: 'not_found' });
      }
      reply.header('Cache-Control', 'no-cache');
      return reply.sendFile('index.html');
    });
  }

  const close = async () => {
    clearInterval(heartbeat);
    clearInterval(sweeper);
    clearInterval(scheduler);
    clearInterval(greeter);
    for (const c of hub.allClients()) c.ws.close(1001, 'server shutdown');
    await app.close();
    store.close();
  };

  return { app, hub, store, close };
}
