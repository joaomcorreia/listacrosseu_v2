"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";
import { OperationsNavigation } from "@/components/OperationsAreaClient";

type CityRow = {
  id: number; name: string; localized_name: string; slug: string; localized_slug: string;
  country: { name: string; localized_name: string; slug: string; localized_slug: string };
  public_business_count: number; image_url: string | null; has_image: boolean; order: number | null;
};
type Data = { selected: CityRow[]; matches: CityRow[]; max_cities: number };
const api = `${PUBLIC_API_BASE_URL}/api/operations/homepage-popular-cities/`;
const control = "rounded border border-slate-300 bg-white px-3 py-2 text-sm";

async function readResponse(response: Response): Promise<Data> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || "Popular Cities could not be saved.");
  return body as Data;
}

export default function PopularCitiesManager({ lang }: { lang: string }) {
  const [selected, setSelected] = useState<CityRow[]>([]);
  const [matches, setMatches] = useState<CityRow[]>([]);
  const [maxCities, setMaxCities] = useState(24);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (search: string, signal?: AbortSignal) => {
    const response = await fetch(`${api}?lang=${encodeURIComponent(lang)}&q=${encodeURIComponent(search)}`, { credentials: "include", cache: "no-store", signal });
    const body = await readResponse(response);
    setSelected(body.selected); setMatches(body.matches); setMaxCities(body.max_cities);
  }, [lang]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true); setError("");
      void load(query.trim(), controller.signal).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Popular Cities could not be loaded.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, query]);

  async function save(next: CityRow[], message: string) {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(api, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city_ids: next.map((city) => city.id) }) });
      const body = await readResponse(response);
      setSelected(body.selected); setMatches(body.matches); setNotice(message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Popular Cities could not be saved.");
      try { await load(query.trim()); } catch { /* Preserve the initial error. */ }
    } finally { setSaving(false); }
  }

  function reorder(index: number, direction: -1 | 1) {
    const to = index + direction;
    if (to < 0 || to >= selected.length) return;
    const next = [...selected]; [next[index], next[to]] = [next[to], next[index]];
    void save(next, "Popular Cities order saved.");
  }

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px]">
    <header className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p><h1 className="mt-1 text-3xl font-bold">Popular Cities</h1><p className="mt-1 text-sm text-slate-600">Choose and order existing canonical cities for the homepage. City records and images remain managed in Cities.</p></header>
    <OperationsNavigation lang={lang} active="Popular Cities" />
    {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-bold">Selected cities <span className="text-sm font-normal text-slate-500">({selected.length}; target around 8, maximum {maxCities})</span></h2>
      <p className="mt-1 text-sm text-slate-600">The homepage uses each city’s canonical public page and Operations image. No city content is copied.</p>
      <ol className="mt-4 divide-y divide-slate-100">
        {selected.map((city, index) => <li key={city.id} className="flex flex-wrap items-center gap-3 py-3">
          <span className="w-8 text-sm font-bold text-slate-500">{index + 1}.</span>
          <div className="min-w-48 flex-1"><Link href={`/${lang}/admin/operations/cities/${city.id}`} className="font-semibold text-blue-800 hover:underline focus-visible:outline focus-visible:outline-2">{city.localized_name || city.name}</Link><p className="text-xs text-slate-600">{city.country.localized_name || city.country.name} · {city.public_business_count.toLocaleString()} public businesses · {city.has_image ? "Canonical image set" : "Safe image fallback"}</p></div>
          <Link href={`/${lang}/admin/operations/cities/${city.id}`} className="text-sm font-semibold text-blue-700 hover:underline">Manage city</Link>
          <button type="button" disabled={saving || index === 0} onClick={() => reorder(index, -1)} aria-label={`Move ${city.localized_name || city.name} up`} className={`${control} disabled:opacity-40`}>Move up</button>
          <button type="button" disabled={saving || index === selected.length - 1} onClick={() => reorder(index, 1)} aria-label={`Move ${city.localized_name || city.name} down`} className={`${control} disabled:opacity-40`}>Move down</button>
          <button type="button" disabled={saving} onClick={() => void save(selected.filter((item) => item.id !== city.id), `${city.name} removed from the homepage.`)} className={`${control} text-red-700 disabled:opacity-40`}>Remove</button>
        </li>)}
        {!loading && selected.length === 0 && <li className="py-6 text-sm text-slate-500">No cities are selected. Search below to configure the homepage.</li>}
      </ol>
    </section>
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <label htmlFor="popular-city-search" className="block text-lg font-bold">Add an existing city</label>
      <input id="popular-city-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search city or country" className="mt-3 w-full rounded border border-slate-300 px-3 py-2 text-sm sm:max-w-xl" />
      <ul className="mt-3 divide-y divide-slate-100">{matches.map((city) => <li key={city.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-48 flex-1"><span className="font-semibold">{city.localized_name || city.name}</span><p className="text-xs text-slate-600">{city.country.localized_name || city.country.name} · {city.public_business_count.toLocaleString()} public businesses · {city.has_image ? "Canonical image set" : "Safe image fallback"}</p></div><button type="button" disabled={saving || selected.length >= maxCities} onClick={() => void save([...selected, city], `${city.name} added to the homepage.`)} className={`${control} font-semibold text-blue-800 disabled:opacity-40`}>Add city</button></li>)}
        {!loading && query && matches.length === 0 && <li className="py-5 text-sm text-slate-500">No unselected canonical cities match this search.</li>}
      </ul>
    </section>
  </div></main>;
}
