import { useEffect } from 'react';

export type TabletShortcutAction =
  'search' | 'new-page' | 'toggle-sidebar' | 'settings';

export function resolveTabletShortcutAction(
  event: Pick<
    KeyboardEvent,
    | 'key'
    | 'metaKey'
    | 'ctrlKey'
    | 'altKey'
    | 'shiftKey'
    | 'isComposing'
    | 'defaultPrevented'
  >
): TabletShortcutAction | null {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.shiftKey
  ) {
    return null;
  }

  if (!event.metaKey && !event.ctrlKey) {
    return null;
  }

  const key = event.key.toLowerCase();
  if (key === 'k') return 'search';
  if (key === 'n') return 'new-page';
  if (key === '\\') return 'toggle-sidebar';
  if (key === ',') return 'settings';

  return null;
}

export interface TabletKeyboardShortcutHandlers {
  enabled: boolean;
  onSearch: () => void;
  onNewPage: () => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
}

export function useTabletKeyboardShortcuts({
  enabled,
  onSearch,
  onNewPage,
  onToggleSidebar,
  onOpenSettings,
}: TabletKeyboardShortcutHandlers): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const action = resolveTabletShortcutAction(event);
      if (!action) return;

      event.preventDefault();
      if (action === 'search') {
        onSearch();
      } else if (action === 'new-page') {
        onNewPage();
      } else if (action === 'toggle-sidebar') {
        onToggleSidebar();
      } else if (action === 'settings') {
        onOpenSettings();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, onNewPage, onOpenSettings, onSearch, onToggleSidebar]);
}
