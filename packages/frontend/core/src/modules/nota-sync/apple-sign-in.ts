import type { NotaSyncProviders } from './types';

export interface NativeAppleSignIn {
  signInWithApple(options: { nonce: string }): Promise<{ code: string }>;
}

export function canSignInWithApple(providers: NotaSyncProviders | null) {
  return (
    providers?.appleOAuth === true &&
    (BUILD_CONFIG.isIOS || BUILD_CONFIG.isElectron)
  );
}
