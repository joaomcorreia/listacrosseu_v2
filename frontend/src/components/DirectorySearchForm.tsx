"use client";
import { useNavigationRouter as useRouter } from "@/hooks/useNavigationRouter";

import { FormEvent, useState } from "react";

import { normalizeLang } from "@/lib/lang";
import { sanitizeSearchValue } from "@/lib/searchValues";
import BusinessAutocompleteInput from "@/components/BusinessAutocompleteInput";

type Props = {
  lang: string;
  initialQuery?: string;
  initialLocation?: string;
  className?: string;
  singleField?: boolean;
  header?: boolean;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
};

const labels: Record<string, { query: string; location: string; submit: string }> = {
  en: { query: "What are you looking for?", location: "City or country", submit: "Search" },
  fr: { query: "Que recherchez-vous ?", location: "Ville ou pays", submit: "Rechercher" },
  de: { query: "Wonach suchen Sie?", location: "Stadt oder Land", submit: "Suchen" },
  es: { query: "¿Qué estás buscando?", location: "Ciudad o país", submit: "Buscar" },
  pt: { query: "O que procura?", location: "Cidade ou país", submit: "Pesquisar" },
  nl: { query: "Waar bent u naar op zoek?", location: "Stad of land", submit: "Zoeken" },
};

export default function DirectorySearchForm({
  lang,
  initialQuery = "",
  initialLocation = "",
  className = "",
  singleField = false,
  header = false,
  searchPlaceholder,
  searchAriaLabel,
}: Props) {
  const router = useRouter();
  const locale = normalizeLang(lang);
  const copy = labels[locale] || labels.en;
  const [query, setQuery] = useState(initialQuery);
  const [location, setLocation] = useState(initialLocation);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    const safeQuery = sanitizeSearchValue(query);
    const safeLocation = sanitizeSearchValue(location);
    if (safeQuery) params.set("q", safeQuery);
    if (safeLocation) params.set("location", safeLocation);
    const suffix = params.toString();
    router.push(`/${locale}/search${suffix ? `?${suffix}` : ""}`);
  }

  return (
    <form
      onSubmit={submit}
      className={header ? `grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 ${className}` : `grid gap-3 rounded-2xl bg-white/95 p-3 text-slate-900 shadow-xl ${singleField ? "pointer-events-auto grid-cols-[1fr_auto] rounded-full border border-white/30 bg-white/15 p-2 backdrop-blur-xl" : "sm:grid-cols-[1fr_1fr_auto]"} ${className}`}
      role="search"
      aria-label={copy.submit}
    >
      <label className="min-w-0">
        <span className="sr-only">{copy.query}</span>
        <BusinessAutocompleteInput
          value={query}
          onChange={setQuery}
          lang={locale}
          placeholder={singleField ? (searchPlaceholder || "Search businesses, services or places across Europe...") : copy.query}
          ariaLabel={singleField ? (searchAriaLabel || searchPlaceholder || "Search businesses, services or places across Europe") : copy.query}
          inputClassName={`w-full text-sm outline-none placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500/20 ${singleField && !header ? "rounded-full border-0 bg-transparent px-5 py-3.5 text-white placeholder:text-blue-100/80 focus:ring-white/30" : "rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 focus:border-blue-500"}`}
        />
      </label>
      {!singleField && <label className="min-w-0">
        <span className="sr-only">{copy.location}</span>
        <input
          type="search"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder={copy.location}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
        />
      </label>}
      <button
        type="submit"
        className={`flex items-center justify-center gap-2 text-sm font-semibold text-slate-900 transition hover:bg-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-300/60 ${singleField ? "h-11 w-11 rounded-full bg-amber-400 px-0" : "rounded-xl bg-amber-400 px-6 py-3"}`}
      >
        {singleField ? <><svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg><span className="sr-only">{copy.submit}</span></> : copy.submit}
      </button>
    </form>
  );
}
