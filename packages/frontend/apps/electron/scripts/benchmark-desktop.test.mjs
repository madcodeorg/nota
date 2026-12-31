import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  distribution,
  environment,
  stageLayers,
} from './benchmark-desktop.mjs';

test('stage entrypoints and fingerprint the actual main bundle in both layouts', t => {
  const root = mkdtempSync(join(tmpdir(), 'nota-stage-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const destination = join(root, 'dist');
  mkdirSync(destination);
  const entries = ['main.js', 'helper.js', 'ai-server.js', 'preload.js'];
  const bundles = [
    'main.bundle.cjs',
    'helper.bundle.cjs',
    'ai-server.bundle.cjs',
  ];
  for (const file of entries) writeFileSync(join(root, file), file);
  const hash = text =>
    createHash('sha256').update(text).digest('hex').slice(0, 12);
  assert.deepEqual(stageLayers(root, destination), {
    mainFile: 'main.js',
    main: hash('main.js'),
  });
  for (const file of bundles) writeFileSync(join(root, file), file);
  assert.deepEqual(stageLayers(root, destination), {
    mainFile: 'main.bundle.cjs',
    main: hash('main.bundle.cjs'),
  });
  for (const file of [...entries, ...bundles]) {
    assert.equal(readFileSync(join(destination, file), 'utf8'), file);
  }
});

test('ten switches report nearest ranks and preserve click order', () => {
  const samples = [100, 70, 30, 20, 10, 60, 50, 80, 40, 90];
  assert.deepEqual(distribution([...samples]), {
    count: 10,
    min: 10,
    mean: 55,
    p50: 50,
    p90: 90,
    p95: 100,
    max: 100,
    samples,
  });
});

test('desktop child gets isolated profile and model paths and no inherited overrides', () => {
  const home = 'benchmark';
  const env = environment(home, {
    PATH: '/bin',
    HOME: 'existing',
    APPDATA: 'existing',
    NOTA_AI_WORKSPACE_ROOT: 'existing',
    NOTA_AI_SEEDED_MODEL_ROOT: 'existing',
    NOTA_AI_SETTINGS_PATH: 'existing',
    NOTA_AI_PORT: '1234',
    NOTA_AI_BACKEND_URL: 'external',
    UNLISTED_VARIABLE: 'private',
  });
  assert.equal(env.PATH, '/bin');
  assert.equal(env.HOME, home);
  assert.equal(env.APPDATA, join(home, 'config'));
  assert.equal(env.NOTA_AI_WORKSPACE_ROOT, join(home, 'ai'));
  assert.equal(env.NOTA_AI_SETTINGS_PATH, join(home, 'ai', 'ai-settings.json'));
  assert.equal(env.NOTA_AI_SEEDED_MODEL_ROOT, join(home, 'empty-models'));
  assert.equal(env.NOTA_AI_PORT, '0');
  assert.equal(env.NOTA_AI_BACKEND_URL, undefined);
  assert.equal(env.UNLISTED_VARIABLE, undefined);
});
