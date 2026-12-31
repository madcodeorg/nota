export interface AuthPlugin {
  signInWithApple(options: { nonce: string }): Promise<{ code: string }>;
  signInMagicLink(options: {
    endpoint: string;
    email: string;
    token: string;
    clientNonce?: string;
  }): Promise<{ token: string }>;
  signInOauth(options: {
    endpoint: string;
    code: string;
    state: string;
    clientNonce?: string;
  }): Promise<{ token: string }>;
  signInPassword(options: {
    endpoint: string;
    email: string;
    password: string;
    verifyToken?: string;
    challenge?: string;
  }): Promise<{ token: string }>;
  signOut(options: { endpoint: string }): Promise<void>;
}
