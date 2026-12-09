/**
 * The guest page of the greeting wall (opened from a QR code / short link, no account): name,
 * greeting and a photo. The people on the photo are cut out right here on the phone; the guest
 * sees a preview exactly as it will appear on the wall and sends it only after agreeing (for
 * everybody on the photo) that it is shown and kept for a video of the evening.
 */
import { useEffect, useRef, useState } from 'react';
import { CARD_GOLD, drawGreetingCard, type CardPhoto } from '@spectrastage/theme-winter/card';
import {
  drawGuestFx,
  FX_LABEL,
  FX_SEC,
  FX_WISH_MAX,
  FX_WISHES,
  GREETING_PRESETS,
  GUEST_FX,
  type GuestFx,
} from '@spectrastage/theme-winter/fx';
import { useT } from './lib/i18n.tsx';
import { cutOutPeople, segmenter } from './lib/greetingPhotos.ts';

type Phase = 'loading' | 'invalid' | 'closed' | 'form' | 'sending' | 'done';

interface Pic {
  /** Original, at most 1600 px (JPEG data URL). */
  jpeg: string;
  aspect: number;
  bmp: ImageBitmap;
  cut: HTMLCanvasElement | null;
  /** Data URL of the cut-out (sent along). */
  cutUrl: string | null;
}

async function loadPicture(f: File): Promise<{ jpeg: string; bmp: ImageBitmap; aspect: number }> {
  const src = await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const k = Math.min(1, 1600 / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k);
  c.height = Math.round(src.height * k);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  src.close();
  const jpeg = c.toDataURL('image/jpeg', 0.86);
  const bmp = await createImageBitmap(c);
  return { jpeg, bmp, aspect: c.width / c.height };
}

function encodeCut(c: HTMLCanvasElement): string {
  const w = c.toDataURL('image/webp', 0.9);
  return w.startsWith('data:image/webp') ? w : c.toDataURL('image/png');
}

