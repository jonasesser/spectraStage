/**
 * The guest QR code to print: modern styles (round dots, gradient, logo in the middle with the
 * gradient taken from the logo's colours) and an A4 sheet with 20 cut-out cards.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Tr } from '../lib/i18n.tsx';
import { storage } from '../lib/storage.ts';
import {
  cardHtml,
  layoutSize,
  logoColors,
  moduleMm,
  printSheet,
  qrStandaloneSvg,
  SHEET_CSS,
  SHEET_LAYOUTS,
  sheetHtml,
  type SheetLayoutId,
  styleFor,
  type QrStyleId,
} from '../lib/qrCards.ts';
import { useShow, useStore } from './store.ts';

const K_STYLE = 'ss.qr.style';
const K_LOGO = 'ss.qr.logo';
const K_HEAD = 'ss.qr.head';
const K_STEPS = 'ss.qr.steps';
const K_LAYOUT = 'ss.qr.layout';
const STAR = '★';

const STYLE_IDS: QrStyleId[] = ['logo', 'verlauf', 'blau', 'gold', 'hell', 'klassisch'];

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

export function QrCards({ url, L }: { url: string; L: Tr }) {
  const store = useStore();
  const { state } = useShow();
  const logos = (state.brand?.logos ?? []).filter((l) => l.kind !== 'frame');
  // default logo: the package's logo without text (best in a small circle), else the current one
  const preferred =
    logos.find((l) => l.pkg === 'logo-mark')?.id ??
    logos.find((l) => /notext|no-text|nur zeichen|icon|symbol/i.test(`${l.pkg ?? ''} ${l.name}`))?.id ??
    state.brand?.logoId ??
    logos[0]?.id ??
    STAR;
  const saved = storage.get(K_LOGO);
  const [logoId, setLogoId] = useState<string>(
    saved && (saved === STAR || logos.some((l) => l.id === saved)) ? saved : preferred,
  );
  const [style, setStyle] = useState<QrStyleId>((storage.get(K_STYLE) as QrStyleId) || 'logo');
  const [head, setHead] = useState(storage.get(K_HEAD) ?? 'Send your wishes');
  const [steps, setSteps] = useState(storage.get(K_STEPS) ?? 'Scan · Write · See it on the wall');
  const [layout, setLayout] = useState<SheetLayoutId>(
    SHEET_LAYOUTS.some((l) => l.id === storage.get(K_LAYOUT))
      ? (storage.get(K_LAYOUT) as SheetLayoutId)
      : '6',
  );
  const [logo, setLogo] = useState<string | null>(null);
  const [colors, setColors] = useState<string[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // the logos as data URLs (they go into the printed SVG, so no blob: links)
  const logoKey = logos.map((l) => l.id).join(',');
  useEffect(() => {
    let gone = false;
    for (const l of logos) {
      if (thumbs[l.id]) continue;
      void fetch(`/api/brand/logo/${encodeURIComponent(l.id)}`, {
        headers: { authorization: `Bearer ${store.conn.authToken}` },
      })
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => (b ? blobToDataUrl(b) : null))
        .then((d) => {
          if (d && !gone) setThumbs((t) => ({ ...t, [l.id]: d }));
        })
        .catch(() => undefined);
    }
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logoKey, store]);

  useEffect(() => {
    const d = logoId === STAR ? null : (thumbs[logoId] ?? null);
    setLogo(d);
    setColors(null);
    if (d) void logoColors(d).then(setColors, () => setColors(null));
  }, [logoId, thumbs]);

  const effStyle: QrStyleId = style === 'logo' && !logo ? 'verlauf' : style;
  const st = useMemo(() => styleFor(effStyle, colors), [effStyle, colors]);
  const texts = { head: head.trim() || 'Send your wishes', steps: steps.trim() };
  const preview = useMemo(() => cardHtml(url, st, logo, texts), [url, st, logo, texts.head, texts.steps]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (id: QrStyleId) => {
    setStyle(id);
    storage.set(K_STYLE, id);
  };
  const pickLogo = (id: string) => {
    setLogoId(id);
    storage.set(K_LOGO, id);
  };
  const names: Record<QrStyleId, string> = {
    logo: L('Logo colours', 'Logo-Farben'),
    verlauf: L('Blue → gold', 'Blau → Gold'),
    blau: L('Blue', 'Blau'),
    gold: L('Gold on night blue', 'Gold auf Nachtblau'),
    hell: L('Light card', 'Helle Karte'),
    klassisch: L('Classic', 'Klassisch'),
  };
  const downloadSvg = () => {
    const blob = new Blob([qrStandaloneSvg(url, st, logo)], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `qr-${effStyle}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <style>{SHEET_CSS}</style>
      <div className="muted small" style={{ fontWeight: 600 }}>
        {L(
          'QR code to print (never shown on the wall)',
          'QR-Code zum Ausdrucken (erscheint nie an der Wand)',
        )}
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div
          style={{ width: '92mm', height: '108mm', flex: 'none', borderRadius: 8, overflow: 'hidden' }}
          aria-label={L('Preview of one card', 'Vorschau einer Karte')}
        >
          <div
            style={{ transform: 'scale(2)', transformOrigin: '0 0' }}
            dangerouslySetInnerHTML={{ __html: preview }}
          />
        </div>
        <div className="stack" style={{ gap: 10, flex: 1, minWidth: 220 }}>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }}>
              {L('Style', 'Stil')}
            </div>
            <div className="row" role="group" style={{ flexWrap: 'wrap' }}>
              {STYLE_IDS.map((id) => (
                <button
                  key={id}
                  className={`chip${effStyle === id ? ' on' : ''}`}
                  disabled={id === 'logo' && !logo}
                  title={id === 'logo' && !logo ? L('Pick a logo first', 'Erst ein Logo wählen') : undefined}
                  onClick={() => pick(id)}
                >
                  {names[id]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }}>
              {L('In the middle', 'In der Mitte')}
            </div>
            <div className="row" role="group" style={{ flexWrap: 'wrap' }}>
              {logos.map((l) => (
                <button
                  key={l.id}
                  className={`chip${logoId === l.id ? ' on' : ''}`}
                  title={l.name}
                  onClick={() => pickLogo(l.id)}
                  style={{ padding: '4px 8px' }}
                >
                  {thumbs[l.id] ? (
                    <img
                      src={thumbs[l.id]}
                      alt={l.name}
                      style={{ height: 24, maxWidth: 70, objectFit: 'contain' }}
                    />
                  ) : (
                    l.name
                  )}
                </button>
              ))}
              <button className={`chip${logoId === STAR ? ' on' : ''}`} onClick={() => pickLogo(STAR)}>
                ✦ {L('Gold star', 'Goldstern')}
              </button>
            </div>
            {!logos.length && (
              <div className="muted small" style={{ marginTop: 4 }}>
                {L(
                  'Logos come from the show package or the branding above.',
                  'Logos kommen aus dem Show-Paket oder dem Branding oben.',
                )}
              </div>
            )}
            {style === 'logo' && colors && colors.length > 0 && (
              <div className="row small muted" style={{ marginTop: 6, alignItems: 'center', gap: 6 }}>
                {L('Colours from the logo:', 'Farben aus dem Logo:')}
                {colors.map((c) => (
                  <span
                    key={c}
                    title={c}
                    style={{ width: 14, height: 14, borderRadius: 7, background: c, display: 'inline-block' }}
                  />
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }}>
              {L('Cards per A4 sheet', 'Karten pro A4-Bogen')}
            </div>
            <div className="row" role="group" style={{ flexWrap: 'wrap' }}>
              {SHEET_LAYOUTS.map((l) => {
                const z = layoutSize(l.id);
                const cm = (z.qr / 10).toLocaleString(L('en', 'de'), { maximumFractionDigits: 1 });
                return (
                  <button
                    key={l.id}
                    className={`chip${layout === l.id ? ' on' : ''}`}
                    title={L(
                      `${l.cols} × ${l.rows}, card ${Math.round(z.w)} × ${Math.round(z.h)} mm`,
                      `${l.cols} × ${l.rows}, Karte ${Math.round(z.w)} × ${Math.round(z.h)} mm`,
                    )}
                    onClick={() => {
                      setLayout(l.id);
                      storage.set(K_LAYOUT, l.id);
                    }}
                  >
                    {l.id === '1' ? L('1 poster', '1 Plakat') : l.id}{' '}
                    <span className="muted">· QR {cm} cm</span>
                  </button>
                );
              })}
            </div>
          </div>
          <label>
            {L('Heading', 'Überschrift')}
            <input
              value={head}
              maxLength={28}
              onChange={(e) => {
                setHead(e.target.value);
                storage.set(K_HEAD, e.target.value);
              }}
            />
          </label>
          <label>
            {L('Line below the code', 'Zeile unter dem Code')}
            <input
              value={steps}
              maxLength={40}
              onChange={(e) => {
                setSteps(e.target.value);
                storage.set(K_STEPS, e.target.value);
              }}
            />
          </label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn primary"
              onClick={() => void printSheet(sheetHtml(url, st, logo, texts, layout))}
            >
              🖨{' '}
              {layout === '1'
                ? L('Print A4 poster', 'A4-Plakat drucken')
                : L(`Print A4 sheet (${layout} cards)`, `A4-Bogen drucken (${layout} Karten)`)}
            </button>
            <button className="btn ghost" onClick={downloadSvg}>
              ⬇ {L('QR code as SVG', 'QR-Code als SVG')}
            </button>
          </div>
          {moduleMm(url, st) < 0.6 && (
            <div className="small" style={{ color: 'var(--warn, #f5b84a)' }}>
              {L(
                'This address is long, so the dots get small and harder to scan. Enter a short link above (e.g. the page the guest page is embedded in).',
                'Diese Adresse ist lang, dadurch werden die Punkte klein und schwerer lesbar. Trag oben einen Kurzlink ein (z. B. die Seite, in die die Gästeseite eingebettet ist).',
              )}
            </div>
          )}
          <div className="muted small">
            {L(
              'Print at 100 % (“actual size”), not “fit to page”, and switch on background graphics. Cut along the crop marks. Points to: ',
              'Mit 100 % („Tatsächliche Größe“) drucken, nicht „An Seite anpassen“, und Hintergrundgrafiken einschalten. Entlang der Schnittmarken schneiden. Führt zu: ',
            )}
            <strong>{url}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
