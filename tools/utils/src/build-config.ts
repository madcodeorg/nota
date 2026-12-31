import type { Package } from '@nota-tools/utils/workspace';

import { PackageToDistribution } from './distribution';
import { mobileUpdateBuild } from './mobile-update-build';
import { readReleaseNotes } from './release-notes';

export interface BuildFlags {
  channel: 'stable' | 'beta' | 'internal' | 'canary';
  mode: 'development' | 'production';
}

function usageReportUrl(mode: BuildFlags['mode']) {
  const value = process.env.NOTA_USAGE_REPORT_URL?.trim();
  if (!value) return '';
  const url = new URL(value);
  const local =
    mode === 'development' &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (!local && url.protocol !== 'https:') ||
    url.href !== url.origin + '/v1/usage'
  ) {
    throw new Error(
      'Expected NOTA_USAGE_REPORT_URL to be https://<host>/v1/usage'
    );
  }
  return url.href;
}

export function getBuildConfig(
  pkg: Package,
  buildFlags: BuildFlags
): BUILD_CONFIG_TYPE {
  const distribution = PackageToDistribution.get(pkg.name);

  if (!distribution) {
    throw new Error(`Distribution for ${pkg.name} is not found`);
  }

  const buildPreset: Record<BuildFlags['channel'], BUILD_CONFIG_TYPE> = {
    get stable() {
      const updates = mobileUpdateBuild(distribution);
      const notaSyncServerUrl =
        process.env.NOTA_SYNC_SERVER_URL ?? 'https://api.thenota.app';
      // Official Android previews exercise Drive through the mobile broker.
      // Desktop uses its own OAuth client and custom deployments opt in.
      const officialPreview =
        updates.mobileUpdateChannel === 'preview' &&
        updates.mobileUpdateFeedUrl ===
          'https://thenota.app/updates/mobile/preview/android.json' &&
        notaSyncServerUrl === 'https://api.thenota.app';
      return {
        debug: buildFlags.mode === 'development',
        distribution,
        isDesktopEdition: (
          ['web', 'desktop', 'admin'] as BUILD_CONFIG_TYPE['distribution'][]
        ).includes(distribution),
        isMobileEdition: (
          ['mobile', 'ios', 'android'] as BUILD_CONFIG_TYPE['distribution'][]
        ).includes(distribution),
        isElectron: distribution === 'desktop',
        isWeb: distribution === 'web',
        isMobileWeb: distribution === 'mobile',
        isIOS: distribution === 'ios',
        isAndroid: distribution === 'android',
        isNative:
          distribution === 'desktop' ||
          distribution === 'ios' ||
          distribution === 'android',
        isAdmin: distribution === 'admin',

        appBuildType: 'stable' as const,
        appVersion: pkg.version,
        ...updates,
        // editorVersion: pkg.dependencies['@blocksuite/affine'],
        editorVersion: pkg.version,
        releaseNotes: readReleaseNotes(pkg.version),
        githubUrl: 'https://github.com/madcodeorg/nota',
        changelogUrl: 'https://github.com/madcodeorg/nota/releases',
        downloadUrl: 'https://github.com/madcodeorg/nota/releases',
        pricingUrl: 'https://github.com/madcodeorg/nota/blob/main/LICENSE',
        discordUrl: 'https://github.com/madcodeorg/nota/issues',
        requestLicenseUrl:
          'https://github.com/madcodeorg/nota/blob/main/LICENSE',
        googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
        // Google desktop-app client secrets are not confidential; Google's token endpoint still requires one.
        googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
        googleAuthBrokerUrl:
          process.env.GOOGLE_AUTH_BROKER_URL?.trim() ||
          (officialPreview ? notaSyncServerUrl : ''),
        notaSyncServerUrl,
        usageReportUrl: usageReportUrl(buildFlags.mode),
      };
    },
    get beta() {
      return {
        ...this.stable,
        appBuildType: 'beta' as const,
        changelogUrl: 'https://github.com/madcodeorg/nota/releases',
      };
    },
    get internal() {
      return {
        ...this.stable,
        appBuildType: 'internal' as const,
        changelogUrl: 'https://github.com/madcodeorg/nota/releases',
      };
    },
    // canary will be aggressive and enable all features
    get canary() {
      return {
        ...this.stable,
        appBuildType: 'canary' as const,
        changelogUrl: 'https://github.com/madcodeorg/nota/releases',
      };
    },
  };

  const currentBuild = buildFlags.channel;
  if (!(currentBuild in buildPreset)) {
    throw new Error(`BUILD_TYPE ${currentBuild} is not supported`);
  }

  const currentBuildPreset = buildPreset[currentBuild];
  if (currentBuildPreset.debug && currentBuildPreset.mobileUpdateFeedUrl) {
    throw new Error('Build signed mobile updates in production mode.');
  }

  const environmentPreset = {
    changelogUrl: process.env.CHANGELOG_URL ?? currentBuildPreset.changelogUrl,
  };

  return {
    ...currentBuildPreset,
    // environment preset will overwrite current build preset
    // this environment variable is for debug proposes only
    // do not put them into CI
    ...(process.env.CI ? {} : environmentPreset),
  };
}
