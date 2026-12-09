import { useEffect, useState } from 'react';
import { catalog } from '@spectrastage/catalog/manifests';
import { hasPrivateThemes, shownThemes } from '../lib/themes.ts';
import { guestUrl, qrSvg, qrTarget } from '../lib/guestLink.ts';
import { formatCode } from '@spectrastage/shared';
import { useLang, useT, type Tr } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { KEYS, storage } from '../lib/storage.ts';
import { useShow, useStore } from './store.ts';
import { download, Light, pickJsonFile, Sheet, Slider } from './ui.tsx';

export function SettingsView() {
  const L = useT();
  const store = useStore();
  const { state, role, presence, secrets, subjectId } = useShow();
  const { locale, setLocale } = useLang();
  const owner = role === 'owner';
  const [name, setName] = useState(state.name);
  const [showKey, setShowKey] = useState(false);
  const [audit, setAudit] = useState<{ at: number; actor: string; summary: string }[] | null>(null);
  useEffect(() => setName(state.name), [state.name]);

  const theme = catalog.get(state.defaultThemeId) ?? catalog.themes[0]!;

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>{L('Show', 'Show')}</h2>
        <label>
          {L('Name', 'Name')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 60))}
            onBlur={() =>
              name.trim() && name !== state.name && store.send({ t: 'session.rename', name: name.trim() })
            }
          />
        </label>
        <div>
          <div className="muted small" style={{ fontWeight: 600, marginBottom: 4 }}>
            {L('Language', 'Sprache')}
          </div>
          <div className="row">
            <button className={`chip${locale === 'de' ? ' on' : ''}`} onClick={() => setLocale('de')}>
              Deutsch
            </button>
            <button className={`chip${locale === 'en' ? ' on' : ''}`} onClick={() => setLocale('en')}>
              English
            </button>
          </div>
        </div>
        <label>
          {L('Default theme for new surfaces', 'Standard-Thema für neue Flächen')}
          <select
            value={state.defaultThemeId}
            onChange={(e) => store.send({ t: 'session.setDefaultTheme', themeId: e.target.value })}
          >
            {shownThemes().map((t) => (
              <option key={t.id} value={t.id}>
                {t.icon} {L.text(t.name)}
              </option>
            ))}
          </select>
        </label>
      </section>

      {hasPrivateThemes && <PrivateTheme L={L} />}
      <ShowPackage L={L} />
      {(state.unlocked?.length ?? 0) > 0 || state.brand ? <Branding L={L} /> : null}
      {state.unlocked?.includes('winter') || state.guestWall ? <GuestWall L={L} /> : null}

      <section className="panel stack">
        <h2>{L('Sound', 'Ton')}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          {L(
            'Each projector PC plays its own sound through its speakers.',
            'Jeder Beamer-PC spielt den Ton über seine eigenen Lautsprecher.',
          )}
        </p>
        <Slider
          label={L('Master volume', 'Gesamtlautstärke')}
          value={Math.round(state.masterVolume * 100)}
          min={0}
          max={100}
          step={5}
          format={(v) => `${v}%`}
          onChange={(v) => store.send({ t: 'session.setAudio', masterVolume: v / 100 })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={state.muted}
            onChange={(e) => store.send({ t: 'session.setAudio', muted: e.target.checked })}
          />
          {L('Mute everything', 'Alles stumm')}
        </label>
      </section>

      <section className="panel stack">
        <h2>{L('Safety', 'Sicherheit')}</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={state.kidsSafe}
            disabled={!owner}
            onChange={(e) => store.send({ t: 'session.setKidsSafe', on: e.target.checked })}
          />
          {L(
            'Child-safe mode: no flashing, brightness changes are limited',
            'Kindersicherer Modus: kein Flackern, Helligkeitswechsel werden begrenzt',
          )}
        </label>
        {!state.kidsSafe && (
          <p className="safety-note">
            {L(
              'Child-safe mode is off. Fast brightness changes are possible.',
              'Kindersicherer Modus ist aus. Schnelle Helligkeitswechsel sind möglich.',
            )}
          </p>
        )}
        <SafetyChecklist L={L} />
      </section>

      <AmbientSettings L={L} />

      <section className="panel stack">
        <h2>{L('Helpers', 'Helfer')}</h2>
        <div className="list">
          {state.controllers.map((c) => (
            <div key={c.id} className="list-item">
              <Light level={presence.controllers[c.id]?.online ? 'ok' : 'off'} />
              <div className="main">
                <div className="title">
                  {c.name}
                  {c.id === subjectId ? ` (${L('you', 'du')})` : ''}
                </div>
                <div className="muted small">
                  {c.role === 'owner' ? L('Owner', 'Besitzer') : L('Helper', 'Helfer')}
                </div>
              </div>
              {owner && c.role !== 'owner' && (
                <button
                  className="btn small danger"
                  onClick={() => store.send({ t: 'controller.remove', controllerId: c.id })}
                >
                  {L('Remove', 'Entfernen')}
                </button>
              )}
            </div>
          ))}
        </div>
        {owner && (
          <>
            {secrets?.invites.map((i) => (
              <div key={i.code} className="list-item">
                <div className="main">
                  <div className="code-big" style={{ fontSize: '1.6rem' }}>
                    {formatCode(i.code)}
                  </div>
                  <div className="muted small">
                    {L('Invite – valid until', 'Einladung – gültig bis')}{' '}
                    {new Date(i.expiresAt).toLocaleTimeString(locale)} · {location.host}/?invite=
                    {formatCode(i.code)}
                  </div>
                </div>
              </div>
            ))}
            <button
              className="btn"
              onClick={async () => {
                try {
                  await api('POST', '/api/invites', {}, store.token);
                } catch (e) {
                  store.toast((e as Error).message, 'error');
                }
              }}
            >
              {L('Invite a helper', 'Helfer einladen')}
            </button>
            <p className="muted small" style={{ margin: 0 }}>
              {L(
                'Helpers can run the show but cannot approve projectors or delete the show.',
                'Helfer können die Show steuern, aber keine Beamer freigeben und die Show nicht löschen.',
              )}
            </p>
          </>
        )}
      </section>

      {owner && (
        <section className="panel stack">
          <h2>{L('Recovery key', 'Wiederherstellungs-Schlüssel')}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {L(
              'There is no account. This key is the only way to open your show on another phone or after clearing browser data. Keep it private.',
              'Es gibt kein Konto. Dieser Schlüssel ist der einzige Weg, deine Show auf einem anderen Handy oder nach dem Löschen der Browserdaten zu öffnen. Halte ihn geheim.',
            )}
          </p>
          <div className="row">
            <button className="btn" onClick={() => setShowKey(true)}>
              {L('Show key', 'Schlüssel anzeigen')}
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                if (
                  !window.confirm(
                    L(
                      'Create a new key? The old key stops working everywhere.',
                      'Neuen Schlüssel erzeugen? Der alte funktioniert dann nirgends mehr.',
                    ),
                  )
                )
                  return;
                try {
                  const r = await api<{ ownerToken: string }>(
                    'POST',
                    '/api/sessions/rotate-owner',
                    {},
                    store.token,
                  );
                  storage.set(KEYS.controllerToken, r.ownerToken);
                  storage.set('ss.controller.showRecovery', '1');
                  location.reload();
                } catch (e) {
                  store.toast((e as Error).message, 'error');
                }
              }}
            >
              {L('Replace key', 'Schlüssel ersetzen')}
            </button>
          </div>
          {showKey && <RecoveryKeySheet onClose={() => setShowKey(false)} />}
        </section>
      )}

      <section className="panel stack">
        <h2>{L('Backup', 'Sicherung')}</h2>
        <div className="row">
          <button
            className="btn"
            onClick={async () => {
              try {
                const data = await api('GET', '/api/sessions/export', undefined, store.token);
                download(`spectrastage-${state.name.replace(/[^\w-]+/g, '_')}.json`, data);
              } catch (e) {
                store.toast((e as Error).message, 'error');
              }
            }}
          >
            {L('Export show', 'Show exportieren')}
          </button>
          {owner && (
            <button
              className="btn"
              onClick={async () => {
                try {
                  const data = await pickJsonFile();
                  if (
                    !window.confirm(
                      L(
                        'Replace surfaces, calibrations and playlists with the file?',
                        'Flächen, Kalibrierungen und Playlists durch die Datei ersetzen?',
                      ),
                    )
                  )
                    return;
                  await api('POST', '/api/sessions/import', data, store.token);
                  store.toast(L('Show imported', 'Show importiert'));
                } catch (e) {
                  store.toast((e as Error).message, 'error');
                }
              }}
            >
              {L('Import show', 'Show importieren')}
            </button>
          )}
          <button
            className="btn ghost"
            onClick={async () => {
              const r = await api<{ entries: { at: number; actor: string; summary: string }[] }>(
                'GET',
                '/api/sessions/audit',
                undefined,
                store.token,
              ).catch(() => null);
              setAudit(r?.entries ?? []);
            }}
          >
            {L('Activity log', 'Protokoll')}
          </button>
        </div>
        {audit && (
          <Sheet title={L('Activity log', 'Protokoll')} onClose={() => setAudit(null)}>
            <div className="list">
              {audit.map((a, i) => (
                <div key={i} className="small">
                  <span className="muted num">{new Date(a.at).toLocaleTimeString(locale)}</span> ·{' '}
                  <b>{a.actor}</b>: {a.summary}
                </div>
              ))}
              {audit.length === 0 && <p className="muted">–</p>}
            </div>
          </Sheet>
        )}
      </section>

      <section className="panel stack">
        <h2>{L('This phone', 'Dieses Handy')}</h2>
        <button
          className="btn"
          onClick={() => {
            if (
              !window.confirm(
                L(
                  'Leave the show on this phone? Without the recovery key you cannot come back.',
                  'Show auf diesem Handy verlassen? Ohne Schlüssel kommst du nicht zurück.',
                ),
              )
            )
              return;
            storage.remove(KEYS.controllerToken);
            location.href = '/';
          }}
        >
          {L('Leave show on this phone', 'Show auf diesem Handy verlassen')}
        </button>
        {owner && (
          <button
            className="btn danger"
            onClick={async () => {
              if (
                !window.confirm(
                  L(
                    `Delete “${state.name}” for good? All projectors are disconnected.`,
                    `„${state.name}“ endgültig löschen? Alle Beamer werden getrennt.`,
                  ),
                )
              )
                return;
              try {
                await api('DELETE', '/api/sessions/current', undefined, store.token);
                storage.remove(KEYS.controllerToken);
                location.href = '/';
              } catch (e) {
                store.toast((e as Error).message, 'error');
              }
            }}
          >
            {L('Delete show', 'Show löschen')}
          </button>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          SpectraStage 1.0 · {L('Theme', 'Thema')}: {L.text(theme.name)}
        </p>
      </section>
    </div>
  );
}

