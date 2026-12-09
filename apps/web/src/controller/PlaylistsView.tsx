import { useState } from 'react';
import { catalog } from '@spectrastage/catalog/manifests';
import { shownThemes } from '../lib/themes.ts';
import {
  defaultParams,
  sanitizeParams,
  type Playlist,
  type PlaylistItem,
  type SessionState,
} from '@spectrastage/shared';
import { useT, type Tr } from '../lib/i18n.tsx';
import { uuid } from '../lib/storage.ts';
import { useShow, useStore } from './store.ts';
import { kindLabel } from './ui.tsx';
import { overlayCommand, overlayInfo } from './playIn.ts';

export function PlaylistsView() {
  const L = useT();
  const store = useStore();
  const { state } = useShow();
  const [editing, setEditing] = useState<Playlist | null>(null);
  if (editing)
    return <PlaylistEditor initial={editing} state={state} L={L} onClose={() => setEditing(null)} />;
  const theme = catalog.get(state.defaultThemeId) ?? catalog.themes[0]!;
  return (
    <div className="stack">
      <section className="panel">
        <div className="section-title">
          <h2>{L('Playlists', 'Playlists')}</h2>
          <button
            className="btn small primary"
            onClick={() =>
              setEditing({
                id: uuid().slice(0, 16),
                name: L('New playlist', 'Neue Playlist'),
                kind: 'wall',
                loop: true,
                items: [],
              })
            }
          >
            ＋ {L('New', 'Neu')}
          </button>
        </div>
        {state.playlists.length === 0 && (
          <p className="muted">
            {L(
              'No playlists yet. Start from a template below.',
              'Noch keine Playlists. Starte mit einer Vorlage unten.',
            )}
          </p>
        )}
        <div className="list">
          {state.playlists.map((p) => {
            const playingOn = state.surfaces.filter(
              (s) => s.playback.mode === 'playlist' && s.playback.playlistId === p.id,
            );
            return (
              <div key={p.id} className="list-item">
                <div className="main">
                  <div className="title">{p.name}</div>
                  <div className="muted small">
                    {kindLabel(p.kind, L)} · {p.items.length} {L('scenes', 'Szenen')} ·{' '}
                    {Math.round(p.items.reduce((a, b) => a + b.durationSec, 0) / 60)} min
                    {p.loop ? ` · ${L('loop', 'Schleife')}` : ''}
                    {playingOn.length > 0 ? ` · ▶ ${playingOn.map((s) => s.name).join(', ')}` : ''}
                  </div>
                  <OverlayCount playlist={p} state={state} L={L} />
                </div>
                <button className="btn small" onClick={() => setEditing(structuredClone(p))}>
                  {L('Edit', 'Bearbeiten')}
                </button>
                <button
                  className="btn small ghost"
                  onClick={() => store.send({ t: 'playlist.duplicate', playlistId: p.id })}
                  aria-label={L('Duplicate', 'Duplizieren')}
                >
                  ⧉
                </button>
              </div>
            );
          })}
        </div>
      </section>
      <section className="panel">
        <h2>{L('Templates', 'Vorlagen')}</h2>
        <div className="list">
          {shownThemes().flatMap((t) =>
            t.playlistTemplates.map((tpl) => (
              <div key={`${t.id}/${tpl.id}`} className="list-item">
                <span aria-hidden="true">{t.icon}</span>
                <div className="main">
                  <div className="title">{L.text(tpl.name)}</div>
                  <div className="muted small">
                    {kindLabel(tpl.kind, L)} · {tpl.items.length} {L('scenes', 'Szenen')}
                  </div>
                </div>
                <button
                  className="btn small"
                  onClick={() =>
                    store.send({ t: 'playlist.fromTemplate', themeId: t.id, templateId: tpl.id })
                  }
                >
                  {L('Add', 'Hinzufügen')}
                </button>
              </div>
            )),
          )}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          {L('Theme:', 'Thema:')} {L.text(theme.name)}
        </p>
      </section>
    </div>
  );
}

