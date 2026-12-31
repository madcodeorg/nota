import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { CapacitorConfig } from '@capacitor/cli';

import capacitorUpdates from '../mobile-shared/capacitor-updates.cjs';

const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, './package.json'), 'utf-8')
);

interface AppConfig {
  notaVersion: string;
}
const updates = capacitorUpdates(
  __dirname,
  'android',
  packageJson.dependencies
);

const config: CapacitorConfig & AppConfig = {
  appId: 'app.nota.pro',
  appName: 'Nota',
  webDir: 'dist',
  loggingBehavior: process.env.CAP_SERVER_URL ? 'debug' : 'none',
  notaVersion: packageJson.version,
  android: {
    path: 'App',
    buildOptions: {
      keystorePath: join(__dirname, 'nota.keystore'),
      keystorePassword: process.env.NOTA_ANDROID_KEYSTORE_PASSWORD,
      keystoreAlias: 'key0',
      keystoreAliasPassword: process.env.NOTA_ANDROID_KEYSTORE_ALIAS_PASSWORD,
      releaseType: 'AAB',
    },
  },
  server: {},
  includePlugins: updates.includePlugins,
  plugins: {
    ...updates.plugins,
    CapacitorHttp: {
      enabled: false,
    },
    CapacitorCookies: {
      enabled: false,
    },
    SystemBars: {
      insetsHandling: 'native',
    },
  },
};

if (process.env.CAP_SERVER_URL) {
  Object.assign(config, {
    server: {
      cleartext: true,
      url: process.env.CAP_SERVER_URL,
    },
  });
}

export default config;
