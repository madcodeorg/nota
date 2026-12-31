import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const releaseDir = path.join(process.cwd(), './release');
const version = process.env.RELEASE_VERSION ?? '0.0.0';
const type = version.includes('-beta.') ? 'beta' : 'stable';
const prefix = `nota-${version}-${type}-`;
const entries = fs.readdirSync(releaseDir);
const platforms = {
  macos: {
    feed: 'latest-mac.yml',
    extensions: ['dmg', 'zip'],
    requiredExtras: ['zip.blockmap'],
    arch: 'arm64',
  },
  windows: {
    feed: 'latest.yml',
    extensions: ['nsis.exe'],
    requiredExtras: ['exe', 'zip', 'nsis.exe.blockmap'],
    arch: 'x64',
  },
  linux: {
    feed: 'latest-linux.yml',
    extensions: ['appimage', 'deb', 'zip'],
    arch: 'x64',
  },
};

if (process.argv?.includes('--require-all')) {
  for (const [platform, config] of Object.entries(platforms)) {
    const { arch, extensions, requiredExtras = [] } = config;
    for (const extension of [...extensions, ...requiredExtras]) {
      const expected = `${prefix}${platform}-${arch}.${extension}`;
      if (
        !entries.includes(expected) ||
        fs.statSync(path.join(releaseDir, expected)).size === 0
      ) {
        throw new Error(`Incomplete release: missing or empty ${expected}`);
      }
    }
  }
}

// Build metadata in memory first; read/hash errors must never become a partial feed.
const feeds = [];
for (const [platform, { feed, extensions, arch }] of Object.entries(
  platforms
)) {
  const files = extensions
    .map(extension => `${prefix}${platform}-${arch}.${extension}`)
    .filter(name => entries.includes(name))
    .sort()
    .map(name => {
      const file = path.join(releaseDir, name);
      const data = fs.readFileSync(file);
      const size = fs.statSync(file).size;
      if (!size) throw new Error(`Empty update file: ${name}`);
      // The updater appends .blockmap to the ZIP/EXE URL. blockMapSize is
      // reserved for maps embedded in the downloaded file.
      return {
        url: name,
        sha512: crypto.createHash('sha512').update(data).digest('base64'),
        size,
      };
    });
  if (!files.length) continue;
  const yaml =
    `version: ${version}\nfiles:\n` +
    files
      .map(
        file =>
          `  - url: ${file.url}\n    sha512: ${file.sha512}\n    size: ${file.size}\n`
      )
      .join('') +
    `releaseDate: ${new Date().toISOString()}\n`;
  feeds.push([feed, yaml]);
}
for (const [feed, yaml] of feeds)
  fs.writeFileSync(path.join(releaseDir, feed), yaml);
