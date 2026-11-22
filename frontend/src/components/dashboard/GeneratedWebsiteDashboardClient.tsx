'use client';
import { getGeneratedWebsiteUiCopy } from '@/i18n/translations';
/** Closed product state. The server gate mounts the shared engine separately. */
export default function GeneratedWebsiteDashboardClient({lang}:{lang:string;businessId?:string}) {
 const copy=getGeneratedWebsiteUiCopy(lang);
 return <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm"><h1 className="text-3xl font-black">{copy.website}</h1><p className="mt-4 text-slate-600">{copy.comingSoon}</p></section>;
}
