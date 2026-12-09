import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
// the Christmas theme's type (served from here, so every projector PC draws the same letters)
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource/cormorant-garamond/700.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import './styles.css';

// canvas text does not load a web font by itself: ask for them right away
if (document.fonts?.load)
  for (const f of [
    '400 20px "Cormorant Garamond"',
    'italic 400 20px "Cormorant Garamond"',
    'italic 500 20px "Cormorant Garamond"',
    'italic 600 20px "Cormorant Garamond"',
    '700 20px "Cormorant Garamond"',
    '500 20px Montserrat',
    '600 20px Montserrat',
    '700 20px Montserrat',
    '800 20px Montserrat',
  ])
    void document.fonts.load(f, 'AäÖüß„“–').catch(() => undefined);
import { LangProvider } from './lib/i18n.tsx';

const DisplayApp = lazy(() => import('./display/DisplayApp.tsx'));
const ControllerApp = lazy(() => import('./controller/ControllerApp.tsx'));
const Landing = lazy(() => import('./Landing.tsx'));
const GuestPage = lazy(() => import('./GuestPage.tsx'));

function route() {
  const p = location.pathname.replace(/\/+$/, '');
  if (p === '/display') return <DisplayApp />;
  if (p === '/c') return <ControllerApp />;
  // greeting wall: guests (no account), the secret is the link itself
  const g = /^\/g\/([A-Za-z0-9_-]{16,64})$/.exec(p);
  if (g) return <GuestPage code={g[1]!} />;
  return <Landing />;
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <Suspense fallback={null}>{route()}</Suspense>
    </LangProvider>
  </StrictMode>,
);
