import fs from 'node:fs/promises';
import path from 'node:path';

import * as esbuild from 'esbuild';

import { buildAppleCalendarNative } from './build-apple-calendar-native';
import { buildAppleSpeechHelper } from './build-apple-speech-helper';
import { buildLocalAsr } from './build-local-asr';
import { aiBackendConfig, config, electronDir, mode, rootDir } from './common';

// Bundle the local AI backend (the Express server normally run via `tsx` in
// dev) into a single CJS file shipped next to main.js, so the packaged desktop
// app can spawn it instead of reaching for a non-existent cloud backend.
// The heavy native deps (@huggingface/transformers, onnxruntime-*) are loaded
// lazily via `new Function('return import(...)')`, so esbuild never tries to
// bundle them — they only matter at inference time and stay external.
async function buildAiBackend() {
  await esbuild.build(aiBackendConfig());
}

async function buildNativeHelpers() {
  await Promise.all([
    fs.rm(path.join(electronDir, 'native/apple-calendar-helper'), {
      force: true,
      recursive: true,
    }),
    fs.rm(path.join(electronDir, 'resources/native/Nota Calendar Helper.app'), {
      force: true,
      recursive: true,
    }),
    fs.rm(
      path.join(electronDir, 'resources/native/nota-apple-calendar-helper'),
      { force: true }
    ),
  ]);
  const [appleCalendarNative, appleSpeechHelper] = await Promise.all([
    buildAppleCalendarNative(),
    buildAppleSpeechHelper(),
  ]);
  if (!appleCalendarNative.built) {
    console.log(appleCalendarNative.reason);
  }
  if (!appleSpeechHelper.built) {
    console.log(appleSpeechHelper.reason);
  }
}

async function buildMain() {
  const common = config();
  const define: Record<string, string> = {
    ...common.define,
    'process.env.NODE_ENV': `"${mode}"`,
    'process.env.BUILD_TYPE': `"${process.env.BUILD_TYPE || 'stable'}"`,
  };

  if (process.env.BUILD_TYPE_OVERRIDE) {
    define['process.env.BUILD_TYPE_OVERRIDE'] =
      `"${process.env.BUILD_TYPE_OVERRIDE}"`;
  }

  const metafile = process.env.METAFILE;

  const result = await esbuild.build({
    ...common,
    define: define,
    metafile: !!metafile,
  });

  if (metafile) {
    await fs.writeFile(
      path.resolve(rootDir, `metafile-${Date.now()}.json`),
      JSON.stringify(result.metafile, null, 2)
    );
  }
}

async function cleanStaleProductionMaps() {
  if (mode !== 'production') {
    return;
  }
  const distDir = path.join(electronDir, 'dist');
  let entries: string[] = [];
  try {
    entries = await fs.readdir(distDir);
  } catch {
    return;
  }
  await Promise.all(
    entries
      .filter(name => name.endsWith('.js.map'))
      .map(name => fs.rm(path.join(distDir, name), { force: true }))
  );
}

// A banner in the bundle runs after V8 has already compiled it. Keep the
// public entry paths and load their payloads only after enabling the cache.
// Sandboxed preloads cannot load sibling files and must stay self-contained.
async function writeCachedEntry(name: string) {
  const entry = path.join(electronDir, 'dist', name + '.js');
  const payload = name + '.bundle.cjs';
  await fs.rename(entry, path.join(electronDir, 'dist', payload));
  await fs.writeFile(
    entry,
    `const cache = require('node:module');
if (!process.env.APPIMAGE && cache.enableCompileCache) {
  const os = require('node:os');
  const path = require('node:path');
  const root = process.platform === 'linux'
    ? process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache')
    : os.tmpdir();
  cache.enableCompileCache(path.join(root, 'nota', 'compile-cache'));
  // Electron can terminate utility processes without running Node exit hooks.
  setTimeout(() => cache.flushCompileCache?.(), 3000).unref();
}
require('./${payload}');
`
  );
}

// The native helpers (cmake/swift, minutes on a cold CI runner) and the two
// esbuild bundles (seconds) do not depend on each other, so run them
// concurrently and fail the build if any of them fails.
async function buildLayers() {
  await cleanStaleProductionMaps();
  await Promise.all([
    buildNativeHelpers(),
    buildLocalAsr(),
    buildAiBackend(),
    buildMain(),
  ]);
  if (mode === 'production') {
    await Promise.all(['main', 'helper', 'ai-server'].map(writeCachedEntry));
  }
}

await buildLayers();
console.log('Build layers done');
