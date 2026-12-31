import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../mobile-updates.mjs', import.meta.url));
const repoRoot = path.resolve(path.dirname(script), '..');
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const preview = {
  schema: 1,
  platform: 'android',
  channel: 'preview',
  appId: 'app.nota.pro.beta',
  nativeBuild: 101,
  sequence: 0,
  publicKey: publicKey
    .export({ type: 'spki', format: 'der' })
    .toString('base64'),
  feedUrl: 'https://updates.example.test/mobile/preview/android.json',
};
const nativeUrl = 'https://updates.example.test/assets/nota-101.apk';

function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nota-feed-test-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  const dist = path.join(dir, 'dist');
  const out = path.join(dir, 'release');
  const key = path.join(dir, 'private.pem');
  fs.mkdirSync(dist);
  fs.writeFileSync(key, privateKey.export({ type: 'pkcs1', format: 'pem' }), {
    mode: 0o600,
  });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!DOCTYPE html>');
  fs.writeFileSync(
    path.join(dist, 'nota-mobile-update.json'),
    JSON.stringify({ ...preview, ...options })
  );
  function run(extra, url = nativeUrl, publisher = script) {
    return spawnSync(
      process.execPath,
      [
        publisher,
        '--dist',
        dist,
        '--out',
        out,
        '--key',
        key,
        '--native-url',
        url,
        '--native-version',
        '1.0.0',
        ...extra,
      ],
      { encoding: 'utf8' }
    );
  }
  function previous(options) {
    const payload = Buffer.from(
      JSON.stringify({
        schema: 1,
        platform: 'android',
        channel: 'preview',
        appId: preview.appId,
        native: { build: 101, version: '1.0.0', url: nativeUrl },
        ...options,
      })
    );
    const file = path.join(dir, 'previous.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        payload: payload.toString('base64'),
        signature: sign('sha256', payload, privateKey).toString('base64'),
      })
    );
    return file;
  }
  return { dir, dist, out, run, previous };
}

void test('signs the exact native-only payload and never replaces a staged release', t => {
  const { run, out } = fixture(t);
  assert.equal(run(['--initial']).status, 0);
  assert.deepEqual(fs.readdirSync(out), ['feed.json']);
  const file = path.join(out, 'feed.json');
  const original = fs.readFileSync(file, 'utf8');
  const envelope = JSON.parse(original);
  const payload = Buffer.from(envelope.payload, 'base64');
  const signature = Buffer.from(envelope.signature, 'base64');
  assert(verify('sha256', payload, publicKey, signature));
  assert.deepEqual(JSON.parse(payload), {
    schema: 1,
    platform: 'android',
    channel: 'preview',
    appId: 'app.nota.pro.beta',
    native: { build: 101, version: '1.0.0', url: nativeUrl },
  });
  payload[0] ^= 1;
  assert.equal(verify('sha256', payload, publicKey, signature), false);
  assert.match(run(['--initial']).stderr, /new output directory/);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});

void test('rejects a mismatched signing key or an untrusted install target', t => {
  assert.match(
    fixture(t, { publicKey: 'wrong-pin' }).run(['--initial']).stderr,
    /Signing key differs/
  );
  assert.match(
    fixture(t).run(['--initial'], 'http://example.test/test.apk').stderr,
    /HTTPS/
  );
  assert.match(
    fixture(t, { appId: 'app.nota.pro' }).run(['--initial']).stderr,
    /Unknown preview application/
  );
  const stable = fixture(t, { channel: 'stable', appId: 'app.nota.pro' });
  assert.match(stable.run(['--initial']).stderr, /Google Play/);
  assert.equal(
    stable.run(
      ['--initial'],
      'https://play.google.com/store/apps/details?id=app.nota.pro'
    ).status,
    0
  );
  const ios = fixture(t, {
    platform: 'ios',
    channel: 'stable',
    appId: 'app.nota.pro',
  });
  assert.equal(
    ios.run(['--initial'], 'https://apps.apple.com/app/nota/id123456').status,
    0
  );
});

void test('checks the preceding release signature, identity and sequence before packing', t => {
  const { out, run, previous } = fixture(t, { sequence: 8 });
  const replay = previous({ live: { nativeBuild: 101, sequence: 8 } });
  assert.match(run(['--previous', replay]).stderr, /sequence must increase/);
  const tampered = JSON.parse(fs.readFileSync(replay, 'utf8'));
  tampered.payload = Buffer.from('{}').toString('base64');
  fs.writeFileSync(replay, JSON.stringify(tampered));
  assert.match(run(['--previous', replay]).stderr, /invalid signature/);
  assert.match(
    run(['--previous', previous({ channel: 'stable' })]).stderr,
    /different channel/
  );
  assert.match(
    run(['--previous', previous({ native: { build: 102 } })]).stderr,
    /build would decrease/
  );
  assert.match(
    run([
      '--previous',
      previous({ native: { build: 101, version: '0.9', url: nativeUrl } }),
    ]).stderr,
    /immutable/
  );
  assert.equal(fs.existsSync(out), false);
});

void test('allows the next native build to start without a live update', t => {
  const { run, previous } = fixture(t, { nativeBuild: 102 });
  const old = previous({ live: { nativeBuild: 101, sequence: 16 } });
  const result = run(
    ['--previous', old],
    'https://updates.example.test/assets/nota-102.apk'
  );
  assert.equal(result.status, 0, result.stderr);
});

void test('packs a live Android dist alongside its real sequence-zero-only native config', t => {
  const { dir, dist, out, run, previous } = fixture(t, { sequence: 1 });
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    '<!doctype html><script src="index.js"></script>'
  );
  fs.writeFileSync(
    path.join(dist, 'index.js'),
    'window.Capacitor.Plugins.CapacitorUpdater.notifyAppReady();'
  );
  const publisher = path.join(dir, 'scripts/mobile-updates.mjs');
  const apps = 'packages/frontend/apps';
  for (const name of [
    'scripts/mobile-updates.mjs',
    `${apps}/android/package.json`,
    `${apps}/android/capacitor.config.ts`,
    `${apps}/mobile-shared/capacitor-updates.cjs`,
  ]) {
    const copy = path.join(dir, name);
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(path.join(repoRoot, name), copy);
  }
  fs.symlinkSync(
    path.join(repoRoot, 'node_modules'),
    path.join(dir, 'node_modules'),
    'dir'
  );
  fs.symlinkSync(dist, path.join(dir, apps, 'android/dist'), 'dir');
  const cli = process.env.NOTA_TEST_CAPGO_CLI;
  const result = run(
    ['--previous', previous({}), ...(cli ? ['--cli', cli] : [])],
    nativeUrl,
    publisher
  );
  assert.equal(result.status, 0, result.stderr);
  const archive = 'nota-android-preview-101-1.zip';
  assert.deepEqual(fs.readdirSync(out).sort(), ['feed.json', archive]);
  const envelope = JSON.parse(fs.readFileSync(path.join(out, 'feed.json')));
  const payload = Buffer.from(envelope.payload, 'base64');
  assert(
    verify(
      'sha256',
      payload,
      publicKey,
      Buffer.from(envelope.signature, 'base64')
    )
  );
  const live = JSON.parse(payload).live;
  assert.equal(live.sequence, 1);
  assert.equal(live.url, new URL(archive, preview.feedUrl).href);
});
