// From the repo root, after building Electron and electron-renderer:
// node packages/frontend/apps/electron/scripts/benchmark-desktop.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { _electron as electron } from 'playwright';

const desktop = resolve(import.meta.dirname, '..');
const timeout = 30_000;

function fingerprint(file) {
  return createHash('sha256')
    .update(readFileSync(file))
    .digest('hex')
    .slice(0, 12);
}

export function stageLayers(source, destination) {
  for (const entry of ['main', 'preload', 'helper', 'ai-server']) {
    const file = entry + '.js';
    copyFileSync(join(source, file), join(destination, file));
    const bundle = entry + '.bundle.cjs';
    if (entry !== 'preload' && existsSync(join(source, bundle))) {
      copyFileSync(join(source, bundle), join(destination, bundle));
    }
  }
  const mainFile = existsSync(join(destination, 'main.bundle.cjs'))
    ? 'main.bundle.cjs'
    : 'main.js';
  return { mainFile, main: fingerprint(join(destination, mainFile)) };
}

// Like tests/kit/src/electron.ts, run the real bundled layers. Snapshot the
// renderer too: resources/web-static can be left over from an older package.
function prepare(home) {
  for (const dir of [
    'dist',
    'resources',
    'profile',
    'logs',
    'tmp',
    'config',
    'data',
    'cache',
    'ai',
    'empty-models',
  ]) {
    mkdirSync(join(home, dir));
  }
  const layers = stageLayers(join(desktop, 'dist'), join(home, 'dist'));
  cpSync(
    resolve(desktop, '../electron-renderer/dist'),
    join(home, 'resources/web-static'),
    { recursive: true }
  );
  for (const dir of ['icons', 'native']) {
    symlinkSync(
      join(desktop, 'resources', dir),
      join(home, 'resources', dir),
      'junction'
    );
  }
  symlinkSync(
    resolve(desktop, '../../../../node_modules'),
    join(home, 'node_modules'),
    'junction'
  );

  // Nota reads paths at module load, before app.whenReady(). Redirect them
  // before requiring the bundle and skip OS-wide deep link registration.
  writeFileSync(
    join(home, 'start.cjs'),
    `const { app } = require('electron');
const { join } = require('node:path');
app.setPath('home', __dirname);
app.setPath('appData', join(__dirname, 'config'));
app.setPath('userData', join(__dirname, 'profile'));
app.setPath('sessionData', join(__dirname, 'profile'));
app.setPath('crashDumps', join(__dirname, 'logs'));
app.setAppLogsPath(join(__dirname, 'logs'));
app.setAsDefaultProtocolClient = () => false;
require('./dist/main.js');
`
  );

  return {
    ...layers,
    rendererIndex: fingerprint(join(home, 'resources/web-static/index.html')),
  };
}

export function environment(home, parent = process.env) {
  // Don't inherit Nota backend, workspace, build channel or model overrides.
  const env = {};
  for (const key of [
    'PATH',
    'SystemRoot',
    'LANG',
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XDG_RUNTIME_DIR',
    'XAUTHORITY',
  ]) {
    if (parent[key]) env[key] = parent[key];
  }
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, 'config'),
    LOCALAPPDATA: join(home, 'data'),
    XDG_CONFIG_HOME: join(home, 'config'),
    XDG_DATA_HOME: join(home, 'data'),
    XDG_CACHE_HOME: join(home, 'cache'),
    TMPDIR: join(home, 'tmp'),
    TMP: join(home, 'tmp'),
    TEMP: join(home, 'tmp'),
    NOTA_AI_WORKSPACE_ROOT: join(home, 'ai'),
    NOTA_AI_SETTINGS_PATH: join(home, 'ai', 'ai-settings.json'),
    NOTA_AI_SEEDED_MODEL_ROOT: join(home, 'empty-models'),
    NOTA_AI_PORT: '0',
    SKIP_ONBOARDING: '1',
  };
}

async function activePage(app) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    for (const page of app.windows()) {
      if (!page.url().startsWith('assets://./workspace/')) continue;
      if (await page.evaluate(() => window.__apis?.ui.isActiveTab())) {
        page.setDefaultTimeout(timeout);
        return page;
      }
    }
    await sleep(20);
  }
  throw new Error(
    'No active Nota workspace in ' +
      app
        .windows()
        .map(p => p.url())
        .join(', ')
  );
}

