import { describe, expect, test } from 'vitest';

import { verifyMobileUpdateFeed } from './update-feed';

const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const keys = crypto.subtle.generateKey(
  { ...algorithm, modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1) },
  true,
  ['sign', 'verify']
);
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const spki = keys.then(async ({ publicKey }) =>
  base64(new Uint8Array(await crypto.subtle.exportKey('spki', publicKey)))
);
const feed = {
  schema: 1,
  platform: 'android',
  channel: 'preview',
  appId: 'app.nota.pro.beta',
  native: {
    build: 101,
    version: '1.0.0',
    url: 'https://updates.example/nota.apk',
  },
};
async function envelope(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return {
    payload: base64(bytes),
    signature: base64(
      new Uint8Array(
        await crypto.subtle.sign(algorithm, (await keys).privateKey, bytes)
      )
    ),
  };
}

describe('mobile release feed', () => {
  test.each([
    ['android', 'https://play.google.com/store/apps/details?id=app.nota.pro'],
    ['ios', 'https://apps.apple.com/us/app/nota/id1234'],
  ])(
    'accepts a signed %s UI fix with its store listing',
    async (platform, url) => {
      const stable = {
        ...feed,
        platform,
        channel: 'stable',
        appId: 'app.nota.pro',
        native: { ...feed.native, url },
        live: {
          nativeBuild: feed.native.build,
          sequence: 1,
          url: 'https://updates.example/ui-1.zip',
          checksum: 'ab'.repeat(256),
          sessionKey: `${base64(new Uint8Array(16))}:${base64(new Uint8Array(256))}`,
        },
      };
      await expect(
        verifyMobileUpdateFeed(await envelope(stable), await spki)
      ).resolves.toEqual(stable);
    }
  );

  test('reads a signed native update and rejects edited metadata', async () => {
    const signed = await envelope(feed);
    await expect(verifyMobileUpdateFeed(signed, await spki)).resolves.toEqual(
      feed
    );
    const edited = await envelope({
      ...feed,
      native: { ...feed.native, build: 500 },
    });
    await expect(
      verifyMobileUpdateFeed({ ...signed, payload: edited.payload }, await spki)
    ).rejects.toThrow('signature');
  });

  test.each([
    { ...feed, appId: 'app.nota.pro' },
    { ...feed, platform: 'ios' },
    {
      ...feed,
      native: { ...feed.native, url: 'https://updates.example/download' },
    },
    {
      ...feed,
      native: { ...feed.native, url: 'http://updates.example/nota.apk' },
    },
    { ...feed, native: { ...feed.native, build: 1.5 } },
    { ...feed, channel: 'stable', appId: 'app.nota.pro' },
    { ...feed, live: { nativeBuild: 102, sequence: 1 } },
  ])('rejects an invalid release, even when signed', async value => {
    await expect(
      verifyMobileUpdateFeed(await envelope(value), await spki)
    ).rejects.toThrow('Unsupported');
  });
});
