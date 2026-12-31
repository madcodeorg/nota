import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  constants,
  createHash,
  createPrivateKey,
  createPublicKey,
  publicDecrypt,
  sign,
  verify,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const cliVersion = '8.128.0';
const updaterVersion = '9.1.1';

const usage = `node scripts/mobile-updates.mjs --dist DIST --native-version VERSION
  --native-url HTTPS_URL --key PRIVATE_PEM --out NEW_DIRECTORY
  (--initial | --previous SIGNED_FEED) [--asset-base HTTPS_DIRECTORY] [--cli CLI_JS]`;

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const positiveInt = value => Number.isSafeInteger(value) && value > 0;

function httpsUrl(value, label) {
  const url = new URL(value);
  assert(
    url.protocol === 'https:' && !url.username && !url.password && !url.hash,
    `${label} must be an HTTPS URL without userinfo or a fragment`
  );
  return url;
}

function checkTarget(stamp, nativeUrl) {
  assert.equal(stamp.schema, 1, 'Unknown build stamp schema');
  const { platform, channel, appId, nativeBuild, sequence } = stamp;
  assert(['android', 'ios'].includes(platform), 'Unknown platform');
  assert(['preview', 'stable'].includes(channel), 'Unknown update channel');
  assert(positiveInt(nativeBuild), 'Invalid native build');
  assert(
    Number.isSafeInteger(sequence) && sequence >= 0,
    'Invalid live sequence'
  );
  httpsUrl(stamp.feedUrl, 'Build feed URL');
  if (channel === 'preview') {
    assert(
      platform === 'android' && appId === 'app.nota.pro.beta',
      'Unknown preview application'
    );
    assert(
      nativeUrl.pathname.endsWith('.apk'),
      'Preview requires the HTTPS APK URL'
    );
  } else {
    assert.equal(appId, 'app.nota.pro', 'Unknown stable application');
    if (platform === 'android') {
      assert(
        nativeUrl.origin === 'https://play.google.com' &&
          nativeUrl.pathname === '/store/apps/details' &&
          nativeUrl.searchParams.get('id') === appId,
        'Stable Android requires the Nota Google Play listing'
      );
    } else {
      assert(
        nativeUrl.origin === 'https://apps.apple.com' &&
          /\/id\d+\/?$/.test(nativeUrl.pathname),
        'Stable iOS requires the Nota App Store listing'
      );
    }
  }
}

function checkPrevious(file, publicKey, target, sequence) {
  const envelope = readJson(file);
  const payload = Buffer.from(envelope.payload, 'base64');
  assert(
    verify(
      'sha256',
      payload,
      publicKey,
      Buffer.from(envelope.signature, 'base64')
    ),
    'Previous feed has an invalid signature'
  );
  const previous = JSON.parse(payload);
  checkReleaseOrder(previous, target, sequence);
}

export function checkReleaseOrder(previous, target, sequence) {
  for (const field of ['schema', 'platform', 'channel', 'appId']) {
    assert.equal(
      previous[field],
      target[field],
      `Previous feed has a different ${field}`
    );
  }
  assert(
    positiveInt(previous.native?.build),
    'Previous feed has an invalid native build'
  );
  assert(
    target.native.build >= previous.native.build,
    'Native build would decrease'
  );
  if (target.native.build !== previous.native.build) return;
  assert.deepEqual(
    target.native,
    previous.native,
    'An existing native release is immutable'
  );
  assert(
    sequence > (previous.live?.sequence ?? 0),
    'Live sequence must increase for this native build'
  );
}

