"use client";

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { beginNavigation, changesRoute, completeNavigationAt, endNavigation, navigationSnapshot } from '@/lib/navigation-state';

export default function NavigationCompletion() {
  const pathname = usePathname(), search = useSearchParams().toString();
  // Compare the committed URL in the same encoding used when navigation began.
  // useSearchParams().toString() can normalize %20 to + on the source route.
  useEffect(() => { completeNavigationAt(window.location.pathname + window.location.search); }, [pathname, search]);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
      if (changesRoute(anchor.href, location.href)) beginNavigation();
    };
    const restored = () => { const token = navigationSnapshot(); if (token !== null) endNavigation(token); };
    document.addEventListener('click', click);
    window.addEventListener('pageshow', restored);
    return () => { document.removeEventListener('click', click); window.removeEventListener('pageshow', restored); };
  }, []);
  return null;
}
