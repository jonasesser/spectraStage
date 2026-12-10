import type { WebSocket } from 'ws';
import {
  planRoomOutputs,
  releaseGhosts,
  applyCommand,
  applyReportedResolution,
  BRAND_DEFAULT_MS,
  CommandError,
  createInitialState,
  createSurface,
  cueLeadMs,
  normalizeCode,
  isValidCode,
  pruneCues,
  surfacesForSides,
  weatherK,
  weatherSnow,
  worldLayout,
  type Command,
  type ControllerSecrets,
  type Playlist,
  type Presence,
  type Profile,
  type RtcData,
  type Role,
  type ServerMessage,
  type SessionState,
  type Telemetry,
  type ThemeCatalog,
  timedOverlayWindows,
} from '@spectrastage/shared';
import type { Store, TokenRow } from './db.ts';
import type { Greeting } from '@spectrastage/shared';

/** All logo files a branding refers to. */
function logoIds(b: SessionState['brand']): string[] {
  if (!b) return [];
  return [...new Set([...(b.logos ?? []).map((l) => l.id), ...(b.logoId ? [b.logoId] : [])])];
}

/** How long a guest effect (heart, firework …) plays (ms) – same as FX_SEC of the winter theme. */
const FX_MS = 8000;
/** Greetings leave the wall this long before a video / scene of the playlist (its fade-in) … */
const GREET_BEFORE_MS = 3000;
/** … and come back this long after it. */
const GREET_AFTER_MS = 1500;
import type { Config } from './config.ts';
import { randomBytes } from 'node:crypto';
import { hashSecret, newCode, newId, newSeed, newToken } from './security.ts';

export interface Client {
  ws: WebSocket;
  role: Role;
  sessionId: string;
  subjectId: string;
  clientId: string;
  alive: boolean;
}

interface LiveSession {
  state: SessionState;
  clients: Set<Client>;
  presence: Presence;
  dedup: Map<string, ServerMessage>;
  cooldowns: Map<string, number>;
  presenceTimer: NodeJS.Timeout | null;
  lastClientAt: number;
}

export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

const DEDUP_SIZE = 500;

export class HubError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class Hub {
  private live = new Map<string, LiveSession>();

  constructor(
    private readonly store: Store,
    private readonly config: Config,
    readonly catalog: ThemeCatalog,
    private readonly log: Logger,
    private readonly now: () => number = () => Date.now(),
  ) {}

  // -------------------------------------------------------------------------
  // Session lifecycle
  // -------------------------------------------------------------------------
  createSession(
    name: string,
    themeId: string | undefined,
    locale: 'de' | 'en' = 'de',
  ): { state: SessionState; ownerToken: string; ownerId: string } {
    if (this.store.countSessions() >= this.config.maxSessions) {
      throw new HubError(503, 'capacity', 'Server has reached its show limit. Please try again later.');
    }
    const theme = (themeId && this.catalog.get(themeId)) || this.catalog.themes[0];
    if (!theme) throw new HubError(500, 'no_theme', 'No themes installed');
    const now = this.now();
    const id = newId();
    const state = createInitialState(id, name, now, theme.id, newSeed());
    const ownerId = newId();
    state.controllers.push({ id: ownerId, name: 'Owner', role: 'owner', joinedAt: now });
    const templateActors = theme.presets[0]?.ambientActors ?? [];
    if (templateActors.length > 0) {
      state.ambient.enabled = true;
      state.ambient.actors = templateActors
        .filter((a) => theme.actors.some((x) => x.id === a && x.childSafe))
        .map((actorId) => ({ themeId: theme.id, actorId }));
    }
    // Starter stage: the preview shows something before any projector is paired.
    const ctx = {
      now,
      actor: { id: ownerId, name: 'Owner', role: 'owner' as const },
      catalog: this.catalog,
      newId,
      newSeed,
    };
    for (const s of theme.starterStage ?? []) createSurface(state, s.name[locale] || s.name.en, s.kind, ctx);
    // The room comes with one planned projector per side (a PC is connected to one of them later).
    planRoomOutputs(state, ctx);
    const ownerToken = newToken();
    this.store.tx(() => {
      this.store.insertSession(state, now);
      this.store.insertToken(hashSecret(ownerToken), id, 'owner', ownerId, now);
      this.issueCode(id, 'pair');
    });
    return { state, ownerToken, ownerId };
  }

  /** Loads a session into memory (or returns the cached one). */
  private load(sessionId: string): LiveSession | null {
    const cached = this.live.get(sessionId);
    if (cached) return cached;
    const state = this.store.loadSession(sessionId);
    if (!state) return null;
    pruneCues(state, this.now());
    const ls: LiveSession = {
      state,
      clients: new Set(),
      presence: { devices: {}, controllers: {} },
      dedup: new Map(),
      cooldowns: new Map(),
      presenceTimer: null,
      lastClientAt: this.now(),
    };
    this.live.set(sessionId, ls);
    this.expireBrand(ls);
    return ls;
  }

  /** Private branding is temporary: past its time it goes, with its logo file. */
  private expireBrand(ls: LiveSession): void {
    const b = ls.state.brand;
    if (!b || b.until > this.now()) return;
    const next = structuredClone(ls.state);
    next.brand = null;
    this.commit(ls, next, 'system', 'branding expired');
    for (const id of logoIds(b)) this.onVideoGone?.(ls.state.id, `l-${id}`);
  }

  // -------------------------------------------------------------------------
  // Greeting wall
  // -------------------------------------------------------------------------

  /** Called when a greeting photo is no longer needed (the files can go). */
  onGreetingGone: ((sessionId: string, id: string) => void) | null = null;