async function launch(home, run) {
  const profile = join(home, 'profile');
  const started = performance.now();
  const app = await electron.launch({
    cwd: home,
    args: [join(home, 'start.cjs'), '--user-data-dir=' + profile],
    env: environment(home),
    timeout,
  });
  try {
    const paths = await app.evaluate(({ app }) =>
      ['appData', 'userData', 'sessionData', 'logs'].map(key =>
        app.getPath(key)
      )
    );
    assert.deepEqual(
      paths,
      [join(home, 'config'), profile, profile, join(home, 'logs')],
      'Unexpected Electron profile'
    );
    const page = await activePage(app);
    return await run(page, started);
  } finally {
    const timer = setTimeout(() => app.process().kill('SIGKILL'), 10_000);
    try {
      await app.close();
    } finally {
      clearTimeout(timer);
    }
  }
}

export async function withProfile(run) {
  const home = mkdtempSync(join(realpathSync(tmpdir()), 'nota-benchmark-'));
  try {
    const build = prepare(home);
    return await run(callback => launch(home, callback), build);
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}

const round = ms => Math.round(ms * 10) / 10;

export function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => sorted[Math.ceil(sorted.length * p) - 1];
  return {
    count: values.length,
    min: round(sorted[0]),
    mean: round(values.reduce((sum, ms) => sum + ms, 0) / values.length),
    p50: round(percentile(0.5)),
    p90: round(percentile(0.9)),
    p95: round(percentile(0.95)),
    max: round(sorted.at(-1)),
    samples: values.map(round),
  };
}

async function ready(page, started) {
  await page.waitForFunction(() => {
    const error = document.querySelector('[data-show-stack]');
    if (error?.checkVisibility())
      throw new Error(error.innerText.slice(0, 800));
    return document.querySelector('.editor-wrapper v-line')?.checkVisibility();
  });
  return round(performance.now() - started);
}

function favorite(page, note) {
  return page
    .getByTestId('navigation-panel-favorites')
    .getByTestId('navigation-panel-doc-' + note.id)
    .locator('a')
    .filter({ hasText: note.title });
}

async function openFavorites(page) {
  const dismiss = page.getByTestId('sync-apps-announcement-dismiss');
  if (await dismiss.isVisible()) await dismiss.click();
  await page.getByTestId('sidebar-nav-tab-favorites').click();
}

async function seed(page) {
  await openFavorites(page);
  // Electron's view router can change documents without changing page.url().
  const activeEditor = page.locator('.editor-wrapper:visible');
  const editorId = async () =>
    (await activeEditor.getAttribute('data-testid')).slice('editor-'.length);
  const starter = await editorId();
  const notes = [];
  for (let i = 1; i <= 10; i++) {
    const previous = notes.at(-1)?.id ?? starter;
    await page.getByTestId('navigation-panel-bar-add-favorite-button').click();
    await page.getByTestId('editor-' + previous).waitFor({ state: 'hidden' });
    const id = await editorId();
    const note = {
      id,
      title: 'Benchmark ' + String(i).padStart(2, '0'),
      body: 'Visible marker ' + i + '.',
    };
    const editor = page.getByTestId('editor-' + id);
    await editor.locator('doc-title .inline-editor').fill(note.title);
    await page.keyboard.press('Enter');
    await page.keyboard.type(note.body);
    await editor
      .locator('affine-paragraph v-line')
      .filter({ hasText: note.body })
      .first()
      .waitFor();
    await favorite(page, note).waitFor();
    notes.push(note);
  }
  assert.equal(new Set(notes.map(note => note.id)).size, 10);

  // Restore a neutral note so the restarted app opens none of the targets.
  await page.getByTestId('all-pages').click();
  await page
    .locator('[data-testid="doc-list-item"][data-doc-id="' + starter + '"]')
    .click();
  await page
    .getByTestId('editor-' + starter)
    .locator('v-line')
    .first()
    .waitFor();
  // A visible editor can precede the IPC that saves which note to restore.
  await page.waitForFunction(async id => {
    const tabs = await window.__apis.ui.getTabsStatus();
    const tab = tabs.find(tab => tab.active);
    return (
      tab?.ready && tab.views[tab.activeViewIndex]?.path.pathname === '/' + id
    );
  }, starter);
  for (const note of notes) await favorite(page, note).waitFor();
  await sleep(1000); // Allow local writes to settle. Verify persistence after restart.
  return notes;
}