function packLive({ temp, dist, stamp, keyFile, publicKey, cli, assetBase }) {
  const filename = `nota-${stamp.platform}-${stamp.channel}-${stamp.nativeBuild}-${stamp.sequence}.zip`;
  const archive = path.join(temp, filename);
  const version = `0.${stamp.nativeBuild}.${stamp.sequence}`;
  const appDir = path.join(root, 'packages/frontend/apps', stamp.platform);
  // Capgo loads the Capacitor config in its cwd even with absolute bundle paths.
  // Native sync requires sequence zero; a live release uses its own packaging config.
  const workDir = path.join(temp, 'capgo');
  fs.mkdirSync(workDir);
  fs.writeFileSync(
    path.join(workDir, 'capacitor.config.json'),
    JSON.stringify({ appId: stamp.appId, appName: 'Nota', webDir: dist })
  );
  const args = [
    'bundle',
    'zip',
    stamp.appId,
    '--path',
    dist,
    '--bundle',
    version,
    '--name',
    archive,
    '--for-upload',
    '--key-v2',
    keyFile,
    '--json',
    '--package-json',
    path.join(appDir, 'package.json'),
    '--node-modules',
    path.join(root, 'node_modules'),
  ];
  const options = {
    cwd: workDir,
    // Keep the release's active Node/npm toolchain when cwd is outside the project.
    env: {
      ...process.env,
      PATH: [path.dirname(process.execPath), process.env.PATH].join(
        path.delimiter
      ),
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  };
  let output;
  try {
    output = cli
      ? execFileSync(process.execPath, [path.resolve(cli), ...args], options)
      : execFileSync(
          'npm',
          [
            'exec',
            '--yes',
            `--package=@capgo/cli@${cliVersion}`,
            '--',
            'capgo',
            ...args,
          ],
          options
        );
  } catch (error) {
    // The signer may print session material. Keep its raw stdout/stderr out of release logs.
    throw new Error(
      `Capgo packaging failed (exit ${error.status ?? error.code}). Check the CLI, updater dependency, signing key and production dist.`
    );
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  const metadata = JSON.parse(output);
  assert(
    metadata.bundle === version &&
      metadata.app_id === stamp.appId &&
      metadata.cli_version === cliVersion &&
      metadata.updater_version === updaterVersion &&
      metadata.updater_package === '@capgo/capacitor-updater' &&
      metadata.encryption_method === 'v2' &&
      metadata.checksum_algorithm === 'sha256',
    'Capgo output does not match the requested signed bundle'
  );
  const bytes = fs.readFileSync(archive);
  assert(
    bytes.length > 0 && bytes.length === metadata.size_bytes,
    'Incomplete Capgo archive'
  );
  const { checksum, session_key: sessionKey } = metadata;
  assert(
    typeof checksum === 'string' && /^(?:[a-fA-F0-9]{2})+$/.test(checksum),
    'Invalid Capgo checksum'
  );
  assert(
    typeof sessionKey === 'string' && /^[\w+/]+=*:[\w+/]+=*$/.test(sessionKey),
    'Invalid Capgo session key'
  );
  verifyLiveArchive(bytes, checksum, publicKey);
  return {
    nativeBuild: stamp.nativeBuild,
    sequence: stamp.sequence,
    url: new URL(filename, assetBase).href,
    checksum,
    sessionKey,
  };
}

export function verifyLiveArchive(bytes, checksum, publicKey) {
  // Updater v9 signs SHA256(plaintext ZIP) followed by SHA256(encrypted archive).
  const digests = publicDecrypt(
    { key: publicKey, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(checksum, 'hex')
  );
  const archiveHash = createHash('sha256').update(bytes).digest();
  assert(
    digests.length === 64 && archiveHash.equals(digests.subarray(32)),
    'Signed archive digest mismatch'
  );
}

function main() {
  const { values } = parseArgs({
    options: {
      dist: { type: 'string' },
      'native-version': { type: 'string' },
      'native-url': { type: 'string' },
      key: { type: 'string' },
      out: { type: 'string' },
      previous: { type: 'string' },
      initial: { type: 'boolean' },
      'asset-base': { type: 'string' },
      cli: { type: 'string' },
    },
  });
  for (const name of ['dist', 'native-version', 'native-url', 'key', 'out']) {
    assert(values[name]?.trim(), `Missing --${name}\n${usage}`);
  }
  assert(
    Boolean(values.initial) !== Boolean(values.previous),
    `Choose --initial or --previous\n${usage}`
  );
  const dist = fs.realpathSync(values.dist);
  assert(
    fs.statSync(path.join(dist, 'index.html')).isFile(),
    'Missing web entry point'
  );
  const stamp = readJson(path.join(dist, 'nota-mobile-update.json'));
  const nativeUrl = httpsUrl(values['native-url'], 'Native update URL');
  checkTarget(stamp, nativeUrl);
  const assetBase = values['asset-base']
    ? httpsUrl(values['asset-base'], 'Bundle base URL')
    : new URL('.', stamp.feedUrl);
  assert(
    assetBase.pathname.endsWith('/') && !assetBase.search,
    'Bundle base must name a directory'
  );
  const keyFile = fs.realpathSync(values.key);
  assert(
    !keyFile.startsWith(dist + path.sep),
    'Keep the signing key outside the web dist'
  );
  const privateKey = createPrivateKey(fs.readFileSync(keyFile));
  const publicKey = createPublicKey(privateKey);
  assert(
    publicKey.asymmetricKeyType === 'rsa' &&
      publicKey.asymmetricKeyDetails.modulusLength >= 2048,
    'Expected an RSA signing key of at least 2048 bits'
  );
  assert(
    publicKey.export({ type: 'spki', format: 'der' }).toString('base64') ===
      stamp.publicKey,
    'Signing key differs from the native build pin'
  );

  const { platform, channel, appId, nativeBuild, sequence } = stamp;
  const feed = {
    schema: 1,
    platform,
    channel,
    appId,
    native: {
      build: nativeBuild,
      version: values['native-version'],
      url: nativeUrl.href,
    },
  };
  if (values.previous)
    checkPrevious(values.previous, publicKey, feed, sequence);

  const out = path.resolve(values.out);
  assert(!fs.existsSync(out), 'Use a new output directory for this release');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const parent = fs.realpathSync(path.dirname(out));
  assert(
    parent !== dist && !parent.startsWith(dist + path.sep),
    'Keep release output outside the web dist'
  );
  const temp = fs.mkdtempSync(path.join(parent, '.nota-update-'));
  try {
    if (sequence > 0) {
      feed.live = packLive({
        temp,
        dist,
        stamp,
        keyFile,
        publicKey,
        cli: values.cli,
        assetBase,
      });
    }
    const payload = Buffer.from(JSON.stringify(feed));
    const envelope = {
      payload: payload.toString('base64'),
      signature: sign('sha256', payload, privateKey).toString('base64'),
    };
    fs.writeFileSync(
      path.join(temp, 'feed.json'),
      JSON.stringify(envelope) + '\n',
      { flag: 'wx' }
    );
    fs.renameSync(temp, out);
    console.info(
      `Prepared ${platform} ${channel} build ${nativeBuild}, live sequence ${sequence}, in ${out}`
    );
  } finally {
    fs.rmSync(temp, { force: true, recursive: true });
  }
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
