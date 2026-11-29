'use client';



import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import DashboardLanguageControl from './DashboardLanguageControl';
import type { DashboardBusiness } from './DashboardPageClient';
import { getDashboardUiCopy } from '@/i18n/translations';
import type { OwnerMicroSiteSection as RegistryOwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';

export type { OwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';
export type MicroSiteSection = RegistryOwnerMicroSiteSection;

type Props = {
  lang: string;
  selectedBusinessId: number | null;
  businesses?: DashboardBusiness[];
  panel?: string;
  isStaff?: boolean;
  microSiteSection?: string;
  onLogout?: () => void;
  onNavigate?: () => void;
};

function dashboardUrl(lang: string, businessId: number | null, section: string, microSiteSection?: string) {
  const query = new URLSearchParams({ section });
  if (businessId) query.set('business', String(businessId));
  if (microSiteSection) query.set('micrositeSection', microSiteSection);
  return `/${lang}/dashboard?${query.toString()}`;
}

export default function OwnerDashboardSidebar({ lang, selectedBusinessId, businesses: providedBusinesses, panel = 'overview', microSiteSection = 'business', isStaff = false, onLogout, onNavigate }: Props) {

  const router = useRouter();
  const copy = getDashboardUiCopy(lang);
  const label = (key: string, fallback: string) => String(copy[key] || fallback);
  const [businesses, setBusinesses] = useState<DashboardBusiness[]>(providedBusinesses || []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileSidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (providedBusinesses) { setBusinesses(providedBusinesses); return; }
    const controller = new AbortController();
    fetch('/api/dashboard/businesses/', { credentials: 'include', cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error('Business list unavailable'); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) setBusinesses(Array.isArray(data.results) ? data.results : []); })
      .catch(() => { if (!controller.signal.aborted) setBusinesses([]); });
    return () => controller.abort();
  }, [providedBusinesses]);

  const selectedBusiness = businesses.find((item) => item.id === selectedBusinessId) || null;

  useEffect(() => {
    if (!mobileOpen) return;
    mobileSidebarRef.current?.querySelector<HTMLElement>('button, a, select')?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMobileOpen(false); mobileTriggerRef.current?.focus(); return; }
      if (event.key !== 'Tab' || !mobileSidebarRef.current) return;
      const items = Array.from(mobileSidebarRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), select:not(:disabled)')).filter((item) => item.offsetParent !== null);
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  const closeMobile = () => { setMobileOpen(false); onNavigate?.(); };
  const changeBusiness = (value: string) => {
    const id = Number(value);
    if (!Number.isInteger(id) || !businesses.some((business) => business.id === id)) return;
    closeMobile();
    window.location.assign(dashboardUrl(lang, id, panel === 'edit-microsite' ? 'edit-microsite' : panel, microSiteSection));
  };
  const logout = async () => {
    if (onLogout) { onLogout(); return; }
    try {
      const auth = await fetch('/api/dashboard/auth/', { credentials: 'include', cache: 'no-store' }).then((response) => response.json());
      const csrf = auth.csrfToken || document.cookie.split(';').map((part) => part.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || '';
      const response = await fetch('/api/dashboard/logout/', { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrf } });
      if (response.ok) router.push(`/${lang}`);
    } catch { /* Leave the authenticated page intact when logout is unavailable. */ }
  };

  const routeLink = (title: string, section: string, active: boolean) => <a onClick={closeMobile} href={dashboardUrl(lang, selectedBusinessId, section)} aria-current={active ? 'page' : undefined} className={`block min-h-11 rounded-lg px-3 py-2.5 text-sm font-semibold ${active ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>{title}</a>;
  const sidebar = (suffix: 'desktop' | 'mobile') => <div className="flex h-full min-h-0 flex-col">
    <a onClick={closeMobile} href={dashboardUrl(lang, selectedBusinessId, 'overview')} className="mb-5 block px-3 text-xl font-black tracking-wide text-white">ListAcrossEU</a>
    {businesses.length > 1 && <label className="mb-4 block px-2 text-xs font-bold uppercase tracking-wide text-slate-400">My Businesses<select aria-label="My Businesses" value={selectedBusinessId || ''} onChange={(event) => changeBusiness(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-slate-600 bg-neutral-800 px-3 text-sm font-semibold normal-case tracking-normal text-white"><option value="" disabled>Select a business</option>{businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}</select></label>}
    {selectedBusiness && <div className="mb-3 truncate px-3 text-sm font-semibold text-slate-300" title={selectedBusiness.name}>{selectedBusiness.name}</div>}
    <nav aria-label="Owner dashboard" className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
      {routeLink(label('overview', 'Overview'), 'overview', panel === 'overview')}
      {routeLink(label('addBusiness', 'Add Your Business'), 'list-business', panel === 'list-business')}
      {routeLink(label('editListing', 'Edit Listing'), 'claimed-listing', panel === 'claimed-listing')}
      {routeLink(label('microSite', 'Edit MicroSite'), 'edit-microsite', panel === 'edit-microsite')}
      {routeLink(label('translationsNav', 'Translations'), 'languages', panel === 'languages')}
      {routeLink(label('accountSettings', 'Account Settings'), 'settings', panel === 'settings')}
      {isStaff && <a onClick={closeMobile} href={`/${lang}/staff-mfa`} className="block min-h-11 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white">Staff MFA Security</a>}
      <a onClick={closeMobile} href={`/${lang}/how-it-works`} className="block min-h-11 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white">{label('help', 'Help')}</a>
    </nav>
    <button type="button" onClick={() => void logout()} className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-bold text-slate-300 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" aria-hidden="true" />Logout</button>
    <DashboardLanguageControl lang={lang} />
  </div>;

  return <>
    <button ref={mobileTriggerRef} type="button" onClick={() => setMobileOpen(true)} aria-label={label('openNavigation', 'Open dashboard navigation')} aria-expanded={mobileOpen} className="fixed left-3 top-3 z-40 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-neutral-900 text-white shadow lg:hidden"><Menu aria-hidden="true" /></button>
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-hidden bg-neutral-900 px-3 py-6 text-white lg:block"><div className="h-full overflow-hidden">{sidebar('desktop')}</div></aside>
    {mobileOpen && <><button type="button" aria-label="Close dashboard navigation" onClick={() => { setMobileOpen(false); mobileTriggerRef.current?.focus(); }} className="fixed inset-0 z-40 bg-black/50 lg:hidden" /><aside ref={mobileSidebarRef} role="dialog" aria-modal="true" aria-label="Owner dashboard navigation" className="fixed inset-y-0 left-0 z-50 w-[min(20rem,88vw)] overflow-hidden bg-neutral-900 px-3 py-6 text-white shadow-xl lg:hidden"><div className="mb-2 flex justify-end"><button type="button" aria-label="Close dashboard navigation" onClick={() => { setMobileOpen(false); mobileTriggerRef.current?.focus(); }} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white hover:bg-white/10"><X aria-hidden="true" /></button></div><div className="h-[calc(100%-3rem)] overflow-hidden">{sidebar('mobile')}</div></aside></>}
  </>;
}
