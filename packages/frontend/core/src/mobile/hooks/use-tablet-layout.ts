import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export const TABLET_BREAKPOINT_PX = 768;
const TABLET_WIDE_BREAKPOINT_PX = 1024;
const TABLET_SIDEBAR_STORAGE_KEY = 'nota-tablet-sidebar-open';
const TABLET_MEDIA_QUERY = `(min-width: ${TABLET_BREAKPOINT_PX}px)`;

export interface TabletShellContextValue {
  isTablet: boolean;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
}

export const TabletShellContext = createContext<TabletShellContextValue>({
  isTablet: false,
  sidebarOpen: false,
  toggleSidebar: () => {},
  setSidebarOpen: () => {},
});

function readTabletMatches(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  return window.matchMedia(TABLET_MEDIA_QUERY).matches;
}

function readInitialSidebarOpen(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const stored = window.localStorage.getItem(TABLET_SIDEBAR_STORAGE_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // Ignore restricted storage environments.
  }
  return window.innerWidth >= TABLET_WIDE_BREAKPOINT_PX;
}

export function useIsTabletLayout(): boolean {
  const [isTablet, setIsTablet] = useState<boolean>(readTabletMatches);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mediaQuery = window.matchMedia(TABLET_MEDIA_QUERY);
    setIsTablet(mediaQuery.matches);

    const onChange = (event: MediaQueryListEvent) => {
      setIsTablet(event.matches);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onChange);
      return () => {
        mediaQuery.removeEventListener('change', onChange);
      };
    }

    mediaQuery.addListener(onChange);
    return () => {
      mediaQuery.removeListener(onChange);
    };
  }, []);

  return isTablet;
}

export function useTabletShellState(): TabletShellContextValue {
  const isTablet = useIsTabletLayout();
  const [sidebarOpen, setSidebarOpenState] = useState<boolean>(
    readInitialSidebarOpen
  );

  const setSidebarOpen = useCallback((open: boolean) => {
    setSidebarOpenState(open);
    try {
      window.localStorage.setItem(TABLET_SIDEBAR_STORAGE_KEY, String(open));
    } catch {
      // Ignore restricted storage environments.
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen(!sidebarOpen);
  }, [setSidebarOpen, sidebarOpen]);

  return useMemo(
    () => ({
      isTablet,
      sidebarOpen,
      toggleSidebar,
      setSidebarOpen,
    }),
    [isTablet, setSidebarOpen, sidebarOpen, toggleSidebar]
  );
}

export function useTabletShell(): TabletShellContextValue {
  return useContext(TabletShellContext);
}
