import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [, , rendererDir, electronDir] = process.argv;
if (!rendererDir) {
  throw new Error(
    'Expected renderer dist directory and optional Electron dist directory'
  );
}

function check(entry, files, limitKiB) {
  if (!files.size) throw new Error('No scripts found for ' + entry);
  let bytes = 0;
  for (const file of files) {
    const stat = statSync(file);
    if (!stat.isFile() || !stat.size)
      throw new Error('Invalid script: ' + file);
    bytes += stat.size;
  }
  console.log(`${entry}: ${Math.ceil(bytes / 1024)} KiB / ${limitKiB} KiB`);
  if (bytes > limitKiB * 1024) process.exitCode = 1;
}

// Count each local script once per window, including shared runtime chunks.
for (const [entry, limit] of Object.entries({
  'index.html': 400,
  'shell.html': 1024,
  'popup.html': 400,
  'background-worker.html': 540,
})) {
  const html = readFileSync(join(rendererDir, entry), 'utf8');
  const files = new Set();
  const scripts = /<script\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/gi;
  for (const [, src] of html.matchAll(scripts)) {
    const url = new URL(src, 'https://desktop.local');
    if (url.origin === 'https://desktop.local') {
      files.add(join(rendererDir, decodeURIComponent(url.pathname)));
    }
  }
  check(entry, files, limit);
}

// Whiteboard templates reference these generated images by URL at runtime.
const templateImages = readdirSync(
  new URL('../packages/frontend/core/public/static/templates/', import.meta.url)
).filter(name => name.endsWith('.png'));
if (!templateImages.length)
  throw new Error('No whiteboard template images generated');
for (const image of templateImages) {
  const file = join(rendererDir, 'static/templates', image);
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size)
    throw new Error('Missing or empty whiteboard template image: ' + file);
}

if (electronDir) {
  for (const [entry, limit] of Object.entries({
    main: 1400,
    helper: 400,
    'ai-server': 5400,
  })) {
    const files = new Set([
      join(electronDir, entry + '.js'),
      join(electronDir, entry + '.bundle.cjs'),
    ]);
    check(entry + '.js', files, limit);
  }
  check('preload.js', new Set([join(electronDir, 'preload.js')]), 24);
}