  /** Link, files and queue after a change of the greeting wall or the greetings. */
  private afterGreetings(ls: LiveSession, before: SessionState): void {
    const code = ls.state.guestWall?.code ?? null;
    if (code !== (before.guestWall?.code ?? null))
      this.store.setGuestLink(ls.state.id, code ? hashSecret(code) : null);
    const keep = new Set((ls.state.greetings ?? []).map((g) => g.id));
    for (const g of before.greetings ?? [])
      if (!keep.has(g.id) && g.photo) this.onGreetingGone?.(ls.state.id, g.id);
    this.pumpGreetings(ls);
  }

  /** The show behind a guest link (only while the link is the show's current one). */
  guestSession(code: string): string | null {
    if (typeof code !== 'string' || code.length < 16 || code.length > 64) return null;
    const id = this.store.findGuestLink(hashSecret(code));
    if (!id) return null;
    const ls = this.live.get(id) ?? this.load(id);
    return ls?.state.guestWall?.code === code ? id : null;
  }

  guestWeatherAllowed(sessionId: string): boolean {
    return (this.live.get(sessionId) ?? this.load(sessionId))?.state.guestWall?.weather !== false;
  }

  guestOpen(sessionId: string): boolean {
    return !!(this.live.get(sessionId) ?? this.load(sessionId))?.state.guestWall?.open;
  }