function PlaylistEditor({
  initial,
  state,
  L,
  onClose,
}: {
  initial: Playlist;
  state: SessionState;
  L: Tr;
  onClose: () => void;
}) {
  const store = useStore();
  const [p, setP] = useState<Playlist>(initial);
  const exists = state.playlists.some((x) => x.id === p.id);
  const update = (i: number, patch: Partial<PlaylistItem>) =>
    setP((cur) => ({ ...cur, items: cur.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const move = (i: number, d: number) =>
    setP((cur) => {
      const items = [...cur.items];
      const j = i + d;
      if (j < 0 || j >= items.length) return cur;
      [items[i], items[j]] = [items[j]!, items[i]!];
      return { ...cur, items };
    });
  const addItem = () => {
    const theme = catalog.get(state.defaultThemeId) ?? catalog.themes[0]!;
    const sc = theme.scenes.find((s) => s.kinds.includes(p.kind)) ?? theme.scenes[0]!;
    setP((cur) => ({
      ...cur,
      items: [
        ...cur.items,
        {
          id: uuid().slice(0, 16),
          scene: { themeId: theme.id, sceneId: sc.id, params: defaultParams(sc.params) },
          durationSec: 120,
          transition: { type: 'crossfade', durationMs: 3000 },
          ambient: null,
        },
      ],
    }));
  };
  const save = async () => {
    if (await store.send({ t: 'playlist.save', playlist: { ...p, name: p.name.trim() || 'Playlist' } })) {
      store.toast(L('Playlist saved', 'Playlist gespeichert'));
      onClose();
    }
  };
  return (
    <div className="stack">
      <div className="row between">
        <button className="btn" onClick={onClose}>
          ‹ {L('Back', 'Zurück')}
        </button>
        <button className="btn primary" onClick={save}>
          {L('Save playlist', 'Playlist speichern')}
        </button>
      </div>
      <section className="panel stack">
        <label>
          {L('Name', 'Name')}
          <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value.slice(0, 60) })} />
        </label>
        <div className="row">
          {(['wall', 'floor', 'other'] as const).map((k) => (
            <button
              key={k}
              className={`chip${p.kind === k ? ' on' : ''}`}
              onClick={() => setP({ ...p, kind: k })}
            >
              {kindLabel(k, L)}
            </button>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={p.loop}
              onChange={(e) => setP({ ...p, loop: e.target.checked })}
            />
            {L('Loop', 'Schleife')}
          </label>
        </div>
      </section>
      <OverlayTimeline playlist={p} state={state} L={L} />
      {p.items.map((it, i) => {
        const theme = catalog.get(it.scene.themeId);
        const effects = theme?.effects ?? [];
        const ambientOn = !!it.ambient;
        return (
          <section key={it.id} className="panel stack">
            <div className="row between">
              <h3 style={{ margin: 0 }}>
                {i + 1}. {theme?.scenes.find((s) => s.id === it.scene.sceneId)?.icon}{' '}
                {theme
                  ? L.text(theme.scenes.find((s) => s.id === it.scene.sceneId)?.name ?? { en: '?', de: '?' })
                  : '?'}
                {(it.overlays?.length ?? 0) > 0 && (
                  <span className="ov-badges">
                    {(it.overlays ?? []).map((o, k) => (
                      <span key={k} className="ov-badge" title={overlayInfo(state, o, L.text).name}>
                        {overlayInfo(state, o, L.text).icon} {fmtTime(o.atSec)}
                      </span>
                    ))}
                  </span>
                )}
              </h3>
              <div className="row">
                <button
                  className="btn icon small"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label={L('Move up', 'Nach oben')}
                >
                  ↑
                </button>
                <button
                  className="btn icon small"
                  onClick={() => move(i, 1)}
                  disabled={i === p.items.length - 1}
                  aria-label={L('Move down', 'Nach unten')}
                >
                  ↓
                </button>
                <button
                  className="btn icon small danger"
                  onClick={() => setP({ ...p, items: p.items.filter((_, j) => j !== i) })}
                  aria-label={L('Remove', 'Entfernen')}
                >
                  ✕
                </button>
              </div>
            </div>
            <label>
              {L('Scene', 'Szene')}
              <select
                value={`${it.scene.themeId}/${it.scene.sceneId}`}
                onChange={(e) => {
                  const [tid, sid] = e.target.value.split('/');
                  const sc = catalog.get(tid!)?.scenes.find((s) => s.id === sid);
                  if (sc)
                    update(i, {
                      scene: { themeId: tid!, sceneId: sc.id, params: defaultParams(sc.params) },
                      ambient: tid !== it.scene.themeId ? null : it.ambient,
                    });
                }}
              >
                {shownThemes().map((t) => (
                  <optgroup key={t.id} label={L.text(t.name)}>
                    {t.scenes.map((s) => (
                      <option key={s.id} value={`${t.id}/${s.id}`}>
                        {s.icon} {L.text(s.name)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <div className="row">
              <label className="grow">
                {L('Duration (min)', 'Dauer (Min.)')}
                <input
                  type="number"
                  min={0.1}
                  step={0.5}
                  value={Math.round((it.durationSec / 60) * 10) / 10}
                  onChange={(e) =>
                    update(i, { durationSec: Math.max(5, Math.round(Number(e.target.value) * 60) || 60) })
                  }
                />
              </label>
              <label className="grow">
                {L('Transition', 'Übergang')}
                <select
                  value={it.transition.type}
                  onChange={(e) =>
                    update(i, {
                      transition: {
                        ...it.transition,
                        type: e.target.value as PlaylistItem['transition']['type'],
                      },
                    })
                  }
                >
                  <option value="crossfade">{L('Crossfade', 'Überblenden')}</option>
                  <option value="fadeBlack">{L('Through black', 'Über Schwarz')}</option>
                  <option value="cut">{L('Cut', 'Harter Schnitt')}</option>
                </select>
              </label>
              <label className="grow">
                {L('Fade (s)', 'Blende (s)')}
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.5}
                  value={it.transition.durationMs / 1000}
                  onChange={(e) =>
                    update(i, {
                      transition: {
                        ...it.transition,
                        durationMs: Math.max(0, Math.min(10000, Number(e.target.value) * 1000)),
                      },
                    })
                  }
                />
              </label>
            </div>
            <TimedCues item={it} kidsSafe={state.kidsSafe} L={L} onChange={(cues) => update(i, { cues })} />
            <TimedOverlays item={it} state={state} L={L} onChange={(overlays) => update(i, { overlays })} />
            <label className="check">
              <input
                type="checkbox"
                checked={ambientOn}
                onChange={(e) =>
                  update(i, {
                    ambient: e.target.checked
                      ? {
                          effects: effects
                            .slice(0, 3)
                            .map((x) => ({ themeId: it.scene.themeId, effectId: x.id })),
                          minGapSec: 20,
                          maxGapSec: 45,
                        }
                      : null,
                  })
                }
              />
              {L('Random effects during this scene', 'Zufällige Effekte während dieser Szene')}
            </label>
            {it.ambient && (
              <>
                <div className="row">
                  {effects
                    .filter((e) => !state.kidsSafe || e.childSafe)
                    .map((e) => {
                      const on = it.ambient!.effects.some((x) => x.effectId === e.id);
                      return (
                        <button
                          key={e.id}
                          className={`chip${on ? ' on' : ''}`}
                          onClick={() =>
                            update(i, {
                              ambient: {
                                ...it.ambient!,
                                effects: on
                                  ? it.ambient!.effects.filter((x) => x.effectId !== e.id)
                                  : [...it.ambient!.effects, { themeId: it.scene.themeId, effectId: e.id }],
                              },
                            })
                          }
                        >
                          {e.icon} {L.text(e.name)}
                        </button>
                      );
                    })}
                </div>
                <div className="row">
                  <label className="grow">
                    {L('Every (s) at least', 'Alle (s) mindestens')}
                    <input
                      type="number"
                      min={3}
                      max={600}
                      value={it.ambient.minGapSec}
                      onChange={(e) =>
                        update(i, {
                          ambient: {
                            ...it.ambient!,
                            minGapSec: Math.max(3, Math.min(600, Number(e.target.value) || 20)),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="grow">
                    {L('at most', 'höchstens')}
                    <input
                      type="number"
                      min={3}
                      max={600}
                      value={it.ambient.maxGapSec}
                      onChange={(e) =>
                        update(i, {
                          ambient: {
                            ...it.ambient!,
                            maxGapSec: Math.max(3, Math.min(600, Number(e.target.value) || 45)),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              </>
            )}
          </section>
        );
      })}
      <button className="btn" onClick={addItem}>
        ＋ {L('Add scene', 'Szene hinzufügen')}
      </button>
      {exists && (
        <button
          className="btn danger"
          onClick={async () => {
            if (
              window.confirm(L('Delete this playlist?', 'Diese Playlist löschen?')) &&
              (await store.send({ t: 'playlist.delete', playlistId: p.id }))
            )
              onClose();
          }}
        >
          {L('Delete playlist', 'Playlist löschen')}
        </button>
      )}
    </div>
  );
}

function fmtTime(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
}

function parseTime(v: string): number {
  const m = v.trim().match(/^(\d+)(?::(\d{1,2}))?$/);
  if (!m) return NaN;
  return m[2] !== undefined ? Number(m[1]) * 60 + Number(m[2]) : Number(m[1]);
}

/** Effects at fixed times inside one playlist item, e.g. "Boo! at 0:30". */
function TimedCues({
  item,
  kidsSafe,
  L,
  onChange,
}: {
  item: PlaylistItem;
  kidsSafe: boolean;
  L: Tr;
  onChange: (cues: NonNullable<PlaylistItem['cues']>) => void;
}) {
  const cues = item.cues ?? [];
  const themeEffects = (catalog.get(item.scene.themeId)?.effects ?? []).filter(
    (e) => !kidsSafe || e.childSafe,
  );
  const allEffects = shownThemes().flatMap((t) =>
    t.effects.filter((e) => !kidsSafe || e.childSafe).map((e) => ({ t, e })),
  );
  const set = (i: number, patch: Partial<NonNullable<PlaylistItem['cues']>[number]>) =>
    onChange(cues.map((c, j) => (j === i ? { ...c, ...patch } : c)).sort((a, b) => a.atSec - b.atSec));
  return (
    <div className="stack">
      <div className="muted small" style={{ fontWeight: 600 }}>
        {L('Effects at fixed times', 'Effekte zu festen Zeiten')}
      </div>
      {cues.map((c, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
          <input
            aria-label={L('Time (m:ss)', 'Zeit (m:ss)')}
            defaultValue={fmtTime(c.atSec)}
            style={{ width: 80 }}
            onBlur={(e) => {
              const v = parseTime(e.target.value);
              if (Number.isFinite(v)) set(i, { atSec: Math.min(item.durationSec - 1, Math.max(0, v)) });
              else e.target.value = fmtTime(c.atSec);
            }}
          />
          <select
            className="grow"
            value={`${c.themeId}/${c.effectId}`}
            onChange={(e) => {
              const [themeId, effectId] = e.target.value.split('/');
              set(i, { themeId: themeId!, effectId: effectId! });
            }}
            aria-label={L('Effect', 'Effekt')}
          >
            {allEffects.map(({ t, e }) => (
              <option key={`${t.id}/${e.id}`} value={`${t.id}/${e.id}`}>
                {e.icon} {L.text(e.name)}
              </option>
            ))}
          </select>
          <button
            className="btn icon small danger"
            aria-label={L('Remove', 'Entfernen')}
            onClick={() => onChange(cues.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      <div>
        <button
          className="btn small"
          disabled={themeEffects.length === 0 || cues.length >= 50}
          onClick={() => {
            const last = cues[cues.length - 1]?.atSec ?? 0;
            const at = Math.min(item.durationSec - 1, last + 30);
            onChange([...cues, { atSec: at, themeId: item.scene.themeId, effectId: themeEffects[0]!.id }]);
          }}
        >
          ＋ {L('Effect at a time', 'Effekt zu einer Zeit')}
        </button>
      </div>
    </div>
  );
}

type Overlay = NonNullable<PlaylistItem['overlays']>[number];

/**
 * Videos and scenes "across the room" laid over this item at fixed times – the scene goes on
 * underneath (videos with a green or black background, on the main wall).
 */
function TimedOverlays({
  item,
  state,
  L,
  onChange,
}: {
  item: PlaylistItem;
  state: SessionState;
  L: Tr;
  onChange: (overlays: Overlay[]) => void;
}) {
  const overlays = item.overlays ?? [];
  const player = shownThemes()
    .flatMap((t) => t.scenes.map((x) => ({ t, x })))
    .find(({ x }) => x.params.some((p) => p.type === 'video'));
  const across = shownThemes().flatMap((t) =>
    t.scenes.filter((x) => x.overlay === 'keep' && x.oneShotSec).map((x) => ({ t, x })),
  );
  const videos = player ? (state.videos ?? []) : [];
  type Opt = { value: string; label: string; make: (atSec: number) => Overlay };
  const opts: Opt[] = [
    ...videos.map((v) => ({
      value: `video:${v.id}`,
      label: `🎥 ${v.name}`,
      make: (atSec: number): Overlay => ({
        atSec,
        sec: Math.min(600, v.sec + 0.5),
        scene: {
          themeId: player!.t.id,
          sceneId: player!.x.id,
          params: sanitizeParams(player!.x.params, { video: v.id, key: v.key ?? 'none', sound: false }),
        },
        main: true,
      }),
    })),
    ...across.map(({ t, x }) => ({
      value: `${t.id}/${x.id}`,
      label: `${x.icon} ${L.text(x.name)}`,
      make: (atSec: number): Overlay => ({
        atSec,
        sec: x.oneShotSec ?? 10,
        scene: { themeId: t.id, sceneId: x.id, params: sanitizeParams(x.params, {}) },
      }),
    })),
  ];
  const valueOf = (o: Overlay) =>
    o.main && typeof o.scene.params.video === 'string'
      ? `video:${o.scene.params.video}`
      : `${o.scene.themeId}/${o.scene.sceneId}`;
  const sorted = (list: Overlay[]) => [...list].sort((a, b) => a.atSec - b.atSec);
  if (opts.length === 0 && overlays.length === 0) return null;
  return (
    <div className="stack">
      <div className="muted small" style={{ fontWeight: 600 }}>
        {L('Videos and scenes over it', 'Videos und Szenen darüber')}
      </div>
      {overlays.map((o, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
          <input
            aria-label={L('Time (m:ss)', 'Zeit (m:ss)')}
            defaultValue={fmtTime(o.atSec)}
            style={{ width: 80 }}
            onBlur={(e) => {
              const v = parseTime(e.target.value);
              if (Number.isFinite(v))
                onChange(
                  sorted(
                    overlays.map((x, j) =>
                      j === i ? { ...x, atSec: Math.min(item.durationSec - 1, Math.max(0, v)) } : x,
                    ),
                  ),
                );
              else e.target.value = fmtTime(o.atSec);
            }}
          />
          <select
            className="grow"
            value={valueOf(o)}
            onChange={(e) => {
              const opt = opts.find((x) => x.value === e.target.value);
              if (opt) onChange(overlays.map((x, j) => (j === i ? opt.make(x.atSec) : x)));
            }}
            aria-label={L('Video or scene', 'Video oder Szene')}
          >
            {!opts.some((x) => x.value === valueOf(o)) && (
              <option value={valueOf(o)}>{L('(no longer there)', '(nicht mehr vorhanden)')}</option>
            )}
            {opts.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
          <PlayNow state={state} overlay={o} L={L} />
          <button
            className="btn icon small danger"
            aria-label={L('Remove', 'Entfernen')}
            onClick={() => onChange(overlays.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      <div>
        <button
          className="btn small"
          disabled={opts.length === 0 || overlays.length >= 8}
          onClick={() => {
            const last = overlays[overlays.length - 1];
            const at = Math.min(item.durationSec - 1, last ? last.atSec + last.sec + 10 : 20);
            onChange(sorted([...overlays, opts[0]!.make(at)]));
          }}
        >
          ＋ {L('Video or scene over it', 'Video oder Szene darüber')}
        </button>
      </div>
    </div>
  );
}

/** Plays a video / scene of the playlist right now (to try it out or bring it in by hand). */
function PlayNow({ state, overlay, L }: { state: SessionState; overlay: Overlay; L: Tr }) {
  const store = useStore();
  const cmd = overlayCommand(state, overlay);
  return (
    <button
      className="btn icon small"
      disabled={!cmd}
      aria-label={L('Play now', 'Jetzt abspielen')}
      title={L('Play now', 'Jetzt abspielen')}
      onClick={() => {
        if (cmd) void store.send(cmd).then((ok) => ok && store.toast(L('Playing now', 'Läuft jetzt')));
      }}
    >
      ▶
    </button>
  );
}

/** "🎥 9 videos · ☄️ 15 across the room" for the list of playlists. */
function OverlayCount({ playlist, state, L }: { playlist: Playlist; state: SessionState; L: Tr }) {
  const all = playlist.items.flatMap((it) => it.overlays ?? []);
  if (!all.length) return null;
  const videos = all.filter((o) => overlayInfo(state, o, L.text).video);
  const names = [...new Set(videos.map((o) => overlayInfo(state, o, L.text).name))];
  return (
    <div className="small" style={{ marginTop: '0.2rem', color: 'var(--lantern-hi)' }}>
      {videos.length > 0 && `🎥 ${videos.length} ${L('videos', 'Videos')} (${names.join(', ')})`}
      {videos.length > 0 && all.length > videos.length && ' · '}
      {all.length > videos.length &&
        `☄️ ${all.length - videos.length} ${L('across the room', 'durch den Raum')}`}
    </div>
  );
}

/**
 * Everything the playlist lays over its scenes, in order with its time in the show – each can be
 * played right now. (Changed in the scenes below.)
 */
function OverlayTimeline({ playlist, state, L }: { playlist: Playlist; state: SessionState; L: Tr }) {
  const rows: { at: number; item: number; o: Overlay }[] = [];
  let start = 0;
  playlist.items.forEach((it, i) => {
    for (const o of it.overlays ?? []) rows.push({ at: start + o.atSec, item: i, o });
    start += it.durationSec;
  });
  if (!rows.length) return null;
  return (
    <section className="panel stack">
      <div className="section-title">
        <h2>🎥 {L('Videos and scenes over it', 'Videos und Szenen darüber')}</h2>
        <span className="muted small">
          {L('time in the show · ▶ plays it now', 'Zeit in der Show · ▶ spielt es sofort')}
        </span>
      </div>
      <div className="ov-list">
        {rows.map(({ at, item, o }, k) => {
          const info = overlayInfo(state, o, L.text);
          const it = playlist.items[item]!;
          const sc = catalog.get(it.scene.themeId)?.scenes.find((x) => x.id === it.scene.sceneId);
          return (
            <div key={k} className={`ov-row${info.video ? ' video' : ''}`}>
              <span className="ov-time">{fmtTime(at)}</span>
              <span className="ov-what">
                {info.icon} {info.missing ? L('(no longer there)', '(nicht mehr vorhanden)') : info.name}
                <span className="muted small">
                  {' '}
                  · {item + 1}. {sc?.icon} {sc ? L.text(sc.name) : '?'} +{fmtTime(o.atSec)} ·{' '}
                  {Math.round(o.sec)} s
                </span>
              </span>
              <PlayNow state={state} overlay={o} L={L} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