export default function GuestPage({ code }: { code: string }) {
  const L = useT();
  const [phase, setPhase] = useState<Phase>('loading');
  const [mode, setMode] = useState<'greet' | 'fx'>('greet');
  const [fx, setFx] = useState<GuestFx>('heart');
  // the wish shown with the effect: one of the ready-made ones or the guest's own
  const [wish, setWish] = useState<string>(FX_WISHES[0]);
  const [ownWish, setOwnWish] = useState(false);
  const [weatherOk, setWeatherOk] = useState(true);
  const [wait, setWait] = useState<number | null>(null);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('guestName') ?? '';
    } catch {
      return '';
    }
  });
  const [text, setText] = useState('');
  const [pic, setPic] = useState<Pic | null>(null);
  const [cutting, setCutting] = useState(false);
  const [whole, setWhole] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // the preview animates in once per photo (typing just redraws it)
  const startRef = useRef(0);

  useEffect(() => {
    void fetch(`/api/guest/${encodeURIComponent(code)}`)
      .then(async (r) => {
        if (!r.ok) return setPhase('invalid');
        const d = (await r.json()) as { open: boolean; weather?: boolean };
        setPhase(d.open ? 'form' : 'closed');
        setWeatherOk(d.weather !== false);
        // get the cut-out ready while the guest is typing
        void segmenter('light');
      })
      .catch(() => setPhase('invalid'));
  }, [code]);

  // the preview: drawn exactly like on the wall
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let raf = 0;
    const start = startRef.current;
    const fxStart = performance.now();
    const draw = () => {
      const w = c.clientWidth;
      const h = Math.round(w * 0.75);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        c.style.height = `${h}px`;
      }
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#02040b');
      bg.addColorStop(1, '#07122a');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      if (mode === 'fx') {
        // the chosen effect from its start, again and again
        const t = ((performance.now() - fxStart) / 1000) % (FX_SEC + 0.6);
        drawGuestFx(g, w, h, fx, name.trim(), wish.trim(), t, FX_SEC, CARD_GOLD);
        raf = requestAnimationFrame(draw);
        return;
      }
      const photo: CardPhoto | null = pic
        ? pic.cut && !whole
          ? { img: pic.cut, aspect: pic.cut.width / pic.cut.height, cut: true }
          : { img: pic.bmp, aspect: pic.aspect, cut: false }
        : null;
      const t = (performance.now() - start) / 1000;
      drawGreetingCard(
        g,
        { x: w * 0.04, y: h * 0.05, w: w * 0.92, h: h * 0.9 },
        { name, text },
        photo,
        CARD_GOLD,
        Math.min(t, 3),
        Infinity,
      );
      if (t < 3) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [pic, whole, name, text, phase, mode, fx, wish, L]);

  const onFile = async (f: File) => {
    setError(null);
    setCutting(true);
    setWhole(false);
    try {
      const p = await loadPicture(f);
      const cut = await cutOutPeople(p.bmp, 'light').catch(() => null);
      startRef.current = performance.now();
      setPic({ ...p, cut, cutUrl: cut ? encodeCut(cut) : null });
    } catch {
      setError(L('This picture could not be read.', 'Dieses Bild konnte nicht gelesen werden.'));
    } finally {
      setCutting(false);
    }
  };

  const post = async (extra: Record<string, unknown>) => {
    setError(null);
    setPhase('sending');
    try {
      localStorage.setItem('guestName', name.trim());
    } catch {
      /* private mode */
    }
    const r = await fetch(`/api/guest/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), ...extra }),
    }).catch(() => null);
    if (r?.ok) {
      const d = (await r.json().catch(() => ({}))) as { wait?: number | null };
      setWait(typeof d.wait === 'number' ? d.wait : null);
      setPhase('done');
      return;
    }
    setPhase('form');
    setError(
      r?.status === 429
        ? L(
            'A lot is going on right now – please try again in a minute.',
            'Gerade ist viel los – bitte in einer Minute nochmal.',
          )
        : r?.status === 403
          ? L('Not possible right now.', 'Gerade nicht möglich.')
          : L('Sending failed – please try again.', 'Senden fehlgeschlagen – bitte nochmal versuchen.'),
    );
  };

  const send = async () => {
    setError(null);
    setPhase('sending');
    const r = await fetch(`/api/guest/${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        text: text.trim(),
        consent: true,
        ...(pic
          ? {
              photo: pic.jpeg,
              aspect: pic.aspect,
              ...(pic.cutUrl && !whole ? { cut: pic.cutUrl } : {}),
              ...(whole ? { whole: true } : {}),
            }
          : {}),
      }),
    }).catch(() => null);
    if (r?.ok) {
      setPhase('done');
      return;
    }
    setPhase('form');
    setError(
      r?.status === 429
        ? L(
            'Too many at once – please try again in a minute.',
            'Gerade zu viele – bitte in einer Minute nochmal.',
          )
        : r?.status === 403
          ? L('Greetings are closed.', 'Grüße sind geschlossen.')
          : L('Sending failed – please try again.', 'Senden fehlgeschlagen – bitte nochmal versuchen.'),
    );
  };

  const again = () => {
    setText('');
    setPic(null);
    setConsent(false);
    setWhole(false);
    setPhase('form');
  };

  const canSend = (text.trim().length > 0 || !!pic) && consent && !cutting && phase === 'form';

  return (
    <main className="guest">
      <h1 className="guest-title">🎄 {L('Your Christmas greeting', 'Dein Weihnachtsgruß')}</h1>
      {phase === 'loading' && <p className="muted">{L('Loading …', 'Lädt …')}</p>}
      {phase === 'invalid' && (
        <p>{L('This link is not valid (any more).', 'Dieser Link ist nicht (mehr) gültig.')}</p>
      )}
      {phase === 'closed' && <p>{L('Greetings are closed right now.', 'Grüße sind gerade geschlossen.')}</p>}
      {phase === 'done' && (
        <div className="stack">
          <p className="guest-done">
            ✨{' '}
            {mode === 'fx'
              ? L(
                  'Thank you! It comes up on the wall – with your name.',
                  'Danke! Es kommt an der Wand – mit deinem Namen.',
                )
              : L(
                  'Thank you! Your greeting appears on the wall in a moment.',
                  'Danke! Dein Gruß erscheint gleich an der Wand.',
                )}
            {wait !== null && wait > 5
              ? ` ${L(`(in about ${Math.ceil(wait / 10) * 10} s)`, `(in etwa ${Math.ceil(wait / 10) * 10} s)`)}`
              : ''}
          </p>
          <button className="btn primary big" onClick={again}>
            {L('Send another one', 'Noch etwas senden')}
          </button>
        </div>
      )}
      {(phase === 'form' || phase === 'sending') && (
        <div className="row" role="group" style={{ marginBottom: '0.8rem' }}>
          <button className={`chip${mode === 'greet' ? ' on' : ''}`} onClick={() => setMode('greet')}>
            ✍️ {L('Greeting', 'Gruß')}
          </button>
          <button className={`chip${mode === 'fx' ? ' on' : ''}`} onClick={() => setMode('fx')}>
            ✨ {L('Just an effect', 'Nur ein Effekt')}
          </button>
        </div>
      )}
      {(phase === 'form' || phase === 'sending') && mode === 'fx' && (
        <div className="stack">
          <label>
            {L('Your name (optional, shown with it)', 'Dein Name (optional, wird dazu angezeigt)')}
            <input
              value={name}
              maxLength={40}
              autoComplete="given-name"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="guest-fx">
            {GUEST_FX.map((k) => (
              <button key={k} className={`chip${fx === k ? ' on' : ''}`} onClick={() => setFx(k)}>
                <span style={{ fontSize: '1.4rem' }}>{FX_LABEL[k].icon}</span>{' '}
                {L(FX_LABEL[k].en, FX_LABEL[k].de)}
              </button>
            ))}
          </div>
          <div className="stack" style={{ gap: '0.4rem' }}>
            <div className="muted small" style={{ fontWeight: 600 }}>
              {L('Your wish', 'Dein Wunsch')}
            </div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {FX_WISHES.map((w) => (
                <button
                  key={w}
                  className={`chip${!ownWish && wish === w ? ' on' : ''}`}
                  onClick={() => {
                    setOwnWish(false);
                    setWish(w);
                  }}
                >
                  {w}
                </button>
              ))}
              <button
                className={`chip${ownWish ? ' on' : ''}`}
                onClick={() => {
                  setOwnWish(true);
                  setWish('');
                }}
              >
                ✏️ {L('Own text', 'Eigener Text')}
              </button>
            </div>
            {ownWish && (
              <input
                value={wish}
                maxLength={FX_WISH_MAX}
                placeholder={L('e.g. Thanks to the best team!', 'z. B. Danke an das beste Team!')}
                onChange={(e) => setWish(e.target.value)}
                autoFocus
              />
            )}
          </div>
          <canvas ref={canvas} className="guest-preview" />
          {error && <p className="safety-note">{error}</p>}
          <button
            className="btn primary big"
            disabled={(!name.trim() && !wish.trim()) || phase === 'sending'}
            onClick={() => void post({ fx, text: wish.trim() })}
          >
            {phase === 'sending' ? L('Sending …', 'Sende …') : `${FX_LABEL[fx].icon} ${L('Send', 'Senden')}`}
          </button>
          {weatherOk && (
            <div className="stack" style={{ marginTop: '0.8rem' }}>
              <div className="muted small" style={{ fontWeight: 600 }}>
                {L(
                  'Or wish something for everyone (changes slowly):',
                  'Oder etwas für alle wünschen (ändert sich langsam):',
                )}
              </div>
              <div className="guest-fx">
                {(
                  [
                    ['snowMore', '❄️', 'More snow', 'Mehr Schnee'],
                    ['snowLess', '☀️', 'Less snow', 'Weniger Schnee'],
                    ['gold', '🟡', 'Gold', 'Gold'],
                    ['silver', '⚪', 'Silver', 'Silber'],
                    ['warm', '🔴', 'Warm white & red', 'Warmweiß & Rot'],
                    ['blue', '🔵', 'Royal blue', 'Königsblau'],
                  ] as const
                ).map(([k, icon, en, de]) => (
                  <button
                    key={k}
                    className="chip"
                    disabled={!name.trim() || phase === 'sending'}
                    onClick={() => void post({ wish: k })}
                  >
                    <span style={{ fontSize: '1.2rem' }}>{icon}</span> {L(en, de)}
                  </button>
                ))}
              </div>
              {!name.trim() && (
                <span className="muted small">
                  {L('Enter your name first.', 'Zuerst deinen Namen eingeben.')}
                </span>
              )}
            </div>
          )}
        </div>
      )}
      {(phase === 'form' || phase === 'sending') && mode === 'greet' && (
        <div className="stack">
          <label>
            {L('Your name (optional)', 'Dein Name (optional)')}
            <input
              value={name}
              maxLength={40}
              autoComplete="given-name"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="stack" style={{ gap: '0.4rem' }}>
            <div className="muted small" style={{ fontWeight: 600 }}>
              {L('Pick a greeting or write your own', 'Gruß auswählen oder selbst schreiben')}
            </div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {GREETING_PRESETS.map((w) => (
                <button key={w} className={`chip${text === w ? ' on' : ''}`} onClick={() => setText(w)}>
                  {w}
                </button>
              ))}
            </div>
          </div>
          <label>
            {L('Your greeting', 'Dein Gruß')}
            <textarea
              value={text}
              maxLength={200}
              rows={3}
              placeholder={L('Merry Christmas to all of you …', 'Frohe Weihnachten euch allen …')}
              onChange={(e) => setText(e.target.value)}
            />
            <span className="muted small">{200 - text.length}</span>
          </label>
          <div className="row">
            <button className="btn" onClick={() => fileRef.current?.click()} disabled={cutting}>
              📷 {pic ? L('Other photo', 'Anderes Foto') : L('Add a photo', 'Foto hinzufügen')}
            </button>
            {pic && (
              <button className="btn ghost" onClick={() => setPic(null)} disabled={cutting}>
                {L('No photo', 'Kein Foto')}
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void onFile(f);
            }}
          />
          {cutting && (
            <p className="muted">{L('Cutting out the people …', 'Personen werden freigestellt …')}</p>
          )}

          <div>
            <div className="muted small" style={{ fontWeight: 600, marginBottom: 4 }}>
              {L('Preview – this is how it appears on the wall', 'Vorschau – so erscheint es an der Wand')}
            </div>
            <canvas ref={canvas} className="guest-preview" />
          </div>
          {pic && pic.cut && (
            <div className="row" role="group">
              <button className={`chip${!whole ? ' on' : ''}`} onClick={() => setWhole(false)}>
                {L('People cut out', 'Personen freigestellt')}
              </button>
              <button className={`chip${whole ? ' on' : ''}`} onClick={() => setWhole(true)}>
                {L('Whole photo', 'Ganzes Foto')}
              </button>
            </div>
          )}
          {pic && !pic.cut && !cutting && (
            <p className="muted small">
              {L(
                'No people found to cut out – the whole photo is shown.',
                'Keine Personen zum Freistellen gefunden – das ganze Foto wird gezeigt.',
              )}
            </p>
          )}
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              {pic
                ? L(
                    'I agree – and so does everybody on the photo – that this greeting is shown at the party and kept for a video of the evening.',
                    'Ich bin einverstanden – und alle Personen auf dem Foto auch –, dass dieser Gruß auf der Feier gezeigt und für ein Erinnerungsvideo gespeichert wird.',
                  )
                : L(
                    'I agree that this greeting is shown at the party and kept for a video of the evening.',
                    'Ich bin einverstanden, dass dieser Gruß auf der Feier gezeigt und für ein Erinnerungsvideo gespeichert wird.',
                  )}
            </span>
          </label>
          {error && <p className="safety-note">{error}</p>}
          <button className="btn primary big" disabled={!canSend} onClick={() => void send()}>
            {phase === 'sending' ? L('Sending …', 'Sende …') : L('Approve & send', 'Freigeben & senden')}
          </button>
        </div>
      )}
    </main>
  );
}
