import './setup';
import '@nota/component/theme';
import '@nota/core/mobile/styles/mobile.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { getOrCreateNbstoreWorker } from './nbstore-worker-boot';

async function mountApp() {
  // Spawn the nbstore worker immediately so it boots in parallel with the app bundle.
  getOrCreateNbstoreWorker();

  // oxlint-disable-next-line @typescript-eslint/no-non-null-assertion
  const root = document.getElementById('app')!;
  const [{ Telemetry }, { App }] = await Promise.all([
    import('@nota/core/components/telemetry'),
    import('./app'),
  ]);

  createRoot(root).render(
    <StrictMode>
      <Telemetry />
      <App />
    </StrictMode>
  );
}

mountApp().catch(err => {
  console.error('Failed to bootstrap app', err);
});
