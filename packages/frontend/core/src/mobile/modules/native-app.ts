import { createContext } from 'react';

export interface MobileUpdateState {
  phase: 'disabled' | 'idle' | 'checking' | 'checked' | 'downloading' | 'error';
  appVersion?: string;
  build?: number;
  editorSequence?: number;
  availableEditor?: number;
  stagedEditor?: number;
  failedEditor?: number;
  nativeVersion?: string;
  nativeTarget?: 'apk' | 'play' | 'apple' | 'github';
  error?: string;
}

export interface MobileUpdates {
  snapshot: () => MobileUpdateState;
  subscribe: (listener: () => void) => () => void;
  workspaceReady: () => void;
  check: () => Promise<void>;
  download: () => Promise<void>;
  openNativeUpdate: () => Promise<void>;
}

interface MobileApp {
  getInfo: () => Promise<{ version: string }>;
  updates: MobileUpdates | null;
}

export const MobileAppContext = createContext<MobileApp | null>(null);
