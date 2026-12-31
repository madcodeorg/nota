import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { tsImport } from 'tsx/esm/api';

import capacitorUpdates from '../../packages/frontend/apps/mobile-shared/capacitor-updates.cjs';
import { mobileUpdateBuild } from '../../tools/utils/src/mobile-update-build.ts';

const dependencies = { '@capacitor/app': '9', '@capgo/capacitor-updater': '9' };
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = {
  NOTA_MOBILE_BUILD: '12',
  NOTA_MOBILE_UPDATE_PUBLIC_KEY: publicKey.export({
    type: 'pkcs1',
    format: 'pem',
  }),
  NOTA_MOBILE_UPDATE_FEED_URL: 'https://updates.example.org/mobile.json',
  NOTA_MOBILE_UPDATE_CHANNEL: 'preview',
};

await test('only official Android previews default to the Nota Drive broker', async t => {
  const { getBuildConfig } = await tsImport(
    '../../tools/utils/src/build-config.ts',
    import.meta.url
  );
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = {
    ...original,
    ...env,
    NOTA_SYNC_SERVER_URL: 'https://api.thenota.app',
    GOOGLE_AUTH_BROKER_URL: '',
  };
  const broker = (name = '@nota/android') =>
    getBuildConfig(
      { name, version: '0.1.18' },
      { channel: 'stable', mode: 'production' }
    ).googleAuthBrokerUrl;
  assert.equal(broker(), '');
  process.env.NOTA_MOBILE_UPDATE_FEED_URL =
    'https://thenota.app/updates/mobile/preview/android.json';
  assert.equal(broker(), 'https://api.thenota.app');
  assert.equal(broker('@nota/electron'), '');
  process.env.NOTA_MOBILE_UPDATE_CHANNEL = 'stable';
  assert.equal(broker(), '');
  process.env.NOTA_MOBILE_UPDATE_CHANNEL = 'preview';
  process.env.NOTA_SYNC_SERVER_URL = 'https://sync.example.org';
  assert.equal(broker(), '');
  process.env.GOOGLE_AUTH_BROKER_URL = 'https://broker.example.org';
  assert.equal(broker(), 'https://broker.example.org');
});

await test('private release links are restricted to native Android previews', () => {
  const privateBuild = { ...env, NOTA_ANDROID_PRIVATE_REPO: 'example/notes' };
  assert.equal(
    mobileUpdateBuild('android', privateBuild).mobilePrivateReleasesUrl,
    'https://github.com/example/notes/releases'
  );
  assert.equal(mobileUpdateBuild('android', env).mobilePrivateReleasesUrl, '');
  for (const invalid of [
    { NOTA_ANDROID_PRIVATE_REPO: 'https://example.com/app' },
    { NOTA_ANDROID_PRIVATE_REPO: 'example/notes?token=123' },
    { NOTA_MOBILE_UPDATE_CHANNEL: 'stable' },
    { NOTA_MOBILE_UPDATE_SEQUENCE: '1' },
  ]) {
    assert.throws(
      () => mobileUpdateBuild('android', { ...privateBuild, ...invalid }),
      /NOTA_ANDROID_PRIVATE_REPO/
    );
  }
});

await test('only configured mobile distributions have a release identity', () => {
  assert.equal(mobileUpdateBuild('desktop', env).mobileUpdateFeedUrl, '');
  assert.equal(mobileUpdateBuild('android', {}).mobileUpdateFeedUrl, '');
  assert.equal(
    mobileUpdateBuild('android', env).mobileUpdateAppId,
    'app.nota.pro.beta'
  );
  assert.throws(() => mobileUpdateBuild('ios', env), /preview/);
  for (const bad of [
    { NOTA_MOBILE_UPDATE_PUBLIC_KEY: '' },
    { NOTA_MOBILE_BUILD: '2100000001' },
    { NOTA_MOBILE_UPDATE_SEQUENCE: '-1' },
    { NOTA_MOBILE_UPDATE_FEED_URL: 'http://example.org/' },
  ])
    assert.throws(() => mobileUpdateBuild('android', { ...env, ...bad }));
});

