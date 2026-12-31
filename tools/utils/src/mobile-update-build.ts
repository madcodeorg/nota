import { createPublicKey } from 'node:crypto';

export function mobileUpdateBuild(
  platform: BUILD_CONFIG_TYPE['distribution'],
  env = process.env
): Pick<
  BUILD_CONFIG_TYPE,
  | 'mobileUpdateFeedUrl'
  | 'mobileUpdatePublicKey'
  | 'mobilePrivateReleasesUrl'
  | 'mobileUpdateChannel'
  | 'mobileUpdateAppId'
  | 'mobileUpdateNativeBuild'
  | 'mobileUpdateSequence'
> {
  const disabled = {
    mobileUpdateFeedUrl: '',
    mobileUpdatePublicKey: '',
    mobilePrivateReleasesUrl: '',
    mobileUpdateChannel: '' as const,
    mobileUpdateAppId: '',
    mobileUpdateNativeBuild: 0,
    mobileUpdateSequence: 0,
  };
  if (platform !== 'android' && platform !== 'ios') return disabled;
  const {
    NOTA_MOBILE_UPDATE_FEED_URL: feed,
    NOTA_MOBILE_UPDATE_PUBLIC_KEY: pem,
    NOTA_MOBILE_UPDATE_CHANNEL: channel,
    NOTA_MOBILE_UPDATE_SEQUENCE: sequence,
    NOTA_MOBILE_BUILD: build,
    NOTA_ANDROID_PRIVATE_REPO: privateRepo,
  } = env;
  if (
    privateRepo &&
    (platform !== 'android' ||
      channel !== 'preview' ||
      Number(sequence ?? 0) !== 0 ||
      !/^[a-z0-9][a-z0-9-]*\/[a-z0-9_-][a-z0-9._-]*$/i.test(privateRepo))
  ) {
    throw new Error(
      'NOTA_ANDROID_PRIVATE_REPO requires owner/repository and a native Android preview.'
    );
  }
  if (!feed && !pem && !channel && !sequence) return disabled;
  if (!feed || !pem || (channel !== 'preview' && channel !== 'stable')) {
    throw new Error(
      'Set the mobile update HTTPS feed, public key and channel together.'
    );
  }
  if (platform === 'ios' && channel === 'preview') {
    throw new Error('The preview update channel belongs to Android Beta.');
  }
  const url = new URL(feed);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error(
      'The mobile update feed must be an HTTPS URL without credentials or a fragment.'
    );
  }
  if (!/^[1-9]\d*$/.test(build ?? '') || Number(build) > 2100000000) {
    throw new Error(
      'NOTA_MOBILE_BUILD must be a positive native build number (up to 2100000000).'
    );
  }
  if (
    !/^(0|[1-9]\d*)$/.test(sequence ?? '0') ||
    !Number.isSafeInteger(Number(sequence ?? 0))
  ) {
    throw new Error(
      'NOTA_MOBILE_UPDATE_SEQUENCE must be a non-negative safe integer.'
    );
  }
  if (!/^-----BEGIN (?:RSA )?PUBLIC KEY-----/.test(pem.trim())) {
    throw new Error('NOTA_MOBILE_UPDATE_PUBLIC_KEY must contain a public PEM.');
  }
  const key = createPublicKey(pem.trim());
  if (
    key.asymmetricKeyType !== 'rsa' ||
    (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
  ) {
    throw new Error(
      'Mobile updates require an RSA public key of at least 2048 bits.'
    );
  }
  return {
    mobileUpdateFeedUrl: url.href,
    mobilePrivateReleasesUrl: privateRepo
      ? `https://github.com/${privateRepo}/releases`
      : '',
    mobileUpdatePublicKey: key
      .export({ format: 'der', type: 'spki' })
      .toString('base64'),
    mobileUpdateChannel: channel,
    mobileUpdateAppId:
      channel === 'preview' ? 'app.nota.pro.beta' : 'app.nota.pro',
    mobileUpdateNativeBuild: Number(build),
    mobileUpdateSequence: Number(sequence ?? 0),
  };
}
