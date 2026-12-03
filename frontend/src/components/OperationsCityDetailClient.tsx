"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";
import { localizedCityPath } from "@/lib/localized-routes";
import { OperationsNavigation } from "@/components/OperationsAreaClient";

type CityDetail = {
  id: number; name: string; slug: string; localized_slug?: string; localized_names?: Record<string, string>;
  image_url?: string | null; public_business_count: number; source_name?: string; source_url?: string;
  geonames_id?: number | null; latitude?: number | null; longitude?: number | null; population?: number | null;
  feature_code?: string; admin1_code?: string; admin2_code?: string; admin3_code?: string; admin4_code?: string;
  country: { id: number; name: string; slug: string; localized_slug?: string };
};

export default function OperationsCityDetailClient({ lang, cityId }: { lang: string; cityId: string }) {
  const [city, setCity] = useState<CityDetail | null>(null);
  const [name, setName] = useState("");
  const [localizedNames, setLocalizedNames] = useState("{}");
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const endpoint = `${PUBLIC_API_BASE_URL}/api/operations/cities/${encodeURIComponent(cityId)}/`;

  const loadCity = useCallback(async () => {
    const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || "City could not be loaded.");
    setCity(body); setName(body.name); setLocalizedNames(JSON.stringify(body.localized_names || {}, null, 2));
  }, [endpoint]);

  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/admin/auth/`, { credentials: "include", cache: "no-store" })
      .then((response) => response.json()).then((body) => setAuthorized(Boolean(body.authenticated && body.user?.is_staff))).catch(() => setAuthorized(false));
  }, []);
  useEffect(() => {
    if (authorized !== true) { setLoading(false); return; }
    loadCity().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "City could not be loaded.")).finally(() => setLoading(false));
  }, [authorized, loadCity]);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      let names: unknown;
      try { names = JSON.parse(localizedNames); } catch { throw new Error("Localized names must be valid JSON."); }
      const response = await djangoMutationFetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, localized_names: names }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "City could not be saved.");
      setCity(body); setName(body.name); setLocalizedNames(JSON.stringify(body.localized_names || {}, null, 2)); setMessage("City details saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "City could not be saved."); }
    finally { setBusy(false); }
  }

  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setError(""); setMessage("");
    const form = new FormData(); form.append("image", file);
    try {
      const response = await djangoMutationFetch(`${endpoint}media/`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "City image upload failed.");
      setCity(body); setMessage("City image updated.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "City image upload failed."); }
    finally { setBusy(false); }
  }

  async function removeImage() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await djangoMutationFetch(`${endpoint}media/`, { method: "DELETE" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "City image removal failed.");
      setCity(body); setMessage("City image removed.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "City image removal failed."); }
    finally { setBusy(false); }
  }

  if (authorized === null || loading) return <main className="p-8 text-slate-600">Loading city…</main>;
  if (!authorized) return <main className="p-8"><section className="mx-auto max-w-xl rounded-lg border border-red-200 bg-white p-8 text-center"><h1 className="text-xl font-bold">Operations access required</h1></section></main>;
  if (!city) return <main className="p-8"><p role="alert" className="text-red-800">{error || "City not found."}</p></main>;
  const publicUrl = localizedCityPath(lang, city.country.localized_slug || city.country.slug, city.localized_slug || city.slug);
  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px]"><header className="mb-5"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p><h1 className="mt-1 text-3xl font-bold">{city.name}</h1><p className="mt-1 text-sm text-slate-600">Canonical city location · {city.country.name}</p></header><OperationsNavigation lang={lang} active="Popular Cities" /><div className="my-5 flex flex-wrap items-center justify-between gap-3"><Link href={`/${lang}/admin/operations/popular-cities`} className="text-sm font-semibold text-blue-700 hover:underline">← Cities in {city.country.name}</Link><a href={publicUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-blue-700 hover:underline">Open public city page ↗</a></div>{error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}{message && <p role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}<div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]"><section className="space-y-5"><form onSubmit={save} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">City identity</h2><p className="mb-4 text-sm text-slate-600">Edits apply to this existing city record. Public routing slugs remain stable.</p><label className="block text-sm font-medium">Name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required className="mt-1 block w-full rounded border border-slate-300 px-3 py-2" /></label><label className="mt-4 block text-sm font-medium">Localized names <span className="font-normal text-slate-500">(JSON language-code/name pairs)</span><textarea value={localizedNames} onChange={(event) => setLocalizedNames(event.target.value)} rows={5} className="mt-1 block w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm" /></label><button disabled={busy} className="mt-4 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save city details</button></form><section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">Canonical city image</h2><p className="mb-4 text-sm text-slate-600">Used on the public city page and city discovery cards. Upload or replace an image; no image is generated automatically.</p><div className="flex min-h-48 items-center justify-center overflow-hidden rounded bg-slate-100">{city.image_url ? (// eslint-disable-next-line @next/next/no-img-element
      <img src={city.image_url} alt={`${city.name} city image`} className="max-h-80 w-full object-cover" />) : <span className="text-sm text-slate-500">No city image set. Public pages use their current fallback.</span>}</div><div className="mt-4 flex flex-wrap gap-3"><label className="cursor-pointer rounded border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">{city.image_url ? "Replace image" : "Upload image"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(event) => { void upload(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>{city.image_url && <button type="button" disabled={busy} onClick={() => void removeImage()} className="rounded border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Remove image</button>}</div><p className="mt-2 text-xs text-slate-500">JPEG, PNG or WebP · maximum 8 MB.</p></section></section><aside className="space-y-5"><section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-lg font-bold">Location and coverage</h2><dl className="mt-3 space-y-3 text-sm"><div><dt className="text-slate-500">Public businesses</dt><dd className="font-semibold">{city.public_business_count.toLocaleString()}</dd></div><div><dt className="text-slate-500">Public URL</dt><dd className="break-all"><a className="text-blue-700 hover:underline" target="_blank" rel="noreferrer" href={publicUrl}>{publicUrl}</a></dd></div><div><dt className="text-slate-500">Source</dt><dd>{city.source_name || "Not recorded"}{city.source_url && <> · <a href={city.source_url} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Source details</a></>}</dd></div><div><dt className="text-slate-500">GeoNames ID</dt><dd>{city.geonames_id || "—"}</dd></div><div><dt className="text-slate-500">Coordinates</dt><dd>{city.latitude != null && city.longitude != null ? `${city.latitude}, ${city.longitude}` : "—"}</dd></div><div><dt className="text-slate-500">Population</dt><dd>{city.population?.toLocaleString() || "—"}</dd></div><div><dt className="text-slate-500">Administrative codes</dt><dd>{[city.admin1_code, city.admin2_code, city.admin3_code, city.admin4_code].filter(Boolean).join(" · ") || "—"}</dd></div></dl></section><section className="rounded-lg border border-dashed border-slate-300 bg-white p-5"><h2 className="text-lg font-bold">Content sections</h2><p className="mt-2 text-sm text-slate-600">Sections continue to live in the existing CMS Page and Section records. City ownership labels are being clarified in Django admin; a dedicated section editor is not part of this management area yet.</p></section></aside></div></div></main>;
}