export function RecoveryKeySheet({ onClose }: { onClose: () => void }) {
  const L = useT();
  const store = useStore();
  const key = store.token;
  const [copied, setCopied] = useState(false);
  return (
    <Sheet title={L('Your recovery key', 'Dein Wiederherstellungs-Schlüssel')} onClose={onClose}>
      <div className="stack">
        <p>
          {L(
            'Save this key somewhere safe (password manager, photo, paper). With it you can control your show from any phone.',
            'Speichere diesen Schlüssel sicher (Passwort-Manager, Foto, Zettel). Damit steuerst du deine Show von jedem Handy aus.',
          )}
        </p>
        <code
          style={{
            wordBreak: 'break-all',
            background: 'var(--night-deep)',
            padding: '0.75rem',
            borderRadius: 8,
            fontSize: '1rem',
            userSelect: 'all',
          }}
        >
          {key}
        </code>
        <div className="row">
          <button
            className="btn primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(key);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? L('Copied', 'Kopiert') : L('Copy key', 'Schlüssel kopieren')}
          </button>
          <button
            className="btn"
            onClick={() =>
              download('spectrastage-recovery-key.json', {
                format: 'spectrastage-recovery-key',
                recoveryKey: key,
              })
            }
          >
            {L('Save as file', 'Als Datei speichern')}
          </button>
        </div>
        <p className="muted small">
          {L(
            'Never send it to projector PCs – they only need the pairing code.',
            'Nie an Beamer-PCs geben – die brauchen nur den Pairing-Code.',
          )}
        </p>
        <button className="btn" onClick={onClose}>
          {L('Done', 'Erledigt')}
        </button>
      </div>
    </Sheet>
  );
}

