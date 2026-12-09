/* eslint-disable @typescript-eslint/no-explicit-any -- loosely typed JSON in tests */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { catalog } from '@spectrastage/catalog/manifests';
import { PROTOCOL_VERSION, type Command, type ServerMessage, type SessionState } from '@spectrastage/shared';
import { loadConfig, origins } from './config.ts';
import { buildApp, type AppContext } from './app.ts';
import { zipStream } from './zip.ts';

let dir: string;
let ctx: AppContext;
let base: string;

async function start(extra: Partial<ReturnType<typeof loadConfig>> = {}) {
  const config = loadConfig(
    {},
    { databasePath: join(dir, 'test.db'), testMode: true, port: 0, host: '127.0.0.1', ...extra },
  );
  ctx = await buildApp(config, catalog);
  await ctx.app.listen({ port: 0, host: '127.0.0.1' });
  const addr = ctx.app.server.address();
  if (!addr || typeof addr === 'string') throw new Error('no address');
  base = `127.0.0.1:${addr.port}`;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'spectra-'));
  await start();
});
afterEach(async () => {
  await ctx.close();
  rmSync(dir, { recursive: true, force: true });
});

async function api<T = any>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: T }> {
  const res = await fetch(`http://${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as T };
}

class TestClient {
  ws: WebSocket;
  messages: ServerMessage[] = [];
  state: SessionState | null = null;
  secrets: any = null;
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];

  constructor(token: string) {
    this.ws = new WebSocket(`ws://${base}/ws`);
    this.ws.on('open', () =>
      this.ws.send(
        JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, token, clientId: 'test-client' }),
      ),
    );
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString()) as ServerMessage;
      this.messages.push(m);
      if (m.type === 'snapshot') {
        if (!this.state || m.state.revision >= this.state.revision) this.state = m.state;
        if (m.secrets) this.secrets = m.secrets;
      }
      for (const w of [...this.waiters]) {
        if (w.pred(m)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(m);
        }
      }
    });
  }
  wait(pred: (m: ServerMessage) => boolean, timeout = 3000): Promise<ServerMessage> {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for message')), timeout);
      this.waiters.push({ pred, resolve: (m) => (clearTimeout(t), resolve(m)) });
    });
  }
  async cmd(cmd: Command): Promise<ServerMessage> {
    const id = `cmd-${Math.random().toString(36).slice(2)}`;
    this.ws.send(JSON.stringify({ type: 'cmd', id, cmd }));
    return this.wait((m) => (m.type === 'ack' || m.type === 'nack') && m.id === id);
  }
  close() {
    this.ws.close();
  }
}

async function createShow() {
  const { status, data } = await api('POST', '/api/sessions', { name: 'Test' });
  expect(status).toBe(201);
  const owner = new TestClient(data.ownerToken);
  await owner.wait((m) => m.type === 'snapshot');
  return { owner, ownerToken: data.ownerToken as string, sessionId: data.sessionId as string };
}

