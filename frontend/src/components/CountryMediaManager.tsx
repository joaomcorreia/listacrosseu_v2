"use client";

import { useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";

type CountryMedia = { id: number; name: string; code?: string; image_url?: string | null };

export default function CountryMediaManager() {
  const [countries, setCountries] = useState<CountryMedia[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/operations/countries/media/`, { credentials: "include", cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("Country media could not be loaded."); return response.json() as Promise<CountryMedia[]>; })
      .then(setCountries)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Country media could not be loaded."));
  }, []);

  async function upload(country: CountryMedia, file: File | undefined) {
    if (!file) return;
    setBusy(country.id); setError("");
    const form = new FormData(); form.append("image", file);
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/countries/${country.id}/media/`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Country image upload failed.");
      setCountries((current) => current.map((item) => item.id === country.id ? body : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Country image upload failed."); }
    finally { setBusy(null); }
  }

  async function remove(country: CountryMedia) {
    setBusy(country.id); setError("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/countries/${country.id}/media/`, { method: "DELETE" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Country image removal failed.");
      setCountries((current) => current.map((item) => item.id === country.id ? body : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Country image removal failed."); }
    finally { setBusy(null); }
  }

  return <section className="mt-8 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="country-media-heading">
    <div className="mb-4"><h2 id="country-media-heading" className="text-xl font-bold text-slate-950">Country Media</h2><p className="mt-1 text-sm text-slate-600">Upload the optional image used by public CountryCards.</p></div>
    {error && <p className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {countries.map((country) => <article key={country.id} className="rounded-lg border border-slate-200 p-3"><div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded bg-slate-100">{country.image_url ? ( // eslint-disable-next-line @next/next/no-img-element
        <img src={country.image_url} alt={`${country.name} current`} className="h-full w-full object-cover" />
      ) : <span className="text-4xl text-slate-400" aria-hidden="true">🌍</span>}</div><div className="flex items-center justify-between gap-2"><div><h3 className="font-semibold text-slate-900">{country.name}</h3><p className="text-xs text-slate-500">{country.code || ""}</p></div><label className="cursor-pointer rounded border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50">{country.image_url ? "Replace image" : "Upload image"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy === country.id} onChange={(event) => { void upload(country, event.target.files?.[0]); event.currentTarget.value = ""; }} /></label></div>{country.image_url && <button type="button" disabled={busy === country.id} onClick={() => { void remove(country); }} className="mt-3 text-xs font-semibold text-red-700 hover:underline disabled:opacity-50">Remove image</button>}</article>)}
    </div>
  </section>;
}