function AmbientSettings({ L }: { L: Tr }) {
  const store = useStore();
  const { state } = useShow();
  const actors = shownThemes().flatMap((t) =>
    t.actors.filter((a) => !state.kidsSafe || a.childSafe).map((a) => ({ t, a })),
  );
  const amb = state.ambient;
  const set = (patch: Partial<typeof amb>) =>
    store.send({
      t: 'session.setAmbient',
      ambient: {
        enabled: amb.enabled,
        actors: amb.actors,
        minGapSec: amb.minGapSec,
        maxGapSec: amb.maxGapSec,
        ...patch,
      },
    });
  return (
    <section className="panel stack">
      <h2>{L('Roaming creatures', 'Umherstreifende Kreaturen')}</h2>
      <label className="check">
        <input type="checkbox" checked={amb.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        {L('Send creatures across the stage by themselves', 'Kreaturen von selbst über die Bühne schicken')}
      </label>
      <div className="row">
        {actors.map(({ t, a }) => {
          const on = amb.actors.some((x) => x.themeId === t.id && x.actorId === a.id);
          return (
            <button
              key={`${t.id}/${a.id}`}
              className={`chip${on ? ' on' : ''}`}
              onClick={() =>
                set({
                  actors: on
                    ? amb.actors.filter((x) => !(x.themeId === t.id && x.actorId === a.id))
                    : [...amb.actors, { themeId: t.id, actorId: a.id }],
                })
              }
            >
              {a.icon} {L.text(a.name)}
            </button>
          );
        })}
      </div>
      <Slider
        label={L('About every', 'Etwa alle')}
        value={Math.round((amb.minGapSec + amb.maxGapSec) / 2)}
        min={10}
        max={300}
        step={5}
        format={(v) => `${v} s`}
        onChange={(v) => set({ minGapSec: Math.max(5, Math.round(v * 0.6)), maxGapSec: Math.round(v * 1.4) })}
      />
    </section>
  );
}

function SafetyChecklist({ L }: { L: Tr }) {
  const items = [
    L(
      'No reachable projector lens; children cannot look straight into the beam.',
      'Keine erreichbare Linse; Kinder können nicht direkt in den Strahl schauen.',
    ),
    L(
      'Floor projector from above: nobody can look up into it from the driveway.',
      'Bodenprojektor von oben: Niemand kann von der Einfahrt hinauf in die Linse schauen.',
    ),
    L(
      'No glare for drivers; no light onto the public road or neighbours’ windows.',
      'Keine Blendung für Autofahrer; kein Licht auf die Straße oder in Nachbarfenster.',
    ),
    L(
      'Cables secured, no tripping hazards, weather protection and ventilation.',
      'Kabel gesichert, keine Stolperfallen, Wetterschutz und Belüftung.',
    ),
    L(
      'Every adult knows the physical power switch of each projector.',
      'Alle Erwachsenen kennen den Netzschalter jedes Beamers.',
    ),
    L(
      'Software blackout is not a safety switch: an offline PC cannot receive it.',
      'Software-Blackout ist kein Sicherheitsschalter: Ein Offline-PC empfängt ihn nicht.',
    ),
  ];
  const [done, setDone] = useState<boolean[]>(
    () => storage.getJson<boolean[]>('ss.safety') ?? items.map(() => false),
  );
  return (
    <div className="stack">
      <h3 style={{ margin: 0 }}>{L('Before the show', 'Vor der Show')}</h3>
      {items.map((t, i) => (
        <label key={i} className="check">
          <input
            type="checkbox"
            checked={!!done[i]}
            onChange={(e) => {
              const next = [...done];
              next[i] = e.target.checked;
              setDone(next);
              storage.setJson('ss.safety', next);
            }}
          />
          {t}
        </label>
      ))}
    </div>
  );
}

/**
 * Private themes: unlocked for this show with the fixed code set on the server. The code is
 * never stored in the show; locking again hides the themes.
 */
function PrivateTheme({ L }: { L: Tr }) {
  const store = useStore();
  const { state, role } = useShow();
  const [code, setCode] = useState('');
  const open = (state.unlocked?.length ?? 0) > 0;
  if (role !== 'owner') return null;
  return (
    <section className="panel stack">
      <h2>{L('Private theme', 'Privates Thema')}</h2>
      {open ? (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            {L(
              'Unlocked for this show. Other shows do not see it.',
              'Für diese Show freigeschaltet. Andere Shows sehen es nicht.',
            )}
          </p>
          <button className="btn" onClick={() => store.send({ t: 'theme.lock' })}>
            {L('Lock again', 'Wieder sperren')}
          </button>
        </>
      ) : (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim()) return;
            void store
              .send({ t: 'theme.unlock', code: code.trim() }, (r) =>
                r.code === 'wrong_code'
                  ? L('Wrong code', 'Falscher Code')
                  : r.code === 'rate_limited'
                    ? L(
                        'Too many attempts – wait a few minutes',
                        'Zu viele Versuche – ein paar Minuten warten',
                      )
                    : (r.message ?? 'Error'),
              )
              .then((ok) => ok && setCode(''));
          }}
        >
          <input
            type="password"
            autoComplete="off"
            placeholder={L('Unlock code', 'Freischalt-Code')}
            value={code}
            onChange={(e) => setCode(e.target.value.slice(0, 64))}
            style={{ flex: 1 }}
          />
          <button className="btn primary" type="submit">
            {L('Unlock', 'Freischalten')}
          </button>
        </form>
      )}
    </section>
  );
}

