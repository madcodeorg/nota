import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const require = createRequire(
  new URL('../packages/frontend/apps/electron/package.json', import.meta.url)
);
const {
  buildBlockMap,
} = require('app-builder-lib/out/targets/blockmap/blockmap');
const { RELEASE_VERSION, BUILD_TYPE } = process.env;
assert.ok(RELEASE_VERSION && ['beta', 'stable'].includes(BUILD_TYPE));

for (const suffix of ['macos-arm64.zip', 'windows-x64.nsis.exe']) {
  const name = `nota-${RELEASE_VERSION}-${BUILD_TYPE}-${suffix}`;
  const file = path.join('release', name);
  const sidecar = `${file}.blockmap`;
  const { size } = statSync(file);
  assert.ok(size > 0, `Empty update file: ${name}`);
  // An explicit output path keeps the signed file byte-for-byte intact.
  await buildBlockMap(file, 'gzip', sidecar);
  const map = JSON.parse(gunzipSync(readFileSync(sidecar)).toString());
  const [entry] = map.files;
  assert.equal(map.version, '2');
  assert.equal(entry.offset, 0);
  assert.equal(entry.checksums.length, entry.sizes.length);
  assert.equal(
    entry.sizes.reduce((sum, length) => sum + length, 0),
    size
  );
  console.info(`Generated ${sidecar} for ${size} bytes`);
}
