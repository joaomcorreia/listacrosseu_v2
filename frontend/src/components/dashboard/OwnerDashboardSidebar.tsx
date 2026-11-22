'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, LogOut, Menu, X } from 'lucide-react';
import type { DashboardBusiness } from './DashboardPageClient';
import { OWNER_MICROSITE_SECTIONS, type OwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';

export type { OwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';

type Props = {
  lang: string;
  businesses: DashboardBusiness[];
  selectedBusinessId: number | null;
  panel: string;
  selectedSection: OwnerMicroSiteSection;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  onBusinessChange: (id: number) => void;
  onPanelChange: (panel: 'overview' | 'claimed-listing' | 'list-business' | 'settings') => void;
  onSectionChange: (section: OwnerMicroSiteSection) => void;
  onLogout: () => void;
};

export default function OwnerDashboardSidebar(props: Props) {
  const [micrositeOpen, setMicrositeOpen] = useState(props.panel === 'claimed-listing');
  const active = 'w-full rounded-lg bg-white/15 px-3 py-2 text-left text-sm font-bold text-white';
  const idle = 'w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white';
  const nav = <>
    <div className="mb-6 px-2 text-2xl font-black tracking-wide">ListAcrossEU</div>
    {props.businesses.length > 0 && <label className="mb-5 block px-2 text-xs font-bold uppercase tracking-wider text-slate-400">Your business<select aria-label="Select business" value={props.selectedBusinessId || ''} onChange={(event) => props.onBusinessChange(Number(event.target.value))} className="mt-2 min-h-11 w-full rounded-lg border border-white/20 bg-slate-800 px-3 text-sm font-semibold normal-case tracking-normal text-white"><option value="">Select business</option>{props.businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}</select></label>}
    <p className="mb-4 truncate px-2 text-sm font-bold text-white">{props.businesses.find(item => item.id === props.selectedBusinessId)?.name}</p>
    <nav aria-label="Owner dashboard" className="space-y-1">
      <button type="button" className={props.panel === 'overview' ? active : idle} onClick={() => props.onPanelChange('overview')}>Overview</button>
      <button type="button" aria-expanded={micrositeOpen} className={`${props.panel === 'claimed-listing' ? active : idle} flex items-center justify-between`} onClick={() => { setMicrositeOpen((value) => !value); props.onPanelChange('claimed-listing'); }}><span>MicroSite</span>{micrositeOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
      {micrositeOpen && <div className="ml-3 space-y-1 border-l border-white/15 pl-3">{OWNER_MICROSITE_SECTIONS.map((section) => <button key={section.id} aria-current={props.panel === "claimed-listing" && props.selectedSection === section.id ? "page" : undefined} type="button" className={props.panel === 'claimed-listing' && props.selectedSection === section.id ? active : idle} onClick={() => { props.onSectionChange(section.id); props.onPanelChange('claimed-listing'); }}>{section.label}</button>)}</div>}
      {props.selectedBusinessId && <a aria-current={props.panel === 'languages' ? 'page' : undefined} className={`block ${props.panel === 'languages' ? active : idle}`} href={`/${props.lang}/dashboard?business=${props.selectedBusinessId}&section=languages`}>Translations</a>}
      <button type="button" className={props.panel === 'list-business' ? active : idle} onClick={() => props.onPanelChange('list-business')}>List a business</button>
      <button type="button" className={props.panel === 'settings' ? active : idle} onClick={() => props.onPanelChange('settings')}>Settings</button>
      <button type="button" className={`${idle} mt-4 flex items-center gap-2`} onClick={props.onLogout}><LogOut size={16} />Log out</button>
    </nav>
  </>;
  return <>
    <button type="button" onClick={() => props.onMobileOpenChange(!props.mobileOpen)} className="fixed left-4 top-4 z-40 rounded-lg bg-slate-900 p-2 text-white shadow lg:hidden" aria-label={props.mobileOpen ? 'Close dashboard menu' : 'Open dashboard menu'}>{props.mobileOpen ? <X /> : <Menu />}</button>
    {props.mobileOpen && <button aria-label="Close dashboard menu" className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden" onClick={() => props.onMobileOpenChange(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 w-72 overflow-y-auto bg-neutral-900 px-4 py-7 text-white transition-transform lg:translate-x-0 ${props.mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="mb-4 flex justify-end lg:hidden"><button type="button" aria-label="Close dashboard menu" onClick={() => props.onMobileOpenChange(false)} className="rounded p-2 hover:bg-white/10"><X /></button></div>{nav}
    </aside>
  </>;
}
