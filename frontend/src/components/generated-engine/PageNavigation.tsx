'use client';
import { createContext, useContext } from 'react';
import type { SitePage } from './pages';
export type PageNavigation = { pages: SitePage[]; current: SitePage; href: (path: string) => string };
export const PageNavigationContext = createContext<PageNavigation | null>(null);
export const usePageNavigation = () => useContext(PageNavigationContext);
