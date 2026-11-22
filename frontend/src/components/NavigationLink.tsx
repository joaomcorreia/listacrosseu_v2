"use client";

import Link, { useLinkStatus } from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { allowNavigationIntent, beginNavigation, changesRoute, endNavigation } from '@/lib/navigation-state';

function Status({ onComplete, children }: { onComplete: () => void; children: ReactNode }) {
  const { pending } = useLinkStatus();
  const wasPending = useRef(false);
  useEffect(() => {
    if (pending) wasPending.current = true;
    else if (wasPending.current) { onComplete(); wasPending.current = false; }
  }, [pending, onComplete]);
  return children;
}

/** Next owns navigation, modifier keys, cancellation and prefetch consumption. */
export default function NavigationLink({ children, onNavigate, onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }: ComponentProps<typeof Link>) {
  const router = useRouter();
  const token = useRef<number | null>(null);
  const complete = useCallback(() => { if (token.current !== null) { endNavigation(token.current); token.current = null; } }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const href = typeof props.href === 'string' ? props.href : '';
  function cancel() { clearTimeout(timer.current); }
  function prepare() {
    cancel();
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType?.includes('2g')) return;
    if (href && changesRoute(href, location.href) && allowNavigationIntent(href)) router.prefetch(href, { kind: PrefetchKind.FULL });
  }
  useEffect(() => () => clearTimeout(timer.current), [href]);
  return <Link {...props} prefetch={false}
    onNavigate={event => {
      let prevented = false;
      onNavigate?.({ preventDefault: () => { prevented = true; event.preventDefault(); } });
      cancel();
      if (!prevented && href && changesRoute(href, location.href)) flushSync(() => { token.current = beginNavigation(); });
    }}
    onPointerEnter={event => { onPointerEnter?.(event); if (!event.defaultPrevented && event.pointerType === 'mouse') { cancel(); timer.current = setTimeout(prepare, 180); } }}
    onPointerLeave={event => { cancel(); onPointerLeave?.(event); }}
    onFocus={event => { onFocus?.(event); if (!event.defaultPrevented && event.currentTarget.matches(':focus-visible')) prepare(); }}
    onBlur={event => { cancel(); onBlur?.(event); }}
  ><Status onComplete={complete}>{children}</Status></Link>;
}