async function switchNote(page, note, warm, row = favorite(page, note)) {
  // Both ends of the interval use the renderer clock. Playwright scrolling,
  // actionability checks and the return trip to Node are outside the sample.
  await row.evaluate(
    (link, { id, title, body, warm }) => {
      const findEditor = () =>
        document.querySelector('[data-testid="editor-' + id + '"]');
      const mounted = findEditor();
      if (
        (warm !== undefined && Boolean(mounted) !== warm) ||
        mounted?.checkVisibility()
      ) {
        throw new Error('Unexpected editor state before clicking ' + title);
      }
      function visible(element, text) {
        if (
          !element?.textContent.includes(text) ||
          !element.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        )
          return false;
        const rect = element.getBoundingClientRect();
        return element.contains(
          document.elementFromPoint(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2
          )
        );
      }
      window.benchmarkMs = null;
      window.addEventListener(
        'click',
        event => {
          if (!event.isTrusted || !link.contains(event.target)) return;
          const started = event.timeStamp;
          function check() {
            const editor = findEditor();
            if (
              visible(
                editor?.querySelector('doc-title .inline-editor'),
                title
              ) &&
              visible(editor.querySelector('affine-paragraph v-line'), body)
            ) {
              window.benchmarkMs = performance.now() - started;
            } else {
              requestAnimationFrame(check);
            }
          }
          requestAnimationFrame(check);
        },
        { capture: true, once: true }
      );
    },
    { ...note, warm }
  );
  await row.click();
  const result = await page.waitForFunction(() => window.benchmarkMs);
  return result.jsonValue();
}

async function reopenFromList(page, note) {
  const selector =
    '[data-testid="doc-list-item"][data-doc-id="' + note.id + '"]';
  const row = page.locator(selector);
  const editor = page.getByTestId('editor-' + note.id);
  const host = await editor.locator('editor-host').elementHandle();
  try {
    await page.getByTestId('all-pages').click();
    await row.waitFor();
    await editor.waitFor({ state: 'hidden' });
    const ms = await switchNote(page, note, undefined, row);
    const reused = await editor.evaluate(
      (wrapper, previous) => wrapper.querySelector('editor-host') === previous,
      host
    );
    return { ms, reused };
  } finally {
    await host.dispose();
  }
}

async function benchmark(launch, build) {
  console.error('Staged SHA-256 prefixes', build);
  const { freshProfileMs, notes } = await launch(async (page, started) => {
    const freshProfileMs = await ready(page, started);
    console.error('Seeding ten local notes');
    return { freshProfileMs, notes: await seed(page) };
  });
  return launch(async (page, started) => {
    const seededProfileMs = await ready(page, started);
    await openFavorites(page);
    // Fail separately on a persistence issue, before timing any clicks.
    await Promise.all(notes.map(note => favorite(page, note).waitFor()));
    const firstOpen = [];
    const revisit = [];
    // Keep each pair within the four-editor keep-alive pool.
    for (let offset = 0; offset < notes.length; offset += 2) {
      const pair = notes.slice(offset, offset + 2);
      for (const warm of [false, true]) {
        for (const note of pair) {
          try {
            const ms = await switchNote(page, note, warm);
            (warm ? revisit : firstOpen).push(ms);
          } catch (cause) {
            throw new Error(note.title + (warm ? ' revisit' : ' first open'), {
              cause,
            });
          }
        }
      }
    }
    const fromList = [];
    for (let i = 0; i < 10; i++) {
      fromList.push(await reopenFromList(page, notes.at(-1)));
    }
    return {
      build,
      launchToEditorMs: { freshProfileMs, seededProfileMs },
      clickToVisibleMs: {
        percentiles: 'nearest rank',
        firstOpen: distribution(firstOpen),
        warmRevisit: distribution(revisit),
        reopenFromAllNotes: distribution(fromList.map(sample => sample.ms)),
      },
      reusedFromAllNotes: fromList.filter(sample => sample.reused).length,
    };
  });
}

if (import.meta.filename === process.argv[1]) {
  console.log(JSON.stringify(await withProfile(benchmark), null, 2));
}