async function pairDevice(owner: TestClient, name: string) {
  const code = owner.secrets.pairingCode as string;
  const pair = await api('POST', '/api/pair', {
    code: `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase(),
    name,
  });
  expect(pair.status).toBe(201);
  const dev = new TestClient(pair.data.pendingToken);
  await owner.wait((m) => m.type === 'snapshot' && m.state.devices.some((d) => d.id === pair.data.deviceId));
  const ack = await owner.cmd({
    t: 'device.approve',
    deviceId: pair.data.deviceId,
    newOutput: { name, newSurface: { name, kind: 'wall' } },
  });
  expect(ack.type).toBe('ack');
  const approved = (await dev.wait((m) => m.type === 'approved')) as Extract<
    ServerMessage,
    { type: 'approved' }
  >;
  await dev.wait((m) => m.type === 'snapshot');
  return { dev, deviceToken: approved.deviceToken, deviceId: pair.data.deviceId as string };
}

describe('sessions & pairing', () => {
  it('creates an anonymous show with a pairing code and approves three devices', async () => {
    const { owner } = await createShow();
    expect(owner.secrets.pairingCode).toMatch(/^[A-Z2-9]{8}$/);
    const devices = [];
    for (const n of ['Garage', 'Wall', 'Ground']) devices.push(await pairDevice(owner, n));
    // a new show comes with 6 planned projectors (one per room side) + 3 approved devices
    await owner.wait((m) => m.type === 'snapshot' && m.state.outputs.length === 9);
    expect(owner.state!.outputs.filter((o) => o.profiles[0]!.pose).length).toBe(9);
    expect(owner.state!.surfaces).toHaveLength(5); // 2 starter surfaces + 3 new
    expect(owner.state!.devices.every((d) => d.status === 'approved' && d.outputId)).toBe(true);
    for (const d of devices) d.dev.close();
    owner.close();
  });

  it('pending devices cannot see state or send commands; pairing code is not an admin credential', async () => {
    const { owner } = await createShow();
    const code = owner.secrets.pairingCode as string;
    const pair = await api('POST', '/api/pair', { code, name: 'Intruder' });
    const pending = new TestClient(pair.data.pendingToken);
    await new Promise((r) => setTimeout(r, 300));
    expect(pending.messages.some((m) => m.type === 'snapshot')).toBe(false);
    const nack = await pending.cmd({ t: 'session.blackoutAll', on: true });
    expect(nack.type).toBe('nack');
    // code itself cannot be used as token
    const asToken = await api('POST', '/api/pairing-code', {}, code);
    expect(asToken.status).toBe(401);
    // invalid codes are rejected
    expect((await api('POST', '/api/pair', { code: 'AAAAAAAA', name: 'x' })).status).toBe(404);
    pending.close();
    owner.close();
  });

  it('isolates two shows completely', async () => {
    const a = await createShow();
    const b = await createShow();
    const devA = await pairDevice(a.owner, 'A-Garage');
    expect(b.owner.state!.devices).toHaveLength(0);
    // B cannot address A's surfaces
    const sA = a.owner.state!.surfaces[0]!.id;
    const nack = await b.owner.cmd({
      t: 'output.blackout',
      outputIds: [a.owner.state!.outputs[0]!.id],
      on: true,
    });
    expect(nack.type).toBe('nack');
    const nack2 = await b.owner.cmd({
      t: 'effect.fire',
      surfaceIds: [sA],
      themeId: 'halloween',
      effectId: 'boo',
    });
    expect(nack2.type).toBe('nack');
    devA.dev.close();
    a.owner.close();
    b.owner.close();
  });

  it('co-controller invite works and cannot approve devices', async () => {
    const { owner, ownerToken } = await createShow();
    const inv = await api('POST', '/api/invites', {}, ownerToken);
    expect(inv.status).toBe(200);
    const join = await api('POST', '/api/join', { code: inv.data.code, name: 'Helper' });
    expect(join.status).toBe(201);
    const again = await api('POST', '/api/join', { code: inv.data.code, name: 'Helper2' });
    expect(again.status).toBe(404); // single use
    const helper = new TestClient(join.data.token);
    await helper.wait((m) => m.type === 'snapshot');
    const pair = await api('POST', '/api/pair', { code: owner.secrets.pairingCode, name: 'Dev' });
    await helper.wait((m) => m.type === 'snapshot' && m.state.devices.length === 1);
    const r = await helper.cmd({ t: 'device.approve', deviceId: pair.data.deviceId });
    expect(r.type).toBe('nack');
    const ok = await helper.cmd({ t: 'session.blackoutAll', on: true });
    expect(ok.type).toBe('ack');
    helper.close();
    owner.close();
  });
});

describe('ghost photos', () => {
  it('stores a ghost photo, releases it, serves it only to the show and deletes it', async () => {
    const { owner, ownerToken } = await createShow();
    const other = await createShow();
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const up = await api('POST', '/api/ghosts', { image: png, u: 0.3 }, ownerToken);
    expect(up.status).toBe(201);
    const id = up.data.id as string;
    await owner.wait((m) => m.type === 'snapshot' && (m.state.ghostFlights ?? []).length === 1);
    expect(owner.state!.ghosts!.map((g) => g.id)).toEqual([id]);
    const get = await fetch(`http://${base}/api/ghosts/${id}`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toBe('image/png');
    // another show cannot see it
    const foreign = await fetch(`http://${base}/api/ghosts/${id}`, {
      headers: { authorization: `Bearer ${other.ownerToken}` },
    });
    expect(foreign.status).toBe(404);
    await owner.cmd({ t: 'ghost.release', ghostIds: [id] });
    await owner.wait((m) => m.type === 'snapshot' && (m.state.ghostFlights ?? []).length === 2);
    await owner.cmd({ t: 'ghost.delete', ghostId: id });
    await owner.wait((m) => m.type === 'snapshot' && (m.state.ghosts ?? []).length === 0);
    const gone = await fetch(`http://${base}/api/ghosts/${id}`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(gone.status).toBe(404);
    owner.close();
    other.owner.close();
  });
});

