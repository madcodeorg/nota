import { createIdentifier } from '@nota/infra';

interface VirtualKeyboardInfo {
  visible: boolean;
  height: number;
  /** CSS pixels the keyboard covers inside the layout viewport. Defaults to its full height. */
  viewportInset?: number;
}

type VirtualKeyboardAction = {
  /**
   * Open the virtual keyboard, the focused element should not be changed
   */
  show: () => void;
  /**
   * Hide the virtual keyboard, the focused element should not be changed
   */
  hide: () => void;
};

type VirtualKeyboardEvent = {
  onChange: (callback: (info: VirtualKeyboardInfo) => void) => () => void;
};

export type VirtualKeyboardProvider =
  (VirtualKeyboardEvent & VirtualKeyboardAction) | VirtualKeyboardEvent;

export const VirtualKeyboardProvider =
  createIdentifier<VirtualKeyboardProvider>('VirtualKeyboardProvider');