const day = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/**
 * Private branding of this show: texts and a logo for the branded scenes. Stored only for this
 * show on the server and removed automatically on the chosen day (or right away).
 */
function Branding({ L }: { L: Tr }) {
  const store = useStore();
  const { state } = useShow();
  const b = state.brand;
  const [title, setTitle] = useState(b?.title ?? '');
  const [subtitle, setSubtitle] = useState(b?.subtitle ?? '');
  const [footer, setFooter] = useState(b?.footer ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    setTitle(b?.title ?? '');
    setSubtitle(b?.subtitle ?? '');
    setFooter(b?.footer ?? '');
  }, [b?.title, b?.subtitle, b?.footer]);

  const save = (patch: { title?: string; subtitle?: string; footer?: string; until?: number }) =>
    store.send({ t: 'brand.set', ...patch });

  const onLogo = async (f: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type))
      return setMsg(L('Only PNG, JPEG or WebP', 'Nur PNG, JPEG oder WebP'));
    if (f.size > 3 * 1024 * 1024) return setMsg(L('Max. 3 MB', 'Max. 3 MB'));
    const aspect = await new Promise<number>((res) => {
      const img = new Image();
      img.onload = () => res(img.naturalWidth / Math.max(1, img.naturalHeight));
      img.onerror = () => res(1);
      img.src = URL.createObjectURL(f);
    });
    setMsg(L('Uploading …', 'Lade hoch …'));
    const nm = encodeURIComponent(f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Logo');
    const r = await fetch(`/api/brand/logo?aspect=${aspect.toFixed(3)}&name=${nm}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${store.conn.authToken}`, 'content-type': f.type },
      body: f,
    }).catch(() => null);
    setMsg(r?.ok ? null : L('Upload failed', 'Hochladen fehlgeschlagen'));
  };

  return (
    <section className="panel stack">
      <h2>{L('Private branding', 'Eigenes Branding')}</h2>
      <p className="muted small" style={{ margin: 0 }}>
        {L(
          'Texts and logo for the greeting scenes – only in this show, deleted automatically on the day below.',
          'Texte und Logo für die Gruß-Szenen – nur in dieser Show, wird am unten gewählten Tag automatisch gelöscht.',
        )}
      </p>
      <label>
        {L('Headline', 'Überschrift')}
        <input
          value={title}
          maxLength={80}
          placeholder={L('Merry Christmas', 'Frohe Weihnachten')}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title !== (b?.title ?? '') && save({ title })}
        />
      </label>
      <label>
        {L('Second line', 'Zweite Zeile')}
        <input
          value={subtitle}
          maxLength={120}
          placeholder={L('and a successful new year', 'und ein erfolgreiches neues Jahr')}
          onChange={(e) => setSubtitle(e.target.value)}
          onBlur={() => subtitle !== (b?.subtitle ?? '') && save({ subtitle })}
        />
      </label>
      <label>
        {L('Small line (e.g. team or name)', 'Kleine Zeile (z. B. Team oder Name)')}
        <input
          value={footer}
          maxLength={80}
          onChange={(e) => setFooter(e.target.value)}
          onBlur={() => footer !== (b?.footer ?? '') && save({ footer })}
        />
      </label>
      <div className="row" style={{ alignItems: 'center' }}>
        <label className="btn" style={{ cursor: 'pointer' }}>
          {L('Add a logo', 'Logo hinzufügen')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void onLogo(f);
            }}
          />
        </label>
      </div>
      {b?.logos?.some((l) => l.kind === 'frame') && (
        <div>
          <div className="muted small" style={{ fontWeight: 600, marginBottom: 4 }}>
            {L(
              'Overlay over the main wall (always on top)',
              'Einblendung über der Hauptwand (immer obenauf)',
            )}
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {b.logos
              .filter((l) => l.kind === 'frame')
              .map((l) => (
                <button
                  key={l.id}
                  className={`chip${b.frameId === l.id ? ' on' : ''}`}
                  style={{ padding: 6, minHeight: 64, background: '#000' }}
                  onClick={() => store.send({ t: 'brand.useFrame', id: l.id })}
                  title={l.name}
                >
                  <LogoThumb id={l.id} />
                </button>
              ))}
            <button
              className={`chip${!b.frameId ? ' on' : ''}`}
              style={{ minHeight: 64 }}
              onClick={() => store.send({ t: 'brand.useFrame', id: null })}
            >
              {L('None', 'Keine')}
            </button>
          </div>
        </div>
      )}
      {b?.logos?.some((l) => l.kind !== 'frame') && (
        <div>
          <div className="muted small" style={{ fontWeight: 600, marginBottom: 4 }}>
            {L('Logo shown', 'Gezeigtes Logo')}
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {b.logos
              .filter((l) => l.kind !== 'frame')
              .map((l) => (
                <div key={l.id} className="stack" style={{ gap: 4, alignItems: 'center' }}>
                  <button
                    className={`chip${b.logoId === l.id ? ' on' : ''}`}
                    style={{ padding: 6, minHeight: 64 }}
                    onClick={() => store.send({ t: 'brand.useLogo', id: l.id })}
                    title={l.name}
                  >
                    <LogoThumb id={l.id} />
                  </button>
                  <span className="small" style={{ maxWidth: 120, textAlign: 'center' }}>
                    {l.name}{' '}
                    <button
                      className="btn small ghost"
                      title={L('Delete', 'Löschen')}
                      onClick={() =>
                        window.confirm(L('Delete this logo?', 'Dieses Logo löschen?')) &&
                        store.send({ t: 'brand.deleteLogo', id: l.id })
                      }
                    >
                      🗑
                    </button>
                  </span>
                </div>
              ))}
            <button
              className={`chip${!b.logoId ? ' on' : ''}`}
              style={{ minHeight: 64 }}
              onClick={() => store.send({ t: 'brand.useLogo', id: null })}
            >
              {L('No logo', 'Kein Logo')}
            </button>
          </div>
        </div>
      )}
      <p className="muted small" style={{ margin: 0 }}>
        {L(
          'Tip: a white or light logo on a transparent background (PNG) works best on the wall.',
          'Tipp: ein weißes/helles Logo mit transparentem Hintergrund (PNG) wirkt an der Wand am besten.',
        )}
      </p>
      {msg && <p className="safety-note">{msg}</p>}
      <label>
        {L('Delete automatically on', 'Automatisch löschen am')}
        <input
          type="date"
          value={day(b?.until ?? Date.now() + 3 * 86400_000)}
          min={day(Date.now())}
          onChange={(e) => {
            const [y, m, d] = e.target.value.split('-').map(Number);
            if (y && m && d) void save({ until: new Date(y, m - 1, d, 23, 59).getTime() });
          }}
        />
      </label>
      {b && (
        <button
          className="btn danger"
          onClick={() =>
            window.confirm(L('Delete texts and logo now?', 'Texte und Logo jetzt löschen?')) &&
            store.send({ t: 'brand.clear' })
          }
        >
          {L('Delete branding now', 'Branding jetzt löschen')}
        </button>
      )}
    </section>
  );
}