describe('reliability', () => {
  it('deduplicates resent commands and survives a server restart', async () => {
    const { owner, ownerToken } = await createShow();
    const { dev, deviceToken } = await pairDevice(owner, 'Garage');
    const id = 'dup-command-1';
    owner.ws.send(JSON.stringify({ type: 'cmd', id, cmd: { t: 'session.rename', name: 'Renamed' } }));
    const first = (await owner.wait((m) => m.type === 'ack' && m.id === id)) as { revision: number };
    owner.ws.send(JSON.stringify({ type: 'cmd', id, cmd: { t: 'session.rename', name: 'Renamed' } }));
    await new Promise((r) => setTimeout(r, 200));
    const acks = owner.messages.filter((m) => m.type === 'ack' && m.id === id) as { revision: number }[];
    expect(acks).toHaveLength(2);
    expect(acks[1]!.revision).toBe(first.revision);

    const outputId = owner.state!.outputs[0]!.id;
    const profile = structuredClone(owner.state!.outputs[0]!.profiles[0]!);
    profile.corners[0] = { x: 0.05, y: 0.04 };
    expect((await owner.cmd({ t: 'output.saveProfile', outputId, profile, activate: true })).type).toBe(
      'ack',
    );
    dev.close();
    owner.close();

    // restart
    await ctx.close();
    await start();
    const owner2 = new TestClient(ownerToken);
    const snap = (await owner2.wait((m) => m.type === 'snapshot')) as Extract<
      ServerMessage,
      { type: 'snapshot' }
    >;
    expect(snap.state.name).toBe('Renamed');
    expect(snap.state.outputs[0]!.profiles[0]!.corners[0]).toEqual({ x: 0.05, y: 0.04 });
    const dev2 = new TestClient(deviceToken);
    await dev2.wait((m) => m.type === 'snapshot');
    expect((dev2.messages.find((m) => m.type === 'welcome') as { role: string }).role).toBe('device');
    dev2.close();
    owner2.close();
  });

  it('schedules effect cues in the future and does not replay expired ones on reconnect', async () => {
    const { owner } = await createShow();
    const { dev, deviceToken } = await pairDevice(owner, 'Garage');
    const surfaceId = owner.state!.surfaces[0]!.id;
    const t0 = Date.now();
    expect(
      (await owner.cmd({ t: 'effect.fire', surfaceIds: [surfaceId], themeId: 'halloween', effectId: 'boo' }))
        .type,
    ).toBe('ack');
    const cue = owner.state!.cues[0]!;
    expect(cue.startAt).toBeGreaterThanOrEqual(t0 + 150);
    // cooldown
    expect(
      (await owner.cmd({ t: 'effect.fire', surfaceIds: [surfaceId], themeId: 'halloween', effectId: 'boo' }))
        .type,
    ).toBe('nack');
    dev.close();
    // later: a reconnecting device must not get the ended cue
    await new Promise((r) => setTimeout(r, 50));
    const fakeNow = Date.now() + 10_000;
    const realNow = Date.now;
    Date.now = () => fakeNow;
    try {
      await owner.cmd({ t: 'session.rename', name: 'Later' });
    } finally {
      Date.now = realNow;
    }
    const dev2 = new TestClient(deviceToken);
    const snap = (await dev2.wait((m) => m.type === 'snapshot')) as Extract<
      ServerMessage,
      { type: 'snapshot' }
    >;
    expect(snap.state.cues).toHaveLength(0);
    dev2.close();
    owner.close();
  });

  it('revoking a device closes its connection and invalidates its token', async () => {
    const { owner } = await createShow();
    const { dev, deviceToken, deviceId } = await pairDevice(owner, 'Garage');
    expect((await owner.cmd({ t: 'device.remove', deviceId })).type).toBe('ack');
    await dev.wait((m) => m.type === 'error');
    const again = new TestClient(deviceToken);
    const err = (await again.wait((m) => m.type === 'error')) as { code: string };
    expect(err.code).toBe('unauthorized');
    again.close();
    owner.close();
  });

  it('spawns an actor run from garage to wall with a deterministic end time', async () => {
    const { owner } = await createShow();
    const a = await pairDevice(owner, 'Garage');
    const b = await pairDevice(owner, 'Wall');
    const [g, w] = owner.state!.surfaces;
    const ack = await owner.cmd({
      t: 'actor.spawn',
      themeId: 'halloween',
      actorId: 'spider',
      count: 2,
      speed: 1,
      fromSurfaceId: g!.id,
      toSurfaceId: w!.id,
    });
    expect(ack.type).toBe('ack');
    await a.dev.wait((m) => m.type === 'snapshot' && m.state.cues.some((c) => c.kind === 'actor'));
    const cueA = a.dev.state!.cues.find((c) => c.kind === 'actor')!;
    await b.dev.wait((m) => m.type === 'snapshot' && m.state.cues.some((c) => c.id === cueA.id));
    const cueB = b.dev.state!.cues.find((c) => c.id === cueA.id)!;
    expect(cueB).toEqual(cueA);
    expect(cueA.endAt - cueA.startAt).toBeGreaterThan(2000);
    a.dev.close();
    b.dev.close();
    owner.close();
  });

  it('export / import round trip', async () => {
    const { owner, ownerToken } = await createShow();
    await pairDevice(owner, 'Garage');
    const exp = await api('GET', '/api/sessions/export', undefined, ownerToken);
    expect(exp.data.format).toBe('spectrastage-show');
    exp.data.show.surfaces[0].name = 'Imported';
    const imp = await api('POST', '/api/sessions/import', exp.data, ownerToken);
    expect(imp.status).toBe(200);
    await owner.wait((m) => m.type === 'snapshot' && m.state.surfaces[0]?.name === 'Imported');
    owner.close();
  });

  it('auto mode: schedule applies preset, boost and blackout once per entry', async () => {
    const { owner } = await createShow();
    const ack = await owner.cmd({
      t: 'session.setSchedule',
      schedule: {
        enabled: true,
        timezone: 'UTC',
        entries: [
          {
            id: 'e1',
            at: '00:00',
            themeId: 'halloween',
            presetId: 'quietAtmosphere',
            boost: 0.6,
            blackout: false,
          },
        ],
      },
    });
    expect(ack.type).toBe('ack');
    ctx.hub.scheduleTick();
    const snap = (await owner.wait((m) => m.type === 'snapshot' && m.state.boost === 0.6)) as Extract<
      ServerMessage,
      { type: 'snapshot' }
    >;
    expect(snap.state.schedule?.lastApplied).toMatch(/\|e1$/);
    expect(snap.state.surfaces[0]!.playback.mode).toBe('scene'); // quietAtmosphere assigns scenes
    const rev = snap.state.revision;
    ctx.hub.scheduleTick();
    await new Promise((r) => setTimeout(r, 150));
    expect(owner.state!.revision).toBe(rev); // not applied twice
    owner.close();
  });

  it('auto mode: playlist entries, one-shot play-ins once, edits keep the running entry', async () => {
    const { owner } = await createShow();
    const hm = new Date().toISOString().slice(11, 16);
    const pl = owner.state!.playlists[0]!;
    const schedule = (boost: number) => ({
      enabled: true,
      timezone: 'UTC',
      entries: [
        {
          id: 'p1',
          at: '00:00',
          themeId: null,
          presetId: null,
          playlistId: pl.id,
          boost: 0.4,
          blackout: false,
        },
        {
          id: 'w1',
          at: hm,
          themeId: null,
          presetId: null,
          boost: null,
          blackout: null,
          insert: { themeId: 'halloween', sceneId: 'wallBuddyDance' },
        },
        { id: 'x1', at: '23:59', themeId: null, presetId: null, boost, blackout: null },
      ],
    });
    expect((await owner.cmd({ t: 'session.setSchedule', schedule: schedule(0) })).type).toBe('ack');
    ctx.hub.scheduleTick();
    const snap = (await owner.wait(
      (m) => m.type === 'snapshot' && !!m.state.schedule?.lastApplied && !!m.state.schedule?.lastInserted,
    )) as Extract<ServerMessage, { type: 'snapshot' }>;
    if (hm < '23:59') {
      expect(snap.state.schedule!.lastApplied).toMatch(/\|p1$/);
      expect(snap.state.boost).toBe(0.4);
      expect(snap.state.surfaces.every((s) => s.playback.mode === 'playlist')).toBe(true);
    }
    expect(snap.state.surfaces.some((s) => s.insert?.scene.sceneId === 'wallBuddyDance')).toBe(true);
    const rev = snap.state.revision;
    ctx.hub.scheduleTick();
    await new Promise((r) => setTimeout(r, 150));
    expect(owner.state!.revision).toBe(rev); // play-in only once
    // editing another entry keeps the running one (no restart) and the play-in is not repeated
    await owner.cmd({ t: 'session.setSchedule', schedule: schedule(0.1) });
    await new Promise((r) => setTimeout(r, 150));
    expect(owner.state!.schedule!.lastApplied).toBe(snap.state.schedule!.lastApplied);
    expect(owner.state!.schedule!.lastInserted).toBe(snap.state.schedule!.lastInserted);
    owner.close();
  });
});

