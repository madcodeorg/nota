import { createIdentifier } from '@nota/infra';

export interface PopupWindowProvider {
  /**
   * open a popup window, provide different implementations in different environments.
   * e.g. in electron, use system default browser to open a popup window.
   */
  open(url: string): void;
  /** Native sign-in can deliver a callback directly or reject on dismissal. */
  openAuth?(url: string): Promise<void>;
}

export const PopupWindowProvider = createIdentifier<PopupWindowProvider>(
  'PopupWindowProvider'
);
