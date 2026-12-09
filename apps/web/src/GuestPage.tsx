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
  FX_WISHES_EN,
  GREETING_PRESETS,
  GREETING_PRESETS_EN,
  GUEST_FX,
  type GuestFx,
} from '@spectrastage/theme-winter/fx';
import { useLang, useT } from './lib/i18n.tsx';
import { cutOutPeople, segmenter } from './lib/greetingPhotos.ts';

type What = 'photo' | 'text' | GuestFx;
const WHATS: What[] = ['text', 'photo', ...GUEST_FX];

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

/** The guest page is German unless the guest switched it to English (their own choice, kept). */
const GUEST_LANG = 'guestLang';
function guestLang(): 'de' | 'en' {
  try {
    return localStorage.getItem(GUEST_LANG) === 'en' ? 'en' : 'de';
  } catch {
    return 'de';
  }
}

export default function GuestPage({ code }: { code: string }) {
  const L = useT();
  const { locale, setLocale } = useLang();
  useEffect(() => {
    setLocale(guestLang(), false);
  }, [setLocale]);
  const greetPresets: readonly string[] = locale === 'en' ? GREETING_PRESETS_EN : GREETING_PRESETS;
  const wishPresets: readonly string[] = locale === 'en' ? FX_WISHES_EN : FX_WISHES;
  const switchLang = (l: 'de' | 'en') => {
    if (l === locale) return;
    try {
      localStorage.setItem(GUEST_LANG, l);
    } catch {
      /* private mode: only for now */
    }
    // a ready-made text follows the language; an own text stays as written
    const [gFrom, gTo] =
      l === 'en' ? [GREETING_PRESETS, GREETING_PRESETS_EN] : [GREETING_PRESETS_EN, GREETING_PRESETS];
    const [wFrom, wTo] = l === 'en' ? [FX_WISHES, FX_WISHES_EN] : [FX_WISHES_EN, FX_WISHES];
    setText((t) =>
      (gFrom as readonly string[]).includes(t) ? gTo[(gFrom as readonly string[]).indexOf(t)]! : t,
    );
    setWish((w) =>
      (wFrom as readonly string[]).includes(w) ? wTo[(wFrom as readonly string[]).indexOf(w)]! : w,
    );
    setLocale(l, false);
  };
  const langToggle = (
    <div className="guest-lang" role="group" aria-label="Sprache / Language">
      {(['de', 'en'] as const).map((l) => (
        <button
          key={l}
          className={l === locale ? 'on' : ''}
          aria-pressed={l === locale}
          onClick={() => switchLang(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
  const [phase, setPhase] = useState<Phase>('loading');
  // one page: what goes onto the wall – a greeting card (text, photo) or one of the effects
  // what goes onto the wall: a greeting card with or without a photo, or one of the effects
  const [what, setWhat] = useState<What>('text');
  const mode: 'greet' | 'fx' = what === 'photo' || what === 'text' ? 'greet' : 'fx';
  const fx: GuestFx = mode === 'greet' ? 'heart' : (what as GuestFx);
  const choose = (w: What) => {
    setWhat(w);
    if (w !== 'photo') setPic(null);
    setError(null);
  };
  const step = (d: number) => {
    const i = WHATS.indexOf(what);
    choose(WHATS[(i + d + WHATS.length) % WHATS.length]!);
  };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // the short wish shown with an effect (a ready-made one or the guest's own)
  const [wish, setWish] = useState<string>(() => (guestLang() === 'en' ? FX_WISHES_EN : FX_WISHES)[0]);
  const [weatherOk, setWeatherOk] = useState(true);
  const [wait, setWait] = useState<number | null>(null);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('guestName') ?? '';
    } catch {
      return '';
    }
  });
  const [text, setText] = useState<string>(
    () => (guestLang() === 'en' ? GREETING_PRESETS_EN : GREETING_PRESETS)[0],
  );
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
      const h = Math.round(w * 0.5625);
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
        drawGuestFx(g, w, h, fx, name.trim(), wish.trim(), t, FX_SEC, CARD_GOLD, undefined, 1, locale);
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
        { name, text, lang: locale },
        photo,
        CARD_GOLD,
        Math.min(t, 3),
        Infinity,
      );
      if (t < 3) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [pic, whole, name, text, phase, mode, fx, wish, L, locale]);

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
      body: JSON.stringify({ name: name.trim(), lang: locale, ...extra }),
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
        lang: locale,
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
    setText(greetPresets[0]!);
    setPic(null);
    setConsent(false);
    setWhole(false);
    setPhase('form');
  };

  const canSend = (text.trim().length > 0 || !!pic) && consent && !cutting && phase === 'form';

  const label = (w: What) =>
    w === 'photo'
      ? `📷 ${L('Greeting card with photo', 'Grußkarte mit Foto')}`
      : w === 'text'
        ? `💌 ${L('Greeting card without photo', 'Grußkarte ohne Foto')}`
        : `${FX_LABEL[w].icon} ${L(FX_LABEL[w].en, FX_LABEL[w].de)}`;
  const presets = mode === 'greet' ? greetPresets : wishPresets;
  const current = mode === 'greet' ? text : wish;
  const form = phase === 'form' || phase === 'sending';

  return (
    <main className="guest">
      {form && (
        // the stage: always in view at the top, it shows the choice at once – arrows or a swipe
        // go to the next one
        <div
          className="guest-stage"
          onTouchStart={(e) => (swipe.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY })}
          onTouchEnd={(e) => {
            const s0 = swipe.current;
            swipe.current = null;
            if (!s0) return;
            const dx = e.changedTouches[0]!.clientX - s0.x;
            const dy = e.changedTouches[0]!.clientY - s0.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
          }}
        >
          <canvas ref={canvas} className="guest-preview" />
          <button className="guest-nav prev" aria-label={L('Previous', 'Zurück')} onClick={() => step(-1)}>
            ‹
          </button>
          <button className="guest-nav next" aria-label={L('Next', 'Weiter')} onClick={() => step(1)}>
            ›
          </button>
          <span className="guest-stage-label">{label(what)}</span>
          {langToggle}
        </div>
      )}
      {!form && (
        <div className="guest-title-row">
          <h1 className="guest-title">🎄 {L('Your Christmas greeting', 'Dein Weihnachtsgruß')}</h1>
          {langToggle}
        </div>
      )}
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
      {form && (
        <div className="guest-form">
          <label className="guest-field">
            <span>{L('What goes on the wall?', 'Was soll an die Wand?')}</span>
            <select value={what} onChange={(e) => choose(e.target.value as What)}>
              <optgroup label={L('Greeting card', 'Grußkarte')}>
                <option value="text">{label('text')}</option>
                <option value="photo">{label('photo')}</option>
              </optgroup>
              <optgroup label={L('Effect with your name', 'Effekt mit deinem Namen')}>
                {GUEST_FX.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          <label className="guest-field">
            <span>{L('Your name', 'Dein Name')}</span>
            <input
              value={name}
              maxLength={40}
              autoComplete="given-name"
              placeholder={L('First name', 'Vorname')}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="guest-field">
            <span>{mode === 'greet' ? L('Your greeting', 'Dein Gruß') : L('Your wish', 'Dein Wunsch')}</span>
            <select
              value={presets.includes(current) ? current : ''}
              onChange={(e) => {
                const v = e.target.value;
                if (mode === 'greet') setText(v);
                else setWish(v);
              }}
            >
              {!presets.includes(current) && <option value="">✏️ {L('Own text', 'Eigener Text')}</option>}
              {presets.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
              {presets.includes(current) && (
                <option value="">✏️ {L('Write my own …', 'Selbst schreiben …')}</option>
              )}
            </select>
          </label>
          {mode === 'greet' ? (
            <textarea
              value={text}
              maxLength={200}
              rows={2}
              aria-label={L('Your greeting', 'Dein Gruß')}
              placeholder={L('Merry Christmas to all of you …', 'Frohe Weihnachten euch allen …')}
              onChange={(e) => setText(e.target.value)}
            />
          ) : (
            <input
              value={wish}
              maxLength={FX_WISH_MAX}
              aria-label={L('Your wish', 'Dein Wunsch')}
              placeholder={L('e.g. Thanks to the best team!', 'z. B. Danke an das beste Team!')}
              onChange={(e) => setWish(e.target.value)}
            />
          )}

          {what === 'photo' && (
            <>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="btn grow" onClick={() => fileRef.current?.click()} disabled={cutting}>
                  📷{' '}
                  {cutting
                    ? L('Cutting out …', 'Wird freigestellt …')
                    : pic
                      ? L('Other photo', 'Anderes Foto')
                      : L('Take or choose a photo', 'Foto aufnehmen oder wählen')}
                </button>
                {pic && pic.cut && (
                  <button className="btn" onClick={() => setWhole(!whole)} disabled={cutting}>
                    {whole ? L('Cut out', 'Freistellen') : L('Whole photo', 'Ganzes Foto')}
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
              {pic && !pic.cut && !cutting && (
                <p className="muted small" style={{ margin: 0 }}>
                  {L(
                    'No people found to cut out – the whole photo is shown.',
                    'Keine Personen zum Freistellen gefunden – das ganze Foto wird gezeigt.',
                  )}
                </p>
              )}
            </>
          )}

          {mode === 'greet' && (
            <label className="check small">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                {pic
                  ? L(
                      'I agree – and so does everybody on the photo – that this greeting is shown at the party and kept for a video of the evening.',
                      'Ich bin einverstanden – und alle auf dem Foto auch –, dass der Gruß auf der Feier gezeigt und für ein Erinnerungsvideo gespeichert wird.',
                    )
                  : L(
                      'I agree that this greeting is shown at the party and kept for a video of the evening.',
                      'Ich bin einverstanden, dass der Gruß auf der Feier gezeigt und für ein Erinnerungsvideo gespeichert wird.',
                    )}
              </span>
            </label>
          )}
          {error && <p className="safety-note">{error}</p>}
          {mode === 'greet' ? (
            <button className="btn primary big" disabled={!canSend} onClick={() => void send()}>
              {phase === 'sending'
                ? L('Sending …', 'Sende …')
                : `${what === 'photo' ? '📷' : '💌'} ${L('Send to the wall', 'An die Wand senden')}`}
            </button>
          ) : (
            <button
              className="btn primary big"
              disabled={(!name.trim() && !wish.trim()) || phase === 'sending'}
              onClick={() => void post({ fx, text: wish.trim() })}
            >
              {phase === 'sending'
                ? L('Sending …', 'Sende …')
                : `${FX_LABEL[fx].icon} ${L('Send to the wall', 'An die Wand senden')}`}
            </button>
          )}

          {weatherOk && (
            <details className="guest-more">
              <summary>🌨️ {L('Wish something for everyone', 'Etwas für alle wünschen')}</summary>
              <div className="guest-weather">
                {(
                  [
                    ['snowMore', '❄️', 'More snow', 'Mehr Schnee'],
                    ['snowLess', '☀️', 'Less snow', 'Weniger Schnee'],
                    ['gold', '🟡', 'Gold', 'Gold'],
                    ['silver', '⚪', 'Silver', 'Silber'],
                    ['warm', '🔴', 'Warm & red', 'Warm & Rot'],
                    ['blue', '🔵', 'Royal blue', 'Königsblau'],
                  ] as const
                ).map(([k, icon, en, de]) => (
                  <button
                    key={k}
                    className="chip"
                    disabled={!name.trim() || phase === 'sending'}
                    onClick={() => void post({ wish: k })}
                  >
                    {icon} {L(en, de)}
                  </button>
                ))}
              </div>
              {!name.trim() && (
                <span className="muted small">
                  {L('Enter your name first.', 'Zuerst deinen Namen eingeben.')}
                </span>
              )}
            </details>
          )}
        </div>
      )}
    </main>
  );
}
