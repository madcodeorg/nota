import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

import capacitorUpdates from '../mobile-shared/capacitor-updates.cjs';

const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, './package.json'), 'utf-8')
);

interface AppConfig {
  notaVersion: string;
}
const updates = capacitorUpdates(__dirname, 'ios', packageJson.dependencies);

const config: CapacitorConfig & AppConfig = {
  appId: 'app.nota.pro',
  appName: 'Nota',
  webDir: 'dist',
  // Capacitor logs bridge payloads, including one-time sign-in codes, in debug mode.
  loggingBehavior: 'none',
  notaVersion: packageJson.version,
  ios: {
    scheme: 'Nota',
    path: '.',
  },
  server: {
    // url: 'http://localhost:8080',
  },
  includePlugins: updates.includePlugins,
  plugins: {
    ...updates.plugins,
    CapacitorCookies: {
      enabled: false,
    },
    CapacitorHttp: {
      enabled: false,
    },
    Keyboard: {
      resize: KeyboardResize.None,
    },
  },
};

if (process.env.CAP_SERVER_URL) {
  Object.assign(config, {
    server: {
      url: process.env.CAP_SERVER_URL,
    },
  });
}

export default config;