/**
 * Greeting wall: guests send greetings (text + photo) through a link / QR code without an
 * account; they appear on the wall right away and are kept for a video after the party.
 */
function GuestWall({ L }: { L: Tr }) {
  const store = useStore();
  const { state, role } = useShow();
  const gw = state.guestWall;
  const list = [...(state.greetings ?? [])].sort((a, b) => b.at - a.at);
  const [qr, setQr] = useState<string | null>(null);
  const [short, setShort] = useState(gw?.qrUrl ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setShort(gw?.qrUrl ?? ''), [gw?.qrUrl]);
  useEffect(() => {
    if (!gw) return setQr(null);
    void qrSvg(qrTarget(gw)).then(setQr);
  }, [gw]);
  if (!gw)
    return (
      <section className="panel stack">
        <h2>{L('Guest greetings', 'Gäste-Grüße')}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          {L(
            'Guests send a greeting with a photo from their phone (link / QR code, no account). It appears on the wall right away.',
            'Gäste schicken vom Handy einen Gruß mit Foto (Link / QR-Code, ohne Anmeldung). Er erscheint sofort an der Wand.',
          )}
        </p>
        <button className="btn primary" onClick={() => store.send({ t: 'guest.setup', open: true })}>
          {L('Set up guest greetings', 'Gäste-Grüße einrichten')}
        </button>
      </section>
    );
  const url = guestUrl(gw.code);
  const exportZip = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/greetings/export', {
        headers: { authorization: `Bearer ${store.conn.authToken}` },
      });
      if (!r.ok) throw new Error(String(r.status));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob());
      a.download = 'gruesse.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch {
      store.toast(L('Download failed', 'Download fehlgeschlagen'), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel stack">
      <h2>{L('Guest greetings', 'Gäste-Grüße')}</h2>
      <label className="check">
        <input
          type="checkbox"
          checked={gw.open}
          onChange={(e) => store.send({ t: 'guest.setup', open: e.target.checked })}
        />
        {L('Open – guests can send greetings', 'Offen – Gäste können Grüße senden')}
      </label>
      <div>
        <div className="muted small" style={{ fontWeight: 600, marginBottom: 4 }}>
          {L(
            'Guest link (put this into your short link / QR code)',
            'Gäste-Link (diese Adresse beim Kurzlink / QR-Code hinterlegen)',
          )}
        </div>
        <div className="row">
          <input
            readOnly
            value={url}
            style={{ flex: 1, fontSize: '0.8rem' }}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="btn small"
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => store.toast(L('Copied', 'Kopiert')),
                () => undefined,
              )
            }
          >
            {L('Copy', 'Kopieren')}
          </button>
          <a className="btn small ghost" href={url} target="_blank" rel="noreferrer">
            {L('Try it', 'Testen')}
          </a>
        </div>
      </div>
      <label>
        {L(
          'Own short link (optional – the QR code below then uses it)',
          'Eigener Kurzlink (optional – der QR-Code unten nutzt ihn dann)',
        )}
        <input
          value={short}
          placeholder="https://short.cc/…"
          maxLength={200}
          onChange={(e) => setShort(e.target.value)}
          onBlur={() =>
            short.trim() !== (gw.qrUrl ?? '') && store.send({ t: 'guest.setup', qrUrl: short.trim() })
          }
        />
      </label>
      {qr && (
        <div className="row" style={{ alignItems: 'center' }}>
          <img src={qr} alt="QR" style={{ width: 120, height: 120, background: '#fff', borderRadius: 6 }} />
          <span className="muted small">
            {L(
              'QR code to print (never shown on the wall):',
              'QR-Code zum Ausdrucken (erscheint nie an der Wand):',
            )}{' '}
            {qrTarget(gw)}
          </span>
        </div>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={gw.weather !== false}
          onChange={(e) => store.send({ t: 'guest.setup', weather: e.target.checked })}
        />
        {L(
          'Guests may wish for more / less snow and other colours (it glides slowly)',
          'Gäste dürfen mehr / weniger Schnee und andere Farben wünschen (ändert sich langsam)',
        )}
      </label>
      {state.weather && (
        <button className="btn ghost" onClick={() => store.send({ t: 'weather.reset' })}>
          {L('Back to the scenes’ own snow and colours', 'Zurück zu Schnee und Farben der Szenen')}
        </button>
      )}
      <Slider
        label={L('Each greeting shows for', 'Jeder Gruß wird gezeigt für')}
        value={gw.sec}
        min={5}
        max={30}
        step={1}
        format={(v) => `${v} s`}
        onChange={(v) => store.send({ t: 'guest.setup', sec: v })}
      />
      <div className="row" role="group">
        {(
          [
            ['main', L('Appear on the main wall', 'Erscheinen an der Hauptwand')],
            ['walls', L('… on all walls', '… an allen Wänden')],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            className={`chip${gw.where === k ? ' on' : ''}`}
            onClick={() => store.send({ t: 'guest.setup', where: k })}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        {L(
          'New greetings play right away over the running scene, one after another. They are kept (also after the party) until you delete them.',
          'Neue Grüße laufen sofort über der laufenden Szene, einer nach dem anderen. Sie bleiben gespeichert (auch nach der Feier), bis du sie löschst.',
        )}
      </p>
      <div className="row">
        <button className="btn" disabled={busy || !list.length} onClick={() => void exportZip()}>
          ⬇{' '}
          {busy
            ? L('Packing …', 'Packe …')
            : L(
                `Download all (${list.length}) for a video`,
                `Alle (${list.length}) für ein Video herunterladen`,
              )}
        </button>
        <button
          className="btn ghost"
          onClick={() =>
            window.confirm(
              L(
                'New link? The old link and QR code stop working.',
                'Neuer Link? Der alte Link und QR-Code funktionieren dann nicht mehr.',
              ),
            ) && store.send({ t: 'guest.newLink' })
          }
        >
          {L('New link', 'Neuer Link')}
        </button>
      </div>
      {list.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          {list.slice(0, 60).map((g) => (
            <div key={g.id} className="row" style={{ alignItems: 'center', opacity: g.hidden ? 0.5 : 1 }}>
              <span
                className="small"
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {g.photo ? '📷 ' : ''}
                <strong>{g.name || L('Guest', 'Gast')}</strong> {g.text}
              </span>
              <button
                className="btn small ghost"
                title={L('Show again', 'Nochmal zeigen')}
                onClick={() => store.send({ t: 'greeting.replay', id: g.id })}
              >
                ↻
              </button>
              <button
                className="btn small ghost"
                title={g.hidden ? L('Show', 'Zeigen') : L('Hide', 'Ausblenden')}
                onClick={() => store.send({ t: 'greeting.hide', id: g.id, hidden: !g.hidden })}
              >
                {g.hidden ? '👁' : '🙈'}
              </button>
              <button
                className="btn small ghost"
                title={L('Delete', 'Löschen')}
                onClick={() =>
                  window.confirm(L('Delete this greeting?', 'Diesen Gruß löschen?')) &&
                  store.send({ t: 'greeting.delete', id: g.id })
                }
              >
                🗑
              </button>
            </div>
          ))}
          {role === 'owner' && (
            <button
              className="btn danger"
              onClick={() =>
                window.confirm(L('Delete ALL greetings and photos?', 'ALLE Grüße und Fotos löschen?')) &&
                store.send({ t: 'greeting.deleteAll' })
              }
            >
              {L('Delete all greetings', 'Alle Grüße löschen')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Small picture of a logo of the show's branding (loaded with the show's token). */
function LogoThumb({ id }: { id: string }) {
  const store = useStore();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let gone = false;
    void fetch(`/api/brand/logo/${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${store.conn.authToken}` },
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob || gone) return;
        u = URL.createObjectURL(blob);
        setUrl(u);
      });
    return () => {
      gone = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id, store]);
  return url ? (
    <img src={url} alt="" style={{ height: 52, maxWidth: 110, objectFit: 'contain' }} />
  ) : (
    <span style={{ display: 'inline-block', width: 52, height: 52 }} />
  );
}

/**
 * Show package: one ZIP with the private things of a show (logos, videos, texts) – prepared
 * outside the repository and imported here in one go.
 */
function ShowPackage({ L }: { L: Tr }) {
  const store = useStore();
  const { role } = useShow();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (role !== 'owner') return null;
  const onFile = (f: File) => {
    setMsg(null);
    setBusy('0 %');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/package');
    xhr.setRequestHeader('authorization', `Bearer ${store.conn.authToken}`);
    xhr.setRequestHeader('content-type', 'application/zip');
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && setBusy(`${Math.round((e.loaded / e.total) * 100)} %`);
    xhr.onload = () => {
      setBusy(null);
      try {
        const d = JSON.parse(xhr.responseText) as {
          name?: string;
          logos?: number;
          videos?: number;
          skipped?: string[];
          message?: string;
        };
        if (xhr.status >= 300)
          return setMsg(`${L('Import failed', 'Import fehlgeschlagen')}: ${d.message ?? xhr.status}`);
        setMsg(
          `✅ ${d.name ?? ''}: ${d.logos ?? 0} ${L('logos', 'Logos')}, ${d.videos ?? 0} ${L('videos', 'Videos')}` +
            (d.skipped?.length ? ` · ${L('skipped', 'übersprungen')}: ${d.skipped.join(', ')}` : ''),
        );
      } catch {
        setMsg(L('Import failed', 'Import fehlgeschlagen'));
      }
    };
    xhr.onerror = () => {
      setBusy(null);
      setMsg(L('Import failed', 'Import fehlgeschlagen'));
    };
    xhr.send(f);
  };
  return (
    <section className="panel stack">
      <h2>{L('Show package', 'Show-Paket')}</h2>
      <p className="muted small" style={{ margin: 0 }}>
        {L(
          'Imports a prepared package (logos, videos, texts) into this show in one go. A newer package replaces the same items.',
          'Importiert ein vorbereitetes Paket (Logos, Videos, Texte) in einem Rutsch in diese Show. Ein neueres Paket ersetzt dieselben Inhalte.',
        )}
      </p>
      <label className="btn primary" style={{ cursor: busy ? 'wait' : 'pointer' }}>
        {busy
          ? `${L('Uploading', 'Lädt hoch')} ${busy}`
          : L('Import show package (.zip)', 'Show-Paket importieren (.zip)')}
        <input
          type="file"
          accept=".zip,application/zip"
          hidden
          disabled={!!busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onFile(f);
          }}
        />
      </label>
      {msg && (
        <p className="small" style={{ margin: 0 }}>
          {msg}
        </p>
      )}
    </section>
  );
}
