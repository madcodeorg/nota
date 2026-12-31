import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../../../../..', import.meta.url));
const electronRoot = path.join(repoRoot, 'packages/frontend/apps/electron');
const electronRequire = createRequire(path.join(electronRoot, 'package.json'));
const updaterRequire = createRequire(
  electronRequire.resolve('electron-updater/package.json')
);
const yaml = updaterRequire('js-yaml') as { load: (source: string) => unknown };

interface Job {
  if?: string;
  needs?: string | string[];
  uses?: string;
  secrets?: string;
  with?: Record<string, string | boolean>;
  steps?: { with?: { script?: string } }[];
}

const workflowDir = path.join(repoRoot, '.github/workflows');
const release = yaml.load(
  readFileSync(path.join(workflowDir, 'release.yml'), 'utf8')
) as {
  on: {
    schedule?: { cron: string }[];
    workflow_dispatch: { inputs: Record<string, unknown> };
  };
  jobs: Record<string, Job>;
};

describe('local-first release workflow', () => {
  it.each([
    ['stable', 'nota-updater'],
    ['beta', 'nota-beta-updater'],
  ])(
    'packages a separate macOS update cache for %s',
    async (buildType, cache) => {
      vi.resetModules();
      const originalArgv = process.argv;
      process.argv = [process.execPath, 'forge', '--platform=darwin'];
      vi.stubEnv('BUILD_TYPE', buildType);
      try {
        const { default: forge } = await import('../../forge.config.mjs');
        const { extraResource, ignore } = forge.packagerConfig;
        const configs = extraResource.filter(
          (file: string) => path.basename(file) === 'app-update.yml'
        );
        expect(configs).toHaveLength(1);
        const file = path.resolve(electronRoot, configs[0]);
        expect(yaml.load(readFileSync(file, 'utf8'))).toMatchObject({
          provider: 'generic',
          url: 'https://thenota.app/updates/' + buildType,
          updaterCacheDirName: cache,
        });
        for (const resource of [
          '/resources/app-update.yml',
          '/resources/beta/app-update.yml',
        ]) {
          expect(ignore.some((rule: RegExp) => rule.test(resource))).toBe(true);
        }
      } finally {
        process.argv = originalArgv;
        vi.unstubAllEnvs();
        vi.resetModules();
      }
    }
  );

  it('keeps native builds from overwriting the maintained bridge API', () => {
    const nativeRoot = path.join(repoRoot, 'packages/frontend/native');
    const nativePackage = JSON.parse(
      readFileSync(path.join(nativeRoot, 'package.json'), 'utf8')
    ) as { main: string; types: string; scripts: Record<string, string> };
    for (const script of ['build', 'build:debug']) {
      const args = nativePackage.scripts[script].split(/\s+/);
      expect(args).toContain('--no-js');
      expect(args).toContain('--platform');
      const declarationPath = args[args.indexOf('--dts') + 1];
      expect(declarationPath).toBe('index.generated.d.ts');
      expect(declarationPath).not.toBe(nativePackage.types);
      expect(
        readFileSync(path.join(nativeRoot, '.gitignore'), 'utf8')
      ).toContain(`/${declarationPath}`);
    }
    expect(
      readFileSync(path.join(nativeRoot, nativePackage.main), 'utf8')
    ).toContain('module.exports.AppleSpeechAnalyzer =');
    expect(
      readFileSync(path.join(nativeRoot, nativePackage.types), 'utf8')
    ).toContain('export declare const AppleSpeechAnalyzer:');
    const action = yaml.load(
      readFileSync(
        path.join(repoRoot, '.github/actions/build-rust/action.yml'),
        'utf8'
      )
    ) as { runs: { steps: { name?: string; run?: string }[] } };
    for (const step of action.runs.steps.filter(
      step => step.name === 'Build'
    )) {
      expect(step.run).toContain('yarn workspace ${{ inputs.package }} build');
      expect(step.run).not.toContain('napi build');
    }
  });

  it('loads a clean Apple Silicon build through the maintained wrapper', () => {
    const nativeRoot = path.join(repoRoot, 'packages/frontend/native');
    const nativePackage = JSON.parse(
      readFileSync(path.join(nativeRoot, 'package.json'), 'utf8')
    ) as { main: string; napi: { binaryName: string } };
    const speech = { isAvailable: () => true };
    const binding = { AppleSpeechAnalyzer: speech, ShareableContent: {} };
    const module = { exports: {} as Record<string, unknown> };
    runInNewContext(
      readFileSync(path.join(nativeRoot, nativePackage.main), 'utf8'),
      {
        module,
        process: { platform: 'darwin', arch: 'arm64', env: {} },
        require: (name: string) => {
          if (name === 'node:fs') return { readFileSync: () => '' };
          if (name === `./${nativePackage.napi.binaryName}.darwin-arm64.node`) {
            return binding;
          }
          throw new Error(`Not installed in clean build: ${name}`);
        },
      }
    );
    expect(module.exports.ShareableContent).toBe(binding.ShareableContent);
    expect(module.exports.AppleSpeechAnalyzer).toBe(speech);
  });

  it('versions existing desktop metadata without obsolete Helm deployment paths', () => {
    const script = readFileSync(
      path.join(repoRoot, 'scripts/set-version.sh'),
      'utf8'
    );
    expect(script).not.toMatch(/helm|affine\.metainfo/);
    expect(script).toContain(
      'packages/frontend/apps/electron/resources/nota.metainfo.xml'
    );
    expect(
      existsSync(
        path.join(
          repoRoot,
          'packages/frontend/apps/electron/resources/nota.metainfo.xml'
        )
      )
    ).toBe(true);
  });

  it('keeps only desktop dispatch inputs and release jobs', () => {
    expect(Object.keys(release.on.workflow_dispatch.inputs)).toEqual([
      'version',
    ]);
    expect(Object.keys(release.jobs).sort()).toEqual(['desktop', 'prepare']);
    expect(release.on.schedule).toBeUndefined();
  });

  it('removes cloud-only workflows and assets without dangling workflow calls', () => {
    for (const file of [
      '.github/workflows/release-cloud.yml',
      '.github/workflows/build-images.yml',
      '.github/actions/deploy/action.yml',
      '.github/actions/deploy/deploy.mjs',
      '.github/actions/cluster-auth/action.yml',
      '.github/deployment/node/Dockerfile',
    ]) {
      expect(existsSync(path.join(repoRoot, file)), file).toBe(false);
    }
    for (const file of readdirSync(workflowDir).filter(file =>
      /\.ya?ml$/.test(file)
    )) {
      const workflow = yaml.load(
        readFileSync(path.join(workflowDir, file), 'utf8')
      ) as { jobs: Record<string, Job> };
      for (const job of Object.values(workflow.jobs)) {
        if (job.uses?.startsWith('./')) {
          expect(existsSync(path.join(repoRoot, job.uses)), job.uses).toBe(
            true
          );
        }
      }
    }
  });

  it('preserves desktop gating and platform selection', () => {
    expect(release.jobs.desktop).toMatchObject({
      needs: 'prepare',
      uses: './.github/workflows/release-desktop.yml',
      secrets: 'inherit',
    });
    expect(release.jobs.desktop.if).toBeUndefined();
    for (const platform of ['macos', 'windows', 'linux']) {
      expect(release.jobs.desktop.with?.[`desktop_${platform}`]).toBe(true);
    }
    expect(release.jobs.desktop.with).toMatchObject({
      'build-type': '${{ needs.prepare.outputs.BUILD_TYPE }}',
      'app-version': '${{ needs.prepare.outputs.APP_VERSION }}',
      'git-short-hash': '${{ needs.prepare.outputs.GIT_SHORT_HASH }}',
    });
  });

  it('does not generate timestamp canaries or publish partial platform runs', () => {
    expect(release.jobs['canary-gate']).toBeUndefined();
    const prepare = readFileSync(
      path.join(repoRoot, '.github/actions/prepare-release/action.yml'),
      'utf8'
    );
    expect(prepare).not.toContain("date '+%Y");
    expect(prepare).toContain('Timestamp canaries are no longer published');
  });
});
