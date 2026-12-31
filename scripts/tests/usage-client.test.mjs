import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { tsImport } from 'tsx/esm/api';

import { createUsageServer } from '../usage-reports.mjs';

const { getBuildConfig } = await tsImport(
  '../../tools/utils/src/build-config.ts',
  import.meta.url
);
const usage = await tsImport(
  '../../packages/frontend/track/src/usage.ts',
  import.meta.url
);

function config(name, mode = 'production') {
  return getBuildConfig(
    { name, version: '0.1.18' },
    { channel: 'stable', mode }
  );
}

await test('source builds have no default receiver and release builds require HTTPS', t => {
  const original = process.env;
  t.after(() => {
    process.env = original;
  });
  process.env = { ...original, NOTA_USAGE_REPORT_URL: '' };
  for (const app of [
    'web',
    'electron',
    'electron-renderer',
    'android',
    'ios',
  ]) {
    assert.equal(config('@nota/' + app).usageReportUrl, '');
  }
  for (const url of [
    'http://counts.example/v1/usage',
    'https://counts.example/v1/usage?key=unexpected',
    'https://counts.example/another-path',
    'https://test@counts.example/v1/usage',
    'http://127.0.0.1:8787/v1/usage',
  ]) {
    process.env.NOTA_USAGE_REPORT_URL = url;
    assert.throws(() => config('@nota/electron'), /NOTA_USAGE_REPORT_URL/);
  }
  const url = 'https://counts.example/v1/usage';
  process.env.NOTA_USAGE_REPORT_URL = url;
  assert.equal(config('@nota/electron-renderer').usageReportUrl, url);
  assert.equal(config('@nota/electron').usageReportUrl, url);
});

for (const platform of ['android', 'ios']) {
  await test(`${platform} sends opted-in counts without attaching a cached account token`, async t => {
    const server = createUsageServer(':memory:');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const override = (key, value) => {
      const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
      t.after(() => {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      });
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value,
      });
    };
    t.after(() => new Promise(resolve => server.close(resolve)));
    const original = process.env;
    t.after(() => {
      process.env = original;
    });
    process.env = { ...original, NOTA_USAGE_REPORT_URL: origin + '/v1/usage' };
    const preferences = new Map();
    let channel;
    const request = globalThis.fetch;
    let sent;
    override('BUILD_CONFIG', config('@nota/' + platform, 'development'));
    override('window', new EventTarget());
    override('document', new EventTarget());
    override('location', new URL('https://localhost'));
    override('localStorage', {
      getItem: key => preferences.get(key) ?? null,
      setItem: (key, value) => preferences.set(key, value),
    });
    override('XMLHttpRequest', class {});
    override(
      'BroadcastChannel',
      class extends EventTarget {
        constructor() {
          super();
          channel = this;
        }
      }
    );
    override('fetch', async input => {
      if (input.url === origin + '/other') return input;
      sent = request(input);
      return sent;
    });
    await import(`../../packages/frontend/apps/${platform}/src/proxy.ts`);
    channel.dispatchEvent(
      new MessageEvent('message', {
        data: { endpoint: origin, token: 'fixture' },
      })
    );
    const regular = await fetch(origin + '/other');
    assert.equal(regular.headers.get('Authorization'), 'Bearer fixture');
    const stop = usage.startUsageReporting();
    try {
      assert.ok(usage.setUsageReportingEnabled(true));
      usage.countFeature('note_created');
      window.dispatchEvent(new Event('pagehide'));
      // The real receiver rejects any request carrying cookies or authorization.
      assert.equal((await sent).status, 204);
    } finally {
      stop();
    }
  });
}
