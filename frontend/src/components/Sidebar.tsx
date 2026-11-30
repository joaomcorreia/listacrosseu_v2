"use client";

import { useParams } from "next/navigation";
import Link from "@/components/NavigationLink";
import { normalizeLang } from "@/lib/lang";
import AdPlaceholder from "./ads/AdPlaceholder";
import SidebarAdSlot from "./ads/SidebarAdSlot";
import { resolveSidebarContent, type SidebarContext } from '@/lib/sidebar-content';
import { publicActionHref } from '@/lib/public-actions';
import { GENERATED_WEBSITES_ENABLED } from '@/lib/env.public';

export default function Sidebar({
  content,
  context,
}: {
  content?: "ads" | "business-detail" | "custom";
  context?: SidebarContext;
}) {
  const params = useParams();
  const lang = normalizeLang(String(params?.lang || "en"));
  const resolved = resolveSidebarContent(context);
  const visibleLinks = GENERATED_WEBSITES_ENABLED
    ? resolved.links
    : resolved.links.filter(([label, href]) => !/pricing|generated website|business website/i.test(`${label} ${href}`));
  const visibleBody = !GENERATED_WEBSITES_ENABLED && /generated website/i.test(resolved.body)
    ? "Browse businesses and list your own for free."
    : resolved.body;

  if (content === "ads") {
    return (
      <div className="space-y-5 lg:sticky lg:top-24">
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">List Your Business Free</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Add your business to ListAcrossEU and create a free public listing.
          </p>
          <Link
            href={publicActionHref(lang, 'LIST_BUSINESS')}
            className="mt-4 inline-flex w-full items-center justify-center rounded-md bg-blue-700 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-blue-800"
          >
            List Your Business Free
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Claim Your Business</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Manage your public business information and keep your listing up to date.</p>
          <Link href={`/${lang}/claim`} className="mt-4 inline-flex w-full items-center justify-center rounded-md bg-slate-900 px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-slate-800">Claim Your Business</Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">How ListAcrossEU Works</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Learn how businesses are listed, discovered and claimed.</p>
          <Link href={`/${lang}/how-it-works`} className="mt-4 inline-flex w-full items-center justify-center rounded-md border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-slate-800 transition hover:bg-slate-50">How it works</Link>
        </div>

        <nav aria-label="Directory links" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">{resolved.heading}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{visibleBody}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {visibleLinks.map(([label, href]) => (
              <li key={href + label}>
                <Link href={href.startsWith('/') ? `/${lang}${href}` : href} className="text-blue-700 hover:text-blue-900 hover:underline">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <AdPlaceholder variant="sidebar" />
      </div>
    );
  }

  if (content === "business-detail") {
    return (
      <div className="sticky top-24">
        <SidebarAdSlot />
      </div>
    );
  }

  return null;
}
