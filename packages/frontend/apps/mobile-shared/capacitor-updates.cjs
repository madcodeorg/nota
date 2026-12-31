const { createPublicKey } = require('node:crypto');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

// Use the same trust root the bundler embedded in the shipped editor.
module.exports = function capacitorUpdates(root, platform, dependencies) {
  const stampPath = join(root, 'dist', 'nota-mobile-update.json');
  if (process.env.CAP_SERVER_URL || !existsSync(stampPath)) {
    if (
      !process.env.CAP_SERVER_URL &&
      (process.env.NOTA_MOBILE_UPDATE_FEED_URL ||
        process.env.NOTA_MOBILE_UPDATE_CHANNEL ||
        process.env.NOTA_MOBILE_UPDATE_PUBLIC_KEY)
    ) {
      throw new Error(
        'Build the configured mobile bundle before syncing the native shell.'
      );
    }
    return {
      includePlugins: Object.keys(dependencies).filter(
        name => name !== '@capgo/capacitor-updater'
      ),
      plugins: {},
    };
  }
  const stamp = JSON.parse(readFileSync(stampPath, 'utf8'));
  if (
    stamp.schema !== 1 ||
    stamp.platform !== platform ||
    !Number.isInteger(stamp.nativeBuild) ||
    stamp.nativeBuild < 1 ||
    stamp.nativeBuild > 2100000000 ||
    stamp.sequence !== 0
  ) {
    throw new Error(
      'A native shell must embed its own platform’s sequence-zero mobile bundle.'
    );
  }
  const store = stamp.channel === 'stable' && stamp.appId === 'app.nota.pro';
  const preview =
    platform === 'android' &&
    stamp.channel === 'preview' &&
    stamp.appId === 'app.nota.pro.beta';
  if (!store && !preview) {
    throw new Error(
      'The update channel and app ID do not match this mobile platform.'
    );
  }
  if (
    process.env.NOTA_MOBILE_BUILD &&
    Number(process.env.NOTA_MOBILE_BUILD) !== stamp.nativeBuild
  ) {
    throw new Error(
      'Native build number differs from the mobile update bundle stamp.'
    );
  }
  const key = createPublicKey({
    key: Buffer.from(stamp.publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  });
  if (
    (process.env.NOTA_MOBILE_UPDATE_CHANNEL &&
      process.env.NOTA_MOBILE_UPDATE_CHANNEL !== stamp.channel) ||
    (process.env.NOTA_MOBILE_UPDATE_FEED_URL &&
      new URL(process.env.NOTA_MOBILE_UPDATE_FEED_URL).href !==
        stamp.feedUrl) ||
    (process.env.NOTA_MOBILE_UPDATE_PUBLIC_KEY &&
      !createPublicKey(process.env.NOTA_MOBILE_UPDATE_PUBLIC_KEY).equals(key))
  ) {
    throw new Error(
      'Rebuild the editor with the selected mobile update channel, feed and public key before syncing.'
    );
  }
  return {
    plugins: {
      CapacitorUpdater: {
        publicKey: key.export({ format: 'pem', type: 'pkcs1' }).toString(),
        version: `0.${stamp.nativeBuild}.0`,
        autoUpdate: false,
        statsUrl: '',
        updateUrl: '',
        channelUrl: '',
        resetWhenUpdate: true,
        keepUrlPathAfterReload: true,
        appReadyTimeout: 30000,
      },
    },
  };
};
