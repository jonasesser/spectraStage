import { useEffect, useState } from 'react';
import { catalog } from '@spectrastage/catalog/manifests';
import type { SessionState } from '@spectrastage/shared';
import type { Tr } from '../lib/i18n.tsx';
import { themesInUse } from '../lib/themes.ts';
import { useStore } from './store.ts';
import {
  acrossCommand,
  acrossScenes,
  mainWall,
  runningPlayIn,
  videoCommand,
  videoPlayer,
  type ShowVideo,
} from './playIn.ts';

const KEY_LABEL = {
  none: ['full picture', 'ganzes Bild'],
  green: ['green screen out', 'Greenscreen weg'],
  black: ['black see-through', 'Schwarz durchsichtig'],
} as const;

/**
 * The show's videos (from the show package or uploaded) and the scenes that fly across the room,
 * one tap each: they play right away over the running show, the playlist goes on underneath.
 */
export function ClipsPanel({ state, L }: { state: SessionState; L: Tr }) {
  const store = useStore();
  const [fired, setFired] = useState<string | null>(null);
  const [, tick] = useState(0);
  const now = store.conn.clock.now();
  const running = runningPlayIn(state, now);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, [running?.key, running?.endAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const player = videoPlayer();
  const videos = player ? [...(state.videos ?? [])].sort((a, b) => Number(!a.pkg) - Number(!b.pkg)) : [];
  const across = acrossScenes(themesInUse(state));
  const main = mainWall(state);
  const pending = (state.greetings ?? []).some(
    (g) => !g.hidden && (g.slot === undefined || g.slot + (g.dur ?? 0) > now),
  );

  const play = (key: string, cmd: Parameters<typeof store.send>[0] | null) => {
    if (!cmd) return;
    setFired(key);
    window.setTimeout(() => setFired((v) => (v === key ? null : v)), 600);
    void store.send(cmd);
  };

  const runningName = (() => {
    if (!running) return '';
    if (running.key.startsWith('video:'))
      return (state.videos ?? []).find((v) => `video:${v.id}` === running.key)?.name ?? L('Video', 'Video');
    const [tid, sid] = running.key.split('/');
    const sc = catalog.get(tid!)?.scenes.find((x) => x.id === sid);
    return sc ? `${sc.icon} ${L.text(sc.name)}` : '';
  })();
  const total = running ? Math.max(1, running.endAt - running.startedAt) : 1;
  const left = running ? Math.max(0, running.endAt - now) : 0;

  return (
    <section className="panel clips">
      <div className="section-title">
        <h2>🎬 {L('Videos & across the room', 'Videos & Raum-Effekte')}</h2>
        <span className="muted small">
          {L(
            'One tap plays it now – the show goes on underneath',
            'Ein Tipp spielt es sofort – die Show läuft darunter weiter',
          )}
        </span>
      </div>

      {running && (
        <div className="clip-running" role="status">
          <div className="clip-running-text">
            <strong>▶ {runningName}</strong>
            <span className="muted small">
              {L('still', 'noch')} {Math.ceil(left / 1000)} s
            </span>
          </div>
          <div className="clip-progress" aria-hidden="true">
            <span style={{ width: `${Math.min(100, ((total - left) / total) * 100)}%` }} />
          </div>
          <button
            className="btn small"
            onClick={() => void store.send({ t: 'surface.stopInsert', surfaceIds: running.surfaceIds })}
          >
            ■ {L('Stop', 'Stopp')}
          </button>
        </div>
      )}

      {state.surfaces.length === 0 ? (
        <p className="muted">{L('Connect a projector first.', 'Verbinde zuerst einen Beamer.')}</p>
      ) : (
        <>
          <div className="clip-group">
            <div className="clip-group-head">
              <span>🎥 {L('Videos', 'Videos')}</span>
              <span className="muted small">
                {L('on', 'auf')} {main?.name ?? '–'}
              </span>
            </div>
            {videos.length ? (
              <div className="tiles clip-tiles">
                {videos.map((v: ShowVideo) => {
                  const key = `video:${v.id}`;
                  const on = running?.key === key;
                  return (
                    <button
                      key={v.id}
                      className={`tile clip-tile video${on ? ' active' : ''}${fired === key ? ' fired' : ''}`}
                      onClick={() => play(key, videoCommand(state, v))}
                      title={L('Play now', 'Jetzt abspielen')}
                    >
                      <span className="clip-top">
                        <span className="ti" aria-hidden="true">
                          {on ? '▶' : '🎥'}
                        </span>
                        {v.pkg && <span className="clip-badge">📦 {L('Package', 'Paket')}</span>}
                      </span>
                      <span className="clip-name">{v.name}</span>
                      <span className="clip-meta">
                        {Math.round(v.sec)} s ·{' '}
                        {L(KEY_LABEL[v.key ?? 'none'][0], KEY_LABEL[v.key ?? 'none'][1])}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                {L(
                  'No videos yet: import the show package (More → Show package) or upload one (Scenes → Play in once).',
                  'Noch keine Videos: Show-Paket einspielen (Mehr → Show-Paket) oder eins hochladen (Szenen → Einmalig einspielen).',
                )}
              </p>
            )}
          </div>

          {across.length > 0 && (
            <div className="clip-group">
              <div className="clip-group-head">
                <span>☄️ {L('Across the room', 'Durch den Raum')}</span>
                <span className="muted small">{L('over the running scene', 'über der laufenden Szene')}</span>
              </div>
              <div className="tiles clip-tiles">
                {across.map(({ t, x }) => {
                  const key = `${t.id}/${x.id}`;
                  const on = running?.key === key;
                  return (
                    <button
                      key={key}
                      className={`tile clip-tile scene-tile${on ? ' active' : ''}${fired === key ? ' fired' : ''}`}
                      style={{ background: `linear-gradient(135deg, ${x.colors[0]}, ${x.colors[1]})` }}
                      onClick={() => play(key, acrossCommand(state, t, x))}
                      title={L.text(x.description)}
                    >
                      <span className="ti" aria-hidden="true">
                        {on ? '▶' : x.icon}
                      </span>
                      <span className="clip-name">{L.text(x.name)}</span>
                      <span className="clip-meta">{x.oneShotSec} s</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {state.guestWall?.open && (
            <p className="muted small" style={{ margin: 0 }}>
              💌{' '}
              {pending
                ? L(
                    'Guest greetings pause while it plays and go on right after – none is skipped.',
                    'Gäste-Grüße pausieren solange und laufen direkt danach weiter – keiner geht verloren.',
                  )
                : L(
                    'Guest greetings that arrive meanwhile wait and come right after.',
                    'Gäste-Grüße, die währenddessen kommen, warten und laufen direkt danach.',
                  )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
