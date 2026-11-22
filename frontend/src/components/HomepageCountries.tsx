'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { GeographicCountry } from '@/lib/geographic-index';
import { useCardInView } from '@/components/CardImage';

const Context=createContext<{lang:string;countries:GeographicCountry[]}|null>(null);
export function HomepageCountries({lang,countries,children}:{lang:string;countries:GeographicCountry[];children:ReactNode}) {
  return <Context.Provider value={{lang,countries}}>{children}</Context.Provider>;
}
export function useHomepageCountries(lang:string) {
  const value=useContext(Context);
  return value?.lang===lang?value.countries:undefined;
}

/** Defer optional client requests on Home, preserving their existing SSR markup. */
export function useDeferredHomepageData() {
  const homepage=useContext(Context);
  const {ref,visible}=useCardInView();
  return {ref,ready:homepage===null||visible};
}
