"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

const Session = createContext(false);
export const useHeaderSession = () => useContext(Session);
const accountRoute = (path: string) => /\/(dashboard|login|signup|verify|verify-account|claim|account|list-business|list-your-business)(\/|$)/.test(path);

/** Header hint only; authorization always remains server-side. */
export default function HeaderSession({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [authenticated, setAuthenticated] = useState(false);
  const previous = useRef(pathname);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let request: AbortController | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      request?.abort();
      // These screens have no public header and perform their own fresh auth
      // check. Refresh the shared header when returning to public discovery.
      if (/\/(dashboard|login|signup|verify|verify-account)(\/|$)/.test(window.location.pathname)) return;
      const controller = new AbortController(); request = controller;
      void fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store', signal: controller.signal })
        .then(response => response.ok ? response.json() : { authenticated: false })
        .then(data => { if (active && !controller.signal.aborted) setAuthenticated(Boolean(data.authenticated)); })
        .catch(() => { if (active && !controller.signal.aborted) setAuthenticated(false); });
    };
    refresh.current = update;
    const resumed = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(update, 50); };
    const visible = () => { if (document.visibilityState === 'visible') resumed(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) resumed(); };
    update();
    window.addEventListener('focus', resumed);
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; request?.abort(); clearTimeout(refreshTimer); window.removeEventListener('focus', resumed); window.removeEventListener('pageshow', restored); document.removeEventListener('visibilitychange', visible); };
  }, []);
  useEffect(() => {
    if (previous.current !== pathname && (accountRoute(previous.current) || accountRoute(pathname))) refresh.current();
    previous.current = pathname;
  }, [pathname]);
  return <Session.Provider value={authenticated}>{children}</Session.Provider>;
}
