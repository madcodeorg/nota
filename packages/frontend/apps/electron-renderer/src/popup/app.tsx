import { WindowThemeProvider } from '@nota/core/components/theme-provider';
import { appInfo } from '@nota/electron-api';
import { lazy, Suspense } from 'react';

import * as styles from './app.css';
import { MeetingPopup } from './meeting';
import { QuickCapture } from './quick-capture';

const Recording = lazy(() =>
  import('./recording').then(m => ({ default: m.Recording }))
);

const mode = appInfo?.windowName as
  'meeting' | 'notification' | 'recording' | 'quick-capture';

export function App() {
  return (
    <WindowThemeProvider>
      <div className={styles.root} data-is-windows={environment.isWindows}>
        {mode === 'meeting' && <MeetingPopup />}
        {mode === 'recording' && (
          <Suspense fallback={null}>
            <Recording />
          </Suspense>
        )}
        {mode === 'quick-capture' && <QuickCapture />}
      </div>
    </WindowThemeProvider>
  );
}
