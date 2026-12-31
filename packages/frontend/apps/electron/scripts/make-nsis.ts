import path from 'node:path';

import { buildForge } from 'app-builder-lib';
import debug from 'debug';
import fs from 'fs-extra';

import {
  appIdMap,
  arch,
  buildType,
  iconPngPath,
  icoPath,
  platform,
  productName,
  REPO_ROOT,
  ROOT,
} from './make-env.js';

const log = debug('nota:make-nsis');

async function make() {
  const appName = productName;
  const makeDir = path.resolve(ROOT, 'out', buildType, 'make');
  const outPath = path.resolve(makeDir, `nsis.windows/${arch}`);
  const appDirectory = path.resolve(
    ROOT,
    'out',
    buildType,
    `${appName}-${platform}-${arch}`
  );

  await fs.ensureDir(outPath);
  await fs.emptyDir(outPath);

  // create tmp dir
  // Keep staging under the ignored build output directory. A cancelled build
  // must not leave an app inside the source tree for the next package to copy.
  const tmpPath = await fs.mkdtemp(path.join(makeDir, 'nsis-temp-'));

  // copy app to tmp dir
  log(`Copying app to ${tmpPath}`);
  await fs.copy(appDirectory, tmpPath);

  log(`Calling app-builder-lib's buildForge() with ${tmpPath}`);
  const output = await buildForge(
    { dir: tmpPath },
    {
      win: [`nsis:${arch}`],
      // @ts-expect-error - upstream type is wrong
      publish: null, // buildForge will incorrectly publish the build
      config: {
        appId: appIdMap[buildType],
        productName,
        executableName: productName,
        directories: { output: path.join(makeDir, 'nsis-output') },
        icon: iconPngPath,
        extraMetadata: {
          // do not use package.json's name
          name: productName,
        },
        nsis: {
          differentialPackage: true,
          perMachine: false,
          oneClick: false,
          license: path.resolve(REPO_ROOT, 'LICENSE'),
          include: path.resolve(ROOT, 'scripts', 'nsis-installer.nsh'),
          installerIcon: icoPath,
          allowToChangeInstallationDirectory: true,
          installerSidebar: path.resolve(
            ROOT,
            'resources',
            'icons',
            'nsis-sidebar.bmp'
          ),
        },
      },
    }
  );

  // Move the output to the actual output folder, app-builder-lib might get it wrong
  log('making nsis.windows done:', output);

  for (const file of output) {
    // Signing happens in a later job. Discard the pre-signing map before
    // archiving the staging directory for the signer.
    if (file.endsWith('.blockmap')) {
      await fs.remove(file);
      continue;
    }
    await fs.move(file, path.resolve(outPath, path.basename(file)));
  }

  // cleanup
  await fs.remove(tmpPath);
}

make().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
