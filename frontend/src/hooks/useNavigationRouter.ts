"use client";
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { beginNavigation, changesRoute, endNavigation } from '@/lib/navigation-state';

export function useNavigationRouter() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const token = useRef<number | null>(null);
  useEffect(() => { if (!pending && token.current !== null) { endNavigation(token.current); token.current = null; } }, [pending]);
  return { ...router, push: (href: string, options?: Parameters<typeof router.push>[1]) => {
    if (changesRoute(href, location.href)) flushSync(() => { token.current = beginNavigation(); });
    startTransition(() => router.push(href, options));
  } };
}
