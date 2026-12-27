import { useCallback, useEffect, useState } from 'react';
import type { ActiveTab } from './types';

export const ROUTE_PATHS: Record<ActiveTab, string> = {
  threat: '/',
  upgrade: '/upgrade',
  send: '/send',
  activity: '/activity',
};

/**
 * Entry-point URL pathname validation & normalization.
 * Maps /upgrade, /send and /activity to their tab; everything else is the home page ('threat').
 */
export function parseRoutePath(pathname: string): ActiveTab {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === '/upgrade') return 'upgrade';
  if (normalized === '/send') return 'send';
  if (normalized === '/activity') return 'activity';
  return 'threat';
}

export function useAppRoute(): [ActiveTab, (nextTab: ActiveTab) => void] {
  const [activeTab, setActiveTabState] = useState<ActiveTab>(() => {
    if (typeof window === 'undefined') return 'threat';
    return parseRoutePath(window.location.pathname);
  });

  // Unknown paths, and the former /threat, turn into "/" on initial mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const canonical = ROUTE_PATHS[parseRoutePath(window.location.pathname)];
    if (window.location.pathname !== canonical) {
      window.history.replaceState(null, '', `${canonical}${window.location.search}${window.location.hash}`);
    }
  }, []);

  // Sync when user clicks browser Back / Forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setActiveTabState(parseRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextTab: ActiveTab) => {
    setActiveTabState(nextTab);
    if (typeof window === 'undefined') return;
    const targetPath = ROUTE_PATHS[nextTab];
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);

  return [activeTab, navigate];
}