  /** A guest's greeting (the photo file is stored by the caller): queued to be shown right away. */
  addGreeting(
    sessionId: string,
    g: {
      id: string;
      name: string;
      text: string;
      photo: boolean;
      aspect?: number;
      cut?: boolean;
      whole?: boolean;
      fx?: Greeting['fx'];
    },
  ): 'ok' | 'closed' | 'full' | 'busy' {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls?.state.guestWall?.open) return 'closed';
    const all = ls.state.greetings ?? [];
    if (all.length >= 1200 || (!g.fx && all.filter((x) => !x.fx).length >= 600)) return 'full';
    // effects: not when the queue is already long (greetings always get in)
    if (g.fx && this.queueEnd(ls.state) - this.now() > 150_000) return 'busy';
    const next = structuredClone(ls.state);
    next.greetings = [
      ...(next.greetings ?? []),
      {
        id: g.id,
        name: g.name,
        text: g.text,
        at: this.now(),
        photo: g.photo,
        ...(g.aspect ? { aspect: g.aspect } : {}),
        ...(g.cut ? { cut: true } : {}),
        ...(g.whole ? { whole: true } : {}),
        ...(g.fx ? { fx: g.fx } : {}),
      },
    ];
    this.commit(ls, next, 'system', 'greeting');
    this.pumpGreetings(ls);
    return 'ok';
  }

  /**
   * A guest wishes for more / less snow or another colour mood: it glides there (never a jump).
   * One wish at a time (a short pause between wishes), always with the guest's name on the wall.
   */
  guestWeather(
    sessionId: string,
    name: string,
    wish: { snow: 1 | -1 } | { mood: string },
    lang?: 'de' | 'en',
  ): 'ok' | 'closed' | 'off' | 'busy' {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    const gw = ls?.state.guestWall;
    if (!ls || !gw?.open) return 'closed';
    if (gw.weather === false) return 'off';
    const now = this.now();
    const w = ls.state.weather ?? {};
    if (w.note && now - w.note.at < 15_000) return 'busy';
    const next = structuredClone(ls.state);
    const nw = { ...(next.weather ?? {}) };
    if ('snow' in wish) {
      const cur = w.snow ? weatherSnow(w.snow, now) : 1;
      const to = Math.max(0.25, Math.min(1.8, cur + wish.snow * 0.35));
      nw.snow = { from: cur, to, at: now };
      nw.note = {
        name,
        kind: wish.snow > 0 ? 'snowMore' : 'snowLess',
        value: to.toFixed(2),
        at: now,
        ...(lang === 'en' ? { lang } : {}),
      };
    } else {
      // from where the colours are right now (half-way through a change: the nearer one)
      const from = w.mood ? (weatherK(w.mood.at, now) < 0.5 ? w.mood.from : w.mood.to) : '';
      nw.mood = { from, to: wish.mood, at: now };
      nw.note = { name, kind: 'mood', value: wish.mood, at: now, ...(lang === 'en' ? { lang } : {}) };
    }
    next.weather = nw;
    this.commit(ls, next, 'system', 'guest weather');
    return 'ok';
  }

  /** When the last queued greeting / effect ends (show time ms). */
  queueEnd(st: SessionState): number {
    let end = 0;
    for (const g of st.greetings ?? []) if (g.slot !== undefined) end = Math.max(end, g.slot + (g.dur ?? 0));
    const pending = (st.greetings ?? []).filter((g) => g.slot === undefined && !g.hidden);
    const L = (st.guestWall?.sec ?? 12) * 1000;
    return Math.max(end, this.now()) + pending.reduce((n, g) => n + (g.fx ? FX_MS : L), 0);
  }

  /** Seconds until this greeting / effect is shown (null: not queued yet). */
  waitFor(sessionId: string, id: string): number | null {
    const g = this.live.get(sessionId)?.state.greetings?.find((x) => x.id === id);
    return g?.slot === undefined ? null : Math.max(0, Math.round((g.slot - this.now()) / 1000));
  }

  /** A projector PC cut the people out of a greeting photo (stored by the caller). */
  markGreetingCut(sessionId: string, id: string): boolean {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    const g = ls?.state.greetings?.find((x) => x.id === id);
    if (!ls || !g?.photo) return false;
    if (g.cut) return true;
    const next = structuredClone(ls.state);
    next.greetings!.find((x) => x.id === id)!.cut = true;
    this.commit(ls, next, 'system', 'greeting cut out');
    return true;
  }

  greetingExists(sessionId: string, id: string): boolean {
    return !!(this.live.get(sessionId) ?? this.load(sessionId))?.state.greetings?.some((g) => g.id === id);
  }

  greetingsOf(sessionId: string) {
    return (this.live.get(sessionId) ?? this.load(sessionId))?.state.greetings ?? [];
  }

  /**
   * New greetings get their turn: one after another (each `sec` seconds) in a greeting scene laid
   * over the running scene on the main wall (or all walls). The running greeting scene is only
   * made longer, so nothing restarts. While another play-in runs, they wait for it – and they make
   * way for the videos and scenes the playlist lays over the scene at its times: the greetings stop
   * shortly before and go on right after, none is skipped.
   */
  pumpGreetings(ls: LiveSession): void {
    const st = ls.state;
    const gw = st.guestWall;
    if (!gw || st.blackoutAll) return;
    // the greeting scene is part of the winter theme
    if (!this.catalog.get('winter')) return;
    const main = worldLayout(st.surfaces).find((w) => w.role === 'main');
    const targets =
      gw.where === 'walls'
        ? st.surfaces.filter((x) => x.kind === 'wall')
        : st.surfaces.filter((x) => x.id === main?.id);
    if (!targets.length) return;
    const now = this.now();
    const cur = targets[0]!.insert;
    const ours =
      !!cur && cur.keep === true && cur.scene.themeId === 'winter' && cur.scene.sceneId === 'greetingPop';
    if (cur && !ours && now < cur.endAt) return; // another play-in: wait for it
    const running = ours && now < cur!.endAt;
    // the playlist's own videos / scenes over the scene: the greetings make way for them
    const windows = targets
      .flatMap((t) => timedOverlayWindows(t, st.playlists, now, now + 30 * 60_000))
      .sort((a, b) => a.start - b.start);
    const blocked = (a: number, b: number) =>
      windows.find((w) => a < w.end + GREET_AFTER_MS && b > w.start - GREET_BEFORE_MS);
    const pending = (st.greetings ?? []).filter((g) => g.slot === undefined && !g.hidden);
    // greetings already given a time that would run into a video: they wait for it (again from the start)
    const late = running
      ? (st.greetings ?? []).filter(
          (g) =>
            g.slot !== undefined && g.slot + (g.dur ?? 0) > now && blocked(g.slot, g.slot + (g.dur ?? 0)),
        )
      : [];
    if (!pending.length && !late.length) return;
    const next = structuredClone(st);
    let at = running ? cur!.endAt : now + 800;
    if (late.length) {
      const cut = Math.min(...late.map((g) => g.slot!));
      for (const g of next.greetings!)
        if (g.slot !== undefined && g.slot >= cut) {
          delete g.slot;
          delete g.dur;
        }
      at = Math.max(now, cut);
    }
    const L = gw.sec * 1000;
    const first = Math.max(at, now + 800);
    at = first;
    let n = 0;
    for (const g of next.greetings!) {
      if (g.slot !== undefined || g.hidden) continue;
      const d = g.fx ? FX_MS : L;
      if (blocked(at, at + d)) break; // the rest after the video
      g.slot = at;
      g.dur = d;
      at += d;
      n++;
    }
    const end = n ? at : late.length ? Math.max(now, Math.min(...late.map((g) => g.slot!))) : at;
    const seed = newSeed();
    for (const t of next.surfaces.filter((x) => targets.some((y) => y.id === x.id))) {
      if (running && t.insert?.scene.sceneId === 'greetingPop') t.insert.endAt = Math.max(now, end);
      else if (n)
        t.insert = {
          id: `gw${seed.toString(36)}`.slice(0, 40),
          scene: { themeId: 'winter', sceneId: 'greetingPop', params: {} },
          seed,
          startedAt: first,
          endAt: end,
          keep: true,
        };
    }
    if (!n && !late.length) return;
    this.commit(
      ls,
      next,
      'system',
      late.length ? `greetings wait for a video (${late.length})` : `greetings queued (${n})`,
    );
  }

  pumpAllGreetings(): void {
    for (const ls of this.live.values()) this.pumpGreetings(ls);
  }

  /**
   * A show package was unpacked (files stored by the caller): logos, videos and texts go into the
   * show. Items with the same package id replace the earlier ones (their files go).
   */
  applyPackage(
    sessionId: string,
    pkg: {
      brand?: { title?: string; subtitle?: string; footer?: string; until?: number; activeLogo?: string };
      logos: { id: string; pkg: string; name: string; aspect: number; kind?: 'logo' | 'frame' | 'ornament' }[];
      frame?: string;
      videos: { id: string; pkg: string; name: string; sec: number; key?: 'none' | 'green' | 'black' }[];
      playlists?: Playlist[];
      /** Start this running order on all sides right away (the show then plays the package). */
      play?: string;
    },
  ): boolean {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls) return false;
    const now = this.now();
    const next = structuredClone(ls.state);
    const gone: string[] = [];
    // logos
    const b = next.brand ?? { title: '', subtitle: '', logoId: null, until: now + 21 * 86400_000 };
    const newPkgs = new Set(pkg.logos.map((l) => l.pkg));
    const keep = (b.logos ?? []).filter((l) => {
      if (l.pkg && newPkgs.has(l.pkg)) {
        gone.push(`l-${l.id}`);
        return false;
      }
      return true;
    });
    b.logos = [
      ...keep,
      ...pkg.logos.map((l) => ({ id: l.id, name: l.name, aspect: l.aspect, pkg: l.pkg, ...(l.kind ? { kind: l.kind } : {}) })),
    ].slice(-16);
    if (pkg.brand?.title !== undefined) b.title = pkg.brand.title;
    if (pkg.brand?.subtitle !== undefined) b.subtitle = pkg.brand.subtitle;
    if (pkg.brand?.footer !== undefined) b.footer = pkg.brand.footer;
    if (pkg.brand?.until) b.until = Math.min(now + 30 * 86400_000, Math.max(now + 3600_000, pkg.brand.until));
    const plain = pkg.logos.filter((l) => (l.kind ?? 'logo') === 'logo');
    const active =
      plain.find((l) => l.pkg === pkg.brand?.activeLogo) ??
      (b.logoId && b.logos.some((l) => l.id === b.logoId) ? null : plain[0]);
    if (active) {
      b.logoId = active.id;
      b.logoAspect = active.aspect;
    }
    next.brand = b;
    // videos
    const vPkgs = new Set(pkg.videos.map((v) => v.pkg));
    const vids = (next.videos ?? []).filter((v) => {
      if (v.pkg && vPkgs.has(v.pkg)) {
        gone.push(v.id);
        return false;
      }
      return true;
    });
    next.videos = [
      ...vids,
      ...pkg.videos.map((v) => ({
        id: v.id,
        name: v.name,
        at: now,
        sec: v.sec,
        pkg: v.pkg,
        ...(v.key ? { key: v.key } : {}),
      })),
    ].slice(-40);
    // running orders: the one with the same id is replaced (playing sides keep playing it)
    for (const pl of pkg.playlists ?? []) {
      const i = next.playlists.findIndex((p) => p.id === pl.id);
      if (i >= 0) next.playlists[i] = pl;
      else if (next.playlists.length < 100) next.playlists.push(pl);
    }
    const start = pkg.play ? next.playlists.find((p) => p.id === pkg.play && p.items.length > 0) : undefined;
    if (start)
      for (const s of next.surfaces)
        s.playback = {
          mode: 'playlist',
          playlistId: start.id,
          anchorIndex: 0,
          anchorTime: now + 200,
          pausedAt: null,
          seed: newSeed(),
        };
    this.commit(ls, next, 'system', 'show package');
    for (const f of gone) this.onVideoGone?.(sessionId, f);
    return true;
  }

  /** A new logo for the show's private branding (the file is stored by the caller). */
  setLogo(sessionId: string, id: string, aspect: number, name = 'Logo'): boolean {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls) return false;
    const now = this.now();
    const next = structuredClone(ls.state);
    const a = Math.min(20, Math.max(0.05, aspect));
    const b = next.brand ?? { title: '', subtitle: '', logoId: null, until: now + BRAND_DEFAULT_MS };
    const logos = [...(b.logos ?? []), { id, name: name.slice(0, 60) || 'Logo', aspect: a }];
    // at most 24: the oldest go
    const dropped = logos.slice(0, Math.max(0, logos.length - 24));
    next.brand = { ...b, logos: logos.slice(-24), logoId: id, logoAspect: a };
    this.commit(ls, next, 'system', 'logo');
    for (const d of dropped) this.onVideoGone?.(sessionId, `l-${d.id}`);
    return true;
  }

  getState(sessionId: string): SessionState | null {
    return this.load(sessionId)?.state ?? null;
  }

  deleteSession(sessionId: string): void {
    const ls = this.live.get(sessionId);
    if (ls) {
      for (const c of ls.clients) {
        this.send(c, { type: 'error', code: 'session_deleted', message: 'This show was deleted.' });
        c.ws.close(4404, 'session deleted');
      }
      if (ls.presenceTimer) clearTimeout(ls.presenceTimer);
      this.live.delete(sessionId);
    }
    this.store.deleteSession(sessionId);
  }

  resolveToken(token: string): TokenRow | null {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    return this.store.findToken(hashSecret(token));
  }

  rotateOwner(row: TokenRow): string {
    const token = newToken();
    this.store.tx(() => {
      this.store.deleteToken(row.hash);
      this.store.insertToken(hashSecret(token), row.session_id, 'owner', row.subject_id, this.now());
    });
    // Other connections using the old owner token are closed.
    const ls = this.live.get(row.session_id);
    if (ls) {
      for (const c of ls.clients) {
        if (c.subjectId === row.subject_id) {
          this.send(c, { type: 'error', code: 'revoked', message: 'Owner key was rotated.' });
          c.ws.close(4401, 'revoked');
        }
      }
    }
    return token;
  }

  // -------------------------------------------------------------------------
  // Codes
  // -------------------------------------------------------------------------
  issueCode(sessionId: string, kind: 'pair' | 'invite'): { code: string; expiresAt: number } {
    const now = this.now();
    if (kind === 'pair') this.store.deleteCodes(sessionId, 'pair');
    else if (this.store.activeCodes(sessionId, 'invite', now).length >= 5) {
      throw new HubError(429, 'limit', 'Too many open invites');
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      const hash = hashSecret(`${kind}:${code}`);
      if (this.store.findCode(hash)) continue;
      const expiresAt = now + (kind === 'pair' ? this.config.pairingCodeTtlMs : this.config.inviteTtlMs);
      this.store.insertCode({
        hash,
        code,
        session_id: sessionId,
        kind,
        expires_at: expiresAt,
        uses_left: kind === 'pair' ? 50 : 1,
      });
      const ls = this.live.get(sessionId);
      if (ls) this.broadcastSnapshot(ls);
      return { code, expiresAt };
    }
    throw new HubError(500, 'code', 'Could not allocate a code');
  }

  private lookupCode(kind: 'pair' | 'invite', input: string) {
    const code = normalizeCode(input);
    if (!isValidCode(code)) return null;
    const row = this.store.findCode(hashSecret(`${kind}:${code}`));
    if (!row || row.expires_at <= this.now() || row.uses_left <= 0) return null;
    return row;
  }

  /** Device join request. Returns a pending token that grants nothing but waiting for approval. */
  requestPairing(
    codeInput: string,
    deviceName: string,
  ): { pendingToken: string; deviceId: string; sessionName: string } | null {
    const row = this.lookupCode('pair', codeInput);
    if (!row) return null;
    const ls = this.load(row.session_id);
    if (!ls) return null;
    const pending = ls.state.devices.filter((d) => d.status === 'pending').length;
    if (pending >= 10)
      throw new HubError(429, 'too_many_pending', 'Too many pending join requests for this show');
    if (ls.state.devices.length >= this.config.maxDevicesPerSession) {
      throw new HubError(409, 'device_limit', 'This show has reached its device limit');
    }
    const deviceId = newId();
    const token = newToken();
    const now = this.now();
    const next = structuredClone(ls.state);
    next.devices.push({ id: deviceId, name: deviceName, status: 'pending', outputId: null, joinedAt: now });
    next.revision++;
    this.store.tx(() => {
      this.store.decrementCode(row.hash);
      this.store.insertToken(hashSecret(token), row.session_id, 'pending', deviceId, now);
      this.store.saveSession(next, now);
    });
    ls.state = next;
    this.broadcastSnapshot(ls);
    return { pendingToken: token, deviceId, sessionName: ls.state.name };
  }

  /** Co-controller joins with an invite code. */
  redeemInvite(
    codeInput: string,
    name: string,
  ): { token: string; controllerId: string; sessionId: string } | null {
    const row = this.lookupCode('invite', codeInput);
    if (!row) return null;
    const ls = this.load(row.session_id);
    if (!ls) return null;
    if (ls.state.controllers.length >= 16) throw new HubError(409, 'limit', 'Too many controllers');
    const controllerId = newId();
    const token = newToken();
    const now = this.now();
    const next = structuredClone(ls.state);
    next.controllers.push({ id: controllerId, name, role: 'controller', joinedAt: now });
    next.revision++;
    this.store.tx(() => {
      this.store.deleteCode(row.hash);
      this.store.insertToken(hashSecret(token), row.session_id, 'controller', controllerId, now);
      this.store.saveSession(next, now);
    });
    ls.state = next;
    this.broadcastSnapshot(ls);
    return { token, controllerId, sessionId: row.session_id };
  }

  secrets(sessionId: string): ControllerSecrets {
    const now = this.now();
    const pair = this.store.activeCodes(sessionId, 'pair', now)[0];
    return {
      pairingCode: pair?.code ?? null,
      pairingExpiresAt: pair?.expires_at ?? null,
      invites: this.store
        .activeCodes(sessionId, 'invite', now)
        .map((c) => ({ code: c.code, expiresAt: c.expires_at })),
    };
  }

  // -------------------------------------------------------------------------
  // Clients
  // -------------------------------------------------------------------------
  attach(client: Client): boolean {
    const ls = this.load(client.sessionId);
    if (!ls) return false;
    // Device must still exist / controller must still be listed.
    if (client.role === 'device' || client.role === 'pending') {
      const d = ls.state.devices.find((x) => x.id === client.subjectId);
      if (!d) return false;
      if (client.role === 'pending' && d.status === 'approved') {
        ls.clients.add(client);
        this.completeApproval(ls, d.id);
        return true;
      }
    } else if (!ls.state.controllers.some((c) => c.id === client.subjectId)) {
      return false;
    }
    ls.clients.add(client);
    ls.lastClientAt = this.now();
    // Ended cues are never handed to (re)connecting clients.
    pruneCues(ls.state, this.now());
    this.markPresence(ls, client, true);
    if (client.role !== 'pending') this.sendSnapshot(ls, client);
    this.send(client, { type: 'presence', presence: ls.presence });
    this.store.touchSession(ls.state.id, this.now());
    return true;
  }

  detach(client: Client): void {
    const ls = this.live.get(client.sessionId);
    if (!ls) return;
    ls.clients.delete(client);
    ls.lastClientAt = this.now();
    const stillConnected = [...ls.clients].some((c) => c.subjectId === client.subjectId);
    if (!stillConnected) this.markPresence(ls, client, false);
  }

  private markPresence(ls: LiveSession, client: Client, online: boolean): void {
    const now = this.now();
    if (client.role === 'device' || client.role === 'pending') {
      const prev = ls.presence.devices[client.subjectId];
      ls.presence.devices[client.subjectId] = { online, lastSeen: now, telemetry: prev?.telemetry ?? null };
    } else {
      ls.presence.controllers[client.subjectId] = { online, lastSeen: now };
    }
    this.schedulePresence(ls);
  }

  private schedulePresence(ls: LiveSession): void {
    if (ls.presenceTimer) return;
    ls.presenceTimer = setTimeout(() => {
      ls.presenceTimer = null;
      for (const c of ls.clients) {
        if (c.role === 'owner' || c.role === 'controller')
          this.send(c, { type: 'presence', presence: ls.presence });
      }
    }, 500);
  }

  handleTelemetry(client: Client, t: Telemetry): void {
    if (client.role !== 'device') return;
    const ls = this.live.get(client.sessionId);
    if (!ls) return;
    ls.presence.devices[client.subjectId] = { online: true, lastSeen: this.now(), telemetry: t };
    this.schedulePresence(ls);
    const d = ls.state.devices.find((x) => x.id === client.subjectId);
    if (d?.outputId && t.width > 0 && t.height > 0) {
      const next = structuredClone(ls.state);
      if (applyReportedResolution(next, d.outputId, t.width, t.height))
        this.commit(ls, next, 'system', 'resolution reported');
    }
  }

  relayPreview(client: Client, outputId: string, profile: Profile | null, focus?: number): void {
    if (client.role !== 'owner' && client.role !== 'controller') return;
    const ls = this.live.get(client.sessionId);
    if (!ls || !ls.state.outputs.some((o) => o.id === outputId)) return;
    for (const c of ls.clients) {
      if (c.role !== 'device') continue;
      const d = ls.state.devices.find((x) => x.id === c.subjectId);
      if (d?.outputId === outputId) this.send(c, { type: 'preview', outputId, profile, focus });
    }
  }

  /**
   * WebRTC signalling (live camera): a controller talks to a device by its device id, a device
   * answers to the controller's address; nothing leaves the show.
   */
  relayRtc(client: Client, to: string, data: RtcData): void {
    const ls = this.live.get(client.sessionId);
    if (!ls) return;
    const from = `${client.role === 'device' ? 'd' : 'c'}:${client.subjectId}:${client.clientId}`;
    for (const c of ls.clients) {
      if (client.role === 'owner' || client.role === 'controller') {
        if (c.role === 'device' && c.subjectId === to) this.send(c, { type: 'rtc', from, data });
      } else if (client.role === 'device') {
        if ((c.role === 'owner' || c.role === 'controller') && `c:${c.subjectId}:${c.clientId}` === to)
          this.send(c, { type: 'rtc', from, data });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------
  execute(client: Client, cmdId: string, cmd: Command): ServerMessage {
    const ls = this.live.get(client.sessionId);
    if (!ls) return { type: 'nack', id: cmdId, code: 'no_session', message: 'Session not loaded' };
    const cached = ls.dedup.get(cmdId);
    if (cached) return cached;
    const result = this.executeInner(ls, client, cmdId, cmd);
    ls.dedup.set(cmdId, result);
    if (ls.dedup.size > DEDUP_SIZE) ls.dedup.delete(ls.dedup.keys().next().value as string);
    return result;
  }

  private executeInner(ls: LiveSession, client: Client, cmdId: string, cmd: Command): ServerMessage {
    if (client.role !== 'owner' && client.role !== 'controller') {
      return { type: 'nack', id: cmdId, code: 'forbidden', message: 'Not a controller' };
    }
    const controller = ls.state.controllers.find((c) => c.id === client.subjectId);
    if (!controller) return { type: 'nack', id: cmdId, code: 'forbidden', message: 'Unknown controller' };
    const now = this.now();

    if (cmd.t === 'effect.fire') {
      const theme = this.catalog.get(cmd.themeId);
      const eff = theme?.effects.find((e) => e.id === cmd.effectId);
      if (eff) {
        for (const sid of cmd.surfaceIds) {
          const key = `${sid}:${cmd.themeId}:${cmd.effectId}`;
          const last = ls.cooldowns.get(key) ?? 0;
          if (now - last < eff.cooldownMs) {
            return { type: 'nack', id: cmdId, code: 'cooldown', message: 'Effect is cooling down' };
          }
        }
        for (const sid of cmd.surfaceIds) ls.cooldowns.set(`${sid}:${cmd.themeId}:${cmd.effectId}`, now);
      }
    }

    const prevLogos = logoIds(ls.state.brand);

    const rtts = Object.entries(ls.presence.devices)
      .filter(([, p]) => p.online && p.telemetry)
      .map(([, p]) => p.telemetry!.rttMs);
    try {
      const r = applyCommand(ls.state, cmd, {
        now,
        actor: { id: controller.id, name: controller.name, role: controller.role },
        catalog: this.catalog,
        newId,
        newSeed,
        leadMs: cueLeadMs(rtts),
        newSecret: () => randomBytes(18).toString('base64url'),
      });
      if (r.changed) {
        const next = r.state;
        const before = ls.state;
        this.commit(ls, next, controller.name, r.summary);
        this.afterGreetings(ls, before);
        const nowLogos = new Set(logoIds(next.brand));
        for (const id of prevLogos) if (!nowLogos.has(id)) this.onVideoGone?.(ls.state.id, `l-${id}`);
        if (cmd.t === 'video.delete') this.onVideoGone?.(ls.state.id, cmd.id);
        if (cmd.t === 'sound.delete') this.onVideoGone?.(ls.state.id, `s-${cmd.id}`);
        if (cmd.t === 'ghost.delete' || cmd.t === 'ghost.deleteAll')
          this.store.pruneGhosts(
            ls.state.id,
            (ls.state.ghosts ?? []).map((g) => g.id),
          );
      }
      if (r.approvedDevice) this.completeApproval(ls, r.approvedDevice);
      if (r.revokeDevice) this.revokeSubject(ls, r.revokeDevice, 'rejected');
      if (r.revokeController) this.revokeSubject(ls, r.revokeController, 'revoked');
      if (r.identify) {
        const d = ls.state.devices.find((x) => x.id === r.identify!.deviceId);
        for (const c of ls.clients) {
          if (c.subjectId === r.identify.deviceId) {
            this.send(c, {
              type: 'identify',
              deviceId: c.subjectId,
              label: d?.name ?? '',
              until: now + 8000,
            });
          }
        }
      }
      return { type: 'ack', id: cmdId, revision: ls.state.revision };
    } catch (e) {
      if (e instanceof CommandError) return { type: 'nack', id: cmdId, code: e.code, message: e.message };
      this.log.error({ err: e }, 'command failed');
      return { type: 'nack', id: cmdId, code: 'internal', message: 'Internal error' };
    }
  }

  /**
   * A ghost photo from the zombie camera (sent by a projector PC or a phone): stored, listed in
   * the show and – if wanted – released right away from where the person stood (u).
   */
  addGhost(
    sessionId: string,
    mime: string,
    data: Buffer,
    release: boolean,
    u?: number,
    kind?: 'original' | 'filter' | 'ai',
    group?: string,
  ): string | null {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls) return null;
    const id = newId();
    const now = this.now();
    const next = structuredClone(ls.state);
    const list = [
      ...(next.ghosts ?? []),
      { id, at: now, ...(kind ? { kind } : {}), ...(group ? { group } : {}) },
    ];
    // keep the newest 160 pictures (up to three per guest: plain, filter, AI)
    next.ghosts = list.slice(-160);
    if (release) releaseGhosts(next, [id], { now, newId, newSeed } as never, 35, u);
    this.store.insertGhost(id, sessionId, mime, data, now);
    this.commit(ls, next, 'system', 'ghost photo');
    if (list.length > 160)
      this.store.pruneGhosts(
        sessionId,
        next.ghosts.map((g) => g.id),
      );
    return id;
  }

  /** Called when a video was removed from a show (the file can go). */
  onVideoGone: ((sessionId: string, id: string) => void) | null = null;

  /** An uploaded sound recording: listed in the show (the file is stored by the caller). */
  addSound(sessionId: string, id: string, name: string): boolean {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls) return false;
    const next = structuredClone(ls.state);
    const list = [...(next.sounds ?? []), { id, name, at: this.now() }];
    const dropped = list.slice(0, Math.max(0, list.length - 60));
    next.sounds = list.slice(-60);
    this.commit(ls, next, 'system', 'sound');
    for (const d of dropped) this.onVideoGone?.(sessionId, `s-${d.id}`);
    return true;
  }

  /** An uploaded video: listed in the show (the file is stored by the caller). */
  addVideo(sessionId: string, id: string, name: string, sec: number): boolean {
    const ls = this.live.get(sessionId) ?? this.load(sessionId);
    if (!ls) return false;
    const next = structuredClone(ls.state);
    const list = [...(next.videos ?? []), { id, name, at: this.now(), sec }];
    const dropped = list.slice(0, Math.max(0, list.length - 40));
    next.videos = list.slice(-40);
    this.commit(ls, next, 'system', 'video');
    for (const d of dropped) this.onVideoGone?.(sessionId, d.id);
    return true;
  }

  ghostImage(sessionId: string, id: string): { mime: string; data: Buffer } | null {
    return this.store.getGhost(sessionId, id);
  }

  private commit(ls: LiveSession, next: SessionState, actor: string, summary: string): void {
    next.revision = ls.state.revision + 1;
    const now = this.now();
    this.store.tx(() => {
      this.store.saveSession(next, now);
      if (actor !== 'system') this.store.audit(next.id, now, actor, summary);
    });
    if (next.revision % 50 === 0) this.store.pruneAudit(next.id);
    ls.state = next;
    this.broadcastSnapshot(ls);
  }

  /** Issues the device token to a pending client once its device was approved. */
  private completeApproval(ls: LiveSession, deviceId: string): void {
    const pendingClients = [...ls.clients].filter((c) => c.subjectId === deviceId && c.role === 'pending');
    if (pendingClients.length === 0) return; // client will receive token when it reconnects with its pending token
    const token = newToken();
    this.store.tx(() => {
      this.store.deleteTokensForSubject(ls.state.id, deviceId);
      this.store.insertToken(hashSecret(token), ls.state.id, 'device', deviceId, this.now());
    });
    for (const c of pendingClients) {
      this.send(c, { type: 'approved', deviceToken: token, deviceId });
      c.role = 'device';
      this.markPresence(ls, c, true);
      this.sendSnapshot(ls, c);
    }
  }

  /** Re-issues a device token for a pending client that reconnects after approval. */
  upgradePending(row: TokenRow): string | null {
    const ls = this.load(row.session_id);
    const d = ls?.state.devices.find((x) => x.id === row.subject_id);
    if (!d || d.status !== 'approved') return null;
    const token = newToken();
    this.store.tx(() => {
      this.store.deleteTokensForSubject(row.session_id, row.subject_id);
      this.store.insertToken(hashSecret(token), row.session_id, 'device', row.subject_id, this.now());
    });
    return token;
  }

  private revokeSubject(ls: LiveSession, subjectId: string, kind: 'rejected' | 'revoked'): void {
    this.store.deleteTokensForSubject(ls.state.id, subjectId);
    delete ls.presence.devices[subjectId];
    delete ls.presence.controllers[subjectId];
    for (const c of [...ls.clients]) {
      if (c.subjectId !== subjectId) continue;
      if (kind === 'rejected' && c.role === 'pending') this.send(c, { type: 'rejected' });
      else this.send(c, { type: 'error', code: 'revoked', message: 'Access was revoked.' });
      c.ws.close(4401, kind);
      ls.clients.delete(c);
    }
    this.schedulePresence(ls);
  }

  // -------------------------------------------------------------------------
  // Messaging
  // -------------------------------------------------------------------------
  send(client: Client, msg: ServerMessage): void {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg));
  }

  private sendSnapshot(ls: LiveSession, client: Client): void {
    if (client.role === 'pending') return;
    const isController = client.role === 'owner' || client.role === 'controller';
    this.send(client, {
      type: 'snapshot',
      state: ls.state,
      ...(isController ? { secrets: this.secrets(ls.state.id) } : {}),
    });
  }

  broadcastSnapshot(ls: LiveSession): void {
    const secrets = this.secrets(ls.state.id);
    const forController = JSON.stringify({
      type: 'snapshot',
      state: ls.state,
      secrets,
    } satisfies ServerMessage);
    const forDevice = JSON.stringify({ type: 'snapshot', state: ls.state } satisfies ServerMessage);
    for (const c of ls.clients) {
      if (c.ws.readyState !== 1 || c.role === 'pending') continue;
      c.ws.send(c.role === 'device' ? forDevice : forController);
    }
  }

  // -------------------------------------------------------------------------
  // Auto mode: time schedule (presets / boost / blackout at local clock times)
  // -------------------------------------------------------------------------
  scheduleTick(): void {
    const now = this.now();
    for (const ls of this.live.values()) {
      this.expireBrand(ls);
      this.pumpGreetings(ls);
      const sch = ls.state.schedule;
      if (!sch?.enabled || sch.entries.length === 0) continue;
      const today = localClock(now, sch.timezone);
      const yesterday = localClock(now - 86_400_000, sch.timezone);
      if (!today || !yesterday) continue;
      const ctx = {
        now,
        actor: { id: 'schedule', name: 'Zeitplan', role: 'owner' as const },
        catalog: this.catalog,
        newId,
        newSeed,
        leadMs: 300,
      };
      // One-shot play-ins (witch, monster …) fire once at their minute – no catch-up after a restart.
      const nowMin = toMinutes(today.hm);
      const due = sch.entries
        .filter((e) => e.insert && nowMin - toMinutes(e.at) >= 0 && nowMin - toMinutes(e.at) < 3)
        .sort((a, b) => (a.at < b.at ? 1 : -1))[0];
      if (due && sch.lastInserted !== `${today.date}|${due.id}` && !ls.state.blackoutAll) {
        try {
          const theme = this.catalog.get(due.insert!.themeId);
          const scene = theme?.scenes.find((x) => x.id === due.insert!.sceneId);
          if (theme && scene) {
            const to = scene.sides ? surfacesForSides(ls.state.surfaces, scene.sides) : ls.state.surfaces;
            let next = ls.state;
            if (to.length)
              next = applyCommand(
                next,
                {
                  t: 'surface.insert',
                  surfaceIds: to.map((x) => x.id),
                  themeId: theme.id,
                  sceneId: scene.id,
                },
                ctx,
              ).state;
            next = structuredClone(next);
            next.schedule = { ...next.schedule!, lastInserted: `${today.date}|${due.id}` };
            this.commit(ls, next, 'Zeitplan', `${due.at} ${scene.name.de}`);
          }
        } catch (e) {
          this.log.warn({ err: e, session: ls.state.id }, 'schedule insert failed');
          const next = structuredClone(ls.state);
          next.schedule = { ...next.schedule!, lastInserted: `${today.date}|${due.id}` };
          this.commit(ls, next, 'system', 'schedule insert skipped');
        }
      }
      // Show / boost / blackout entries: the latest one that has started is the active one.
      const sorted = sch.entries
        .filter((e) => !e.insert)
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      if (sorted.length === 0) continue;
      let entry = [...sorted].reverse().find((e) => e.at <= today.hm);
      let key: string;
      if (entry) key = `${today.date}|${entry.id}`;
      else {
        // Before the first entry of the day: the last entry of yesterday is still active.
        entry = sorted[sorted.length - 1]!;
        key = `${yesterday.date}|${entry.id}`;
      }
      if (ls.state.schedule?.lastApplied === key) continue;
      try {
        let next = ls.state;
        const parts: string[] = [];
        if (entry.themeId && entry.presetId && this.catalog.get(entry.themeId)) {
          next = applyCommand(
            next,
            { t: 'preset.apply', themeId: entry.themeId, presetId: entry.presetId },
            ctx,
          ).state;
          parts.push(`preset ${entry.presetId}`);
        }
        if (
          entry.playlistId &&
          next.playlists.some((p) => p.id === entry.playlistId) &&
          next.surfaces.length
        ) {
          next = applyCommand(
            next,
            {
              t: 'surface.playPlaylist',
              surfaceIds: next.surfaces.map((x) => x.id),
              playlistId: entry.playlistId,
            },
            ctx,
          ).state;
          parts.push(`playlist ${entry.playlistId}`);
        }
        if (entry.blackout !== null) {
          next = applyCommand(next, { t: 'session.blackoutAll', on: entry.blackout }, ctx).state;
          parts.push(entry.blackout ? 'blackout' : 'resume');
        }
        next = structuredClone(next);
        if (entry.boost !== null) {
          next.boost = entry.boost;
          parts.push(`boost ${Math.round(entry.boost * 100)}%`);
        }
        next.schedule = { ...next.schedule!, lastApplied: key };
        this.commit(ls, next, 'Zeitplan', `${entry.at} ${parts.join(', ')}`);
      } catch (e) {
        this.log.warn({ err: e, session: ls.state.id }, 'schedule entry failed');
        const next = structuredClone(ls.state);
        next.schedule = { ...next.schedule!, lastApplied: key };
        this.commit(ls, next, 'system', 'schedule skipped');
      }
    }
  }

  // -------------------------------------------------------------------------
  // Maintenance
  // -------------------------------------------------------------------------
  sweep(): void {
    const now = this.now();
    for (const [id, ls] of this.live) {
      if (ls.clients.size === 0 && now - ls.lastClientAt > 10 * 60_000) {
        if (ls.presenceTimer) clearTimeout(ls.presenceTimer);
        this.live.delete(id);
      }
    }
    this.store.purgeExpiredCodes(now);
    if (this.config.sessionTtlDays > 0) {
      const n = this.store.deleteInactiveSessions(now - this.config.sessionTtlDays * 86400_000);
      if (n > 0) this.log.info({ n }, 'expired sessions deleted');
    }
  }

  allClients(): Client[] {
    return [...this.live.values()].flatMap((ls) => [...ls.clients]);
  }

  importState(sessionId: string, data: Partial<SessionState>, actor: string): void {
    const ls = this.load(sessionId);
    if (!ls) throw new HubError(404, 'not_found', 'Show not found');
    const next = structuredClone(ls.state);
    if (data.surfaces) next.surfaces = data.surfaces;
    if (data.outputs) {
      // Keep existing output ids so paired devices stay bound; replace profiles by name match.
      for (const imported of data.outputs) {
        const existing = next.outputs.find((o) => o.id === imported.id || o.name === imported.name);
        if (existing) {
          existing.profiles = imported.profiles;
          existing.activeProfileId = imported.activeProfileId;
          existing.failover = imported.failover;
        }
      }
    }
    if (data.playlists) next.playlists = data.playlists;
    if (data.ambient) next.ambient = data.ambient;
    if (typeof data.kidsSafe === 'boolean') next.kidsSafe = data.kidsSafe;
    const theme = data.defaultThemeId ? this.catalog.get(data.defaultThemeId) : undefined;
    if (theme) next.defaultThemeId = theme.id;
    next.cues = [];
    this.commit(ls, next, actor, 'import');
  }

  audit(sessionId: string) {
    return this.store.recentAudit(sessionId);
  }
}

/** Local date (YYYY-MM-DD) and time (HH:MM) in an IANA time zone; null for invalid zones. */
function toMinutes(hm: string): number {
  const [h, m] = hm.split(':');
  return Number(h) * 60 + Number(m);
}

export function localClock(ms: number, timeZone: string): { date: string; hm: string } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return { date: `${get('year')}-${get('month')}-${get('day')}`, hm: `${get('hour')}:${get('minute')}` };
  } catch {
    return null;
  }
}
