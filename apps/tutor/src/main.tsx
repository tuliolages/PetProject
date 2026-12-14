import { MedplumClient } from '@medplum/core';
import { MedplumProvider } from '@medplum/react-hooks';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme, watchSystemTheme } from './theme';
import { App } from './App';
import './styles.css';

// App and API share one origin: the app server proxies /fhir, /auth and /oauth2 to Medplum.
const medplum = new MedplumClient({ baseUrl: `${window.location.origin}/`, cacheTime: 10_000 });

// Before the first render, so a dark theme doesn't flash light.
applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MedplumProvider medplum={medplum}>
      <App />
    </MedplumProvider>
  </StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // The build id in the URL makes every build a new service worker, replacing the old cache.
  navigator.serviceWorker
    .register(`/sw.js?v=${__BUILD_ID__}`, { updateViaCache: 'none' })
    .then((reg) => reg.update())
    .catch(() => undefined);
  // When a newer worker takes control, reload once so the page matches it.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloaded && navigator.serviceWorker.controller) { reloaded = true; window.location.reload(); }
  });
}