describe('private themes & branding', () => {
  it('offers the Christmas theme to every show', async () => {
    const { owner } = await createShow();
    const r = await owner.cmd({
      t: 'surface.setScene',
      surfaceIds: [owner.state!.surfaces[0]!.id],
      themeId: 'winter',
      sceneId: 'snowfall',
    });
    expect(r.type).toBe('ack');
    owner.close();
  });

  it('stores branding texts and a logo for the show and removes them again', async () => {
    const { owner, ownerToken } = await createShow();
    expect((await owner.cmd({ t: 'brand.set', title: 'Hello', subtitle: 'World' })).type).toBe('ack');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = await fetch(`http://${base}/api/brand/logo?aspect=2`, {
      method: 'POST',
      headers: { 'content-type': 'image/png', authorization: `Bearer ${ownerToken}` },
      body: png,
    });
    expect(up.status).toBe(201);
    const { id } = (await up.json()) as { id: string };
    await owner.wait((m) => m.type === 'snapshot' && m.state.brand?.logoId === id);
    expect(owner.state!.brand).toMatchObject({ title: 'Hello', subtitle: 'World', logoAspect: 2 });
    const got = await fetch(`http://${base}/api/brand/logo/${id}`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(got.status).toBe(200);
    expect(await fetch(`http://${base}/api/brand/logo/${id}`).then((r) => r.status)).toBe(401);
    expect((await owner.cmd({ t: 'brand.clear' })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && m.state.brand === null);
    const gone = await fetch(`http://${base}/api/brand/logo/${id}`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(gone.status).toBe(404);
    owner.close();
  });
});

describe('effects with a name', () => {
  it('lets the operator queue a guest effect (also a theme effect) without a name', async () => {
    const { owner } = await createShow();
    expect((await owner.cmd({ t: 'greeting.fx', fx: 'glitter', text: 'Frohes Fest' })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.greetings?.some((g) => g.fx === 'glitter'));
    const g = owner.state!.greetings!.find((x) => x.fx === 'glitter')!;
    expect(g).toMatchObject({ name: '', text: 'Frohes Fest', photo: false });
    // queued right away on the main wall, and closed for guests (no wall was set up)
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.greetings?.some((x) => x.slot !== undefined));
    expect(owner.state!.guestWall!.open).toBe(false);
    owner.close();
  });
});

describe('guest page in a frame', () => {
  it('lets only the configured sites frame the guest page, nothing else', async () => {
    await ctx.close();
    await start({ guestFrameAncestors: origins('https://party.example.com, http://bad.example, nonsense') });
    const g = await fetch(`http://${base}/g/abcdefgh`);
    expect(g.headers.get('x-frame-options')).toBeNull();
    expect(g.headers.get('content-security-policy')).toContain('frame-ancestors https://party.example.com;');
    const c = await fetch(`http://${base}/c`);
    expect(c.headers.get('x-frame-options')).toBe('DENY');
    expect(c.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    const deeper = await fetch(`http://${base}/g/abc/x`);
    expect(deeper.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('greeting wall', () => {
  it('takes greetings through the guest link (no account) and queues them on the main wall', async () => {
    const { owner, ownerToken } = await createShow();
    expect((await owner.cmd({ t: 'guest.setup', open: true })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.guestWall);
    const code = owner.state!.guestWall!.code;
    expect((await api('GET', `/api/guest/${code}`)).data).toEqual({ open: true, weather: true });
    expect((await api('GET', `/api/guest/${'x'.repeat(24)}`)).status).toBe(404);
    // consent is required
    expect((await api('POST', `/api/guest/${code}`, { text: 'Hallo' })).status).toBe(400);
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const r = await api('POST', `/api/guest/${code}`, {
      name: 'Anna',
      text: 'Frohe Weihnachten!',
      photo: png.replace('image/png', 'image/jpeg'),
      cut: png,
      aspect: 1,
      consent: true,
    });
    expect(r.status).toBe(201);
    await owner.wait((m) => m.type === 'snapshot' && (m.state.greetings?.[0]?.slot ?? 0) > 0);
    const g = owner.state!.greetings![0]!;
    expect(g).toMatchObject({ name: 'Anna', text: 'Frohe Weihnachten!', photo: true, cut: true });
    const main = owner.state!.surfaces[0]!;
    expect(main.insert?.scene.sceneId).toBe('greetingPop');
    expect(main.insert!.endAt).toBeGreaterThanOrEqual(g.slot! + 12000);
    // the photo only for members of the show
    const ph = await fetch(`http://${base}/api/greetings/${g.id}/photo?cut=1`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(ph.status).toBe(200);
    expect((await fetch(`http://${base}/api/greetings/${g.id}/photo`)).status).toBe(401);
    // export for the video
    const zip = await fetch(`http://${base}/api/greetings/export`, {
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(zip.headers.get('content-type')).toBe('application/zip');
    const buf = Buffer.from(await zip.arrayBuffer());
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    expect(buf.includes(Buffer.from('fotos/001-Anna.jpg'))).toBe(true);
    expect(buf.includes(Buffer.from('freigestellt/001-Anna.png'))).toBe(true);
    // an effect needs a name and gets its own (shorter) turn after the greeting
    expect((await api('POST', `/api/guest/${code}`, { fx: 'truck' })).status).toBe(400);
    const fx = await api('POST', `/api/guest/${code}`, { fx: 'truck', name: 'Ben' });
    expect(fx.status).toBe(201);
    await owner.wait(
      (m) => m.type === 'snapshot' && !!m.state.greetings?.some((x) => x.fx === 'truck' && !!x.slot),
    );
    const t = owner.state!.greetings!.find((x) => x.fx === 'truck')!;
    expect(t).toMatchObject({ name: 'Ben', dur: 8000 });
    expect(t.slot).toBeGreaterThanOrEqual(g.slot! + 12000);
    // a wish for everyone glides (from / to / at) and names the guest; one at a time
    expect((await api('POST', `/api/guest/${code}`, { wish: 'snowMore', name: 'Cem' })).status).toBe(201);
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.weather?.snow);
    expect(owner.state!.weather!.snow).toMatchObject({ from: 1 });
    expect(owner.state!.weather!.snow!.to).toBeCloseTo(1.35);
    expect(owner.state!.weather!.note).toMatchObject({ name: 'Cem', kind: 'snowMore' });
    expect((await api('POST', `/api/guest/${code}`, { wish: 'silver', name: 'Dana' })).status).toBe(429);
    // closed: no more greetings; a new link replaces the old one
    await owner.cmd({ t: 'guest.setup', open: false });
    expect((await api('POST', `/api/guest/${code}`, { text: 'x', consent: true })).status).toBe(403);
    await owner.cmd({ t: 'guest.newLink' });
    expect((await api('GET', `/api/guest/${code}`)).status).toBe(404);
    owner.close();
  });
});

describe('show package', () => {
  async function importPkg(token: string, sec: number) {
    const pkg = {
      format: 'spectrastage-paket',
      version: 1,
      name: 'Test',
      playlists: [
        {
          id: 'abend',
          name: 'Abend',
          items: [
            { scene: 'winter/snowfall', sec },
            { scene: 'winter/greetingWall', sec: 60 },
          ],
        },
      ],
    };
    const chunks: Buffer[] = [];
    for await (const c of zipStream([
      { name: 'paket.json', data: async () => Buffer.from(JSON.stringify(pkg)) },
    ]))
      chunks.push(c as Buffer);
    const res = await fetch(`http://${base}/api/package`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip', authorization: `Bearer ${token}` },
      body: Buffer.concat(chunks),
    });
    return { status: res.status, data: (await res.json()) as any };
  }

  it('creates its running order and starts it; re-import brings a deleted one back and updates it', async () => {
    const { owner, ownerToken } = await createShow();
    const first = await importPkg(ownerToken, 300);
    expect(first.status, JSON.stringify(first.data)).toBe(201);
    expect(first.data).toMatchObject({ playlists: 1, playing: 'Abend', skipped: [] });
    await owner.wait((m) => m.type === 'snapshot' && m.state.playlists.some((p) => p.id === 'pkg-abend'));
    expect(
      owner.state!.surfaces.every(
        (s) => s.playback.mode === 'playlist' && s.playback.playlistId === 'pkg-abend',
      ),
    ).toBe(true);
    // deleted by hand …
    expect((await owner.cmd({ t: 'playlist.delete', playlistId: 'pkg-abend' })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && !m.state.playlists.some((p) => p.id === 'pkg-abend'));
    // … and back with the next import
    expect((await importPkg(ownerToken, 300)).status).toBe(201);
    await owner.wait((m) => m.type === 'snapshot' && m.state.playlists.some((p) => p.id === 'pkg-abend'));
    // a changed package updates it
    expect((await importPkg(ownerToken, 420)).status).toBe(201);
    await owner.wait(
      (m) =>
        m.type === 'snapshot' &&
        m.state.playlists.find((p) => p.id === 'pkg-abend')?.items[0]?.durationSec === 420,
    );
    expect(owner.state!.playlists.filter((p) => p.id === 'pkg-abend')).toHaveLength(1);
    owner.close();
  });
});

describe('greeting queue under load', () => {
  it('ten guests at the same moment: all queued one after another, none dropped, no overlap', async () => {
    const { owner } = await createShow();
    expect((await owner.cmd({ t: 'guest.setup', open: true })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.guestWall);
    const code = owner.state!.guestWall!.code;
    const fx = ['heart', 'snowball', 'firework', 'stamp', 'star'] as const;
    const res = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        api(
          'POST',
          `/api/guest/${code}`,
          i % 2
            ? { name: `Gast ${i}`, fx: fx[i % fx.length], text: 'Frohe Weihnachten' }
            : { name: `Gast ${i}`, text: `Gruß ${i}`, consent: true },
        ),
      ),
    );
    expect(res.map((r) => r.status)).toEqual(Array(10).fill(201));
    await owner.wait(
      (m) =>
        m.type === 'snapshot' &&
        (m.state.greetings ?? []).length === 10 &&
        (m.state.greetings ?? []).every((g) => g.slot !== undefined),
    );
    const q = [...owner.state!.greetings!].sort((a, b) => a.slot! - b.slot!);
    for (let i = 1; i < q.length; i++)
      expect(q[i]!.slot).toBeGreaterThanOrEqual(q[i - 1]!.slot! + q[i - 1]!.dur!);
    // the play-in on the main wall lasts until the last one is done
    const ins = owner.state!.surfaces.find((s) => s.insert?.scene.sceneId === 'greetingPop')!.insert!;
    expect(ins.endAt).toBe(q.at(-1)!.slot! + q.at(-1)!.dur!);
    owner.close();
  });
});

describe('greetings make way for videos', () => {
  async function greetingShow(overlayAtSec: number) {
    const { owner } = await createShow();
    const wall = owner.state!.surfaces.find((s) => s.kind === 'wall')!;
    const playlist = {
      id: 'pl-video',
      name: 'Mit Video',
      kind: 'wall' as const,
      loop: true,
      items: [
        {
          id: 'it1',
          scene: { themeId: 'winter', sceneId: 'snowfall', params: {} },
          durationSec: 300,
          transition: { type: 'cut' as const, durationMs: 0 },
          ambient: null,
          overlays: [
            {
              atSec: overlayAtSec,
              sec: 6,
              scene: { themeId: 'winter', sceneId: 'lightWave', params: {} },
            },
          ],
        },
      ],
    };
    expect((await owner.cmd({ t: 'playlist.save', playlist })).type).toBe('ack');
    expect(
      (await owner.cmd({ t: 'surface.playPlaylist', surfaceIds: [wall.id], playlistId: 'pl-video' })).type,
    ).toBe('ack');
    expect((await owner.cmd({ t: 'guest.setup', open: true, sec: 5 })).type).toBe('ack');
    await owner.wait((m) => m.type === 'snapshot' && !!m.state.guestWall);
    const pb = owner.state!.surfaces.find((s) => s.id === wall.id)!.playback;
    const anchor = pb.mode === 'playlist' ? pb.anchorTime : 0;
    return { owner, wallId: wall.id, code: owner.state!.guestWall!.code, anchor };
  }

  it('the playlist video at its time: greetings stop before it, the rest wait (none dropped)', async () => {
    // the timed scene comes 12 s after the start: room for one greeting of 5 s before it
    const { owner, code, anchor } = await greetingShow(12);
    for (let i = 0; i < 4; i++)
      expect(
        (await api('POST', `/api/guest/${code}`, { name: `G${i}`, text: `Hallo ${i}`, consent: true }))
          .status,
      ).toBe(201);
    await owner.wait(
      (m) =>
        m.type === 'snapshot' &&
        (m.state.greetings ?? []).length === 4 &&
        (m.state.greetings ?? []).some((g) => g.slot !== undefined),
    );
    const last = owner.messages.filter((m) => m.type === 'snapshot').at(-1) as Extract<
      ServerMessage,
      { type: 'snapshot' }
    >;
    const gs = last.state.greetings!;
    const start = anchor + 12_000;
    const end = start + 6_000;
    // nothing of the greetings lies on the video
    for (const g of gs.filter((x) => x.slot !== undefined))
      expect(g.slot! + g.dur! <= start - 3000 || g.slot! >= end).toBe(true);
    // the others are still in the queue
    expect(gs.filter((g) => g.slot === undefined).length).toBeGreaterThan(0);
    const pop = last.state.surfaces.find((s) => s.insert?.scene.sceneId === 'greetingPop')?.insert;
    if (pop) expect(pop.endAt).toBeLessThanOrEqual(start - 3000);
    owner.close();
  });

  it('a video played in by hand: the greetings not shown to the end come again after it', async () => {
    const { owner, code, wallId } = await greetingShow(250);
    for (let i = 0; i < 3; i++)
      expect(
        (await api('POST', `/api/guest/${code}`, { name: `G${i}`, text: `Hallo ${i}`, consent: true }))
          .status,
      ).toBe(201);
    await owner.wait(
      (m) =>
        m.type === 'snapshot' && (m.state.greetings ?? []).filter((g) => g.slot !== undefined).length === 3,
    );
    const rev = owner.state!.revision;
    expect(
      (
        await owner.cmd({
          t: 'surface.insert',
          surfaceIds: [wallId],
          themeId: 'winter',
          sceneId: 'cometAcross',
          keep: true,
        })
      ).type,
    ).toBe('ack');
    const after = (await owner.wait(
      (m) =>
        m.type === 'snapshot' &&
        m.state.revision > rev &&
        m.state.surfaces.some((s) => s.insert?.scene.sceneId === 'cometAcross'),
    )) as Extract<ServerMessage, { type: 'snapshot' }>;
    const gs = after.state.greetings!;
    expect(gs).toHaveLength(3);
    // all three were still ahead or on the wall: back in the queue
    expect(gs.every((g) => g.slot === undefined)).toBe(true);
    expect(after.state.surfaces.some((s) => s.insert?.scene.sceneId === 'greetingPop')).toBe(false);
    // stopped by hand: the show goes on, the greetings come
    const rev2 = owner.state!.revision;
    expect((await owner.cmd({ t: 'surface.stopInsert', surfaceIds: [wallId] })).type).toBe('ack');
    await owner.wait(
      (m) =>
        m.type === 'snapshot' &&
        m.state.revision > rev2 &&
        (m.state.greetings ?? []).every((g) => g.slot !== undefined) &&
        m.state.surfaces.some((s) => s.insert?.scene.sceneId === 'greetingPop'),
      8000,
    );
    owner.close();
  });
});