await test('store shells pin the configured UI updater for their own platform', t => {
  const root = mkdtempSync(join(tmpdir(), 'nota-store-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = join(root, 'dist');
  mkdirSync(dist);
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = { ...env, NOTA_MOBILE_UPDATE_CHANNEL: 'stable' };
  assert.throws(
    () => capacitorUpdates(root, 'ios', dependencies),
    /Build the configured/
  );
  for (const platform of ['android', 'ios']) {
    const config = mobileUpdateBuild(platform, process.env);
    assert.equal(config.mobileUpdateAppId, 'app.nota.pro');
    assert.equal(config.mobileUpdateChannel, 'stable');
    assert.equal(config.mobileUpdateNativeBuild, 12);
    assert.equal(config.mobileUpdateSequence, 0);
    assert.equal(config.mobilePrivateReleasesUrl, '');
    writeFileSync(
      join(dist, 'nota-mobile-update.json'),
      JSON.stringify({
        schema: 1,
        platform,
        channel: config.mobileUpdateChannel,
        appId: config.mobileUpdateAppId,
        nativeBuild: config.mobileUpdateNativeBuild,
        publicKey: config.mobileUpdatePublicKey,
        feedUrl: config.mobileUpdateFeedUrl,
        sequence: config.mobileUpdateSequence,
      })
    );
    const { CapacitorUpdater: updater } = capacitorUpdates(
      root,
      platform,
      dependencies
    ).plugins;
    assert.equal(updater.version, '0.12.0');
    assert.equal(updater.publicKey, env.NOTA_MOBILE_UPDATE_PUBLIC_KEY);
    assert.equal(updater.autoUpdate, false);
    assert.equal(updater.statsUrl, '');
    assert.equal(updater.updateUrl, '');
    assert.equal(updater.resetWhenUpdate, true);
    assert.equal(updater.appReadyTimeout, 30000);
    assert.throws(
      () =>
        mobileUpdateBuild(platform, { NOTA_MOBILE_UPDATE_CHANNEL: 'stable' }),
      /together/
    );
  }
});

await test('native sync embeds the verified release identity and only accepts sequence zero', t => {
  const root = mkdtempSync(join(tmpdir(), 'nota-native-update-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(
    capacitorUpdates(root, 'android', dependencies).includePlugins,
    ['@capacitor/app']
  );
  const dist = join(root, 'dist');
  mkdirSync(dist);
  const stamp = {
    schema: 1,
    platform: 'android',
    channel: 'preview',
    appId: 'app.nota.pro.beta',
    nativeBuild: 12,
    publicKey: mobileUpdateBuild('android', env).mobileUpdatePublicKey,
    feedUrl: env.NOTA_MOBILE_UPDATE_FEED_URL,
    sequence: 0,
  };
  const writeStamp = value =>
    writeFileSync(join(dist, 'nota-mobile-update.json'), JSON.stringify(value));
  writeStamp(stamp);
  const { CapacitorUpdater: updater } = capacitorUpdates(
    root,
    'android',
    dependencies
  ).plugins;
  assert.equal(updater.version, '0.12.0');
  assert.equal(updater.publicKey, env.NOTA_MOBILE_UPDATE_PUBLIC_KEY);
  assert.equal(updater.autoUpdate, false);
  assert.equal(updater.statsUrl, '');
  assert.throws(
    () => capacitorUpdates(root, 'ios', dependencies),
    /own platform/
  );
  for (const invalid of [
    { ...stamp, channel: 'stable' },
    { ...stamp, appId: 'app.nota.pro' },
    { ...stamp, platform: 'ios' },
  ]) {
    writeStamp(invalid);
    assert.throws(
      () => capacitorUpdates(root, invalid.platform, dependencies),
      /channel and app ID/
    );
  }
  writeStamp({ ...stamp, sequence: 1 });
  assert.throws(
    () => capacitorUpdates(root, 'android', dependencies),
    /sequence-zero/
  );
});
