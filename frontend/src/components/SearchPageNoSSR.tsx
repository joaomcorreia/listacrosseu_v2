"use client";

import dynamic from "next/dynamic";

const SearchPageClient = dynamic(() => import("@/components/SearchPageClient"), {
  ssr: false,
  loading: () => <div className="mx-auto max-w-6xl px-4 py-16 text-slate-600">Loading search…</div>,
});

export default function SearchPageNoSSR({ initialLang, claimableOnly = false }: { initialLang: string; claimableOnly?: boolean }) {
  return <SearchPageClient initialLang={initialLang} claimableOnly={claimableOnly} />;
}
