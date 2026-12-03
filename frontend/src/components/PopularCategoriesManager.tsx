"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";
import { localizedCategoryPath } from "@/lib/localized-routes";
import { OperationsNavigation } from "@/components/OperationsAreaClient";
import { DEFAULT_DIRECTORY_CARD_LAYOUTS, type DirectoryCardLayouts, type DirectoryCardType } from "@/lib/directory-card-layout";

type PopularCategoryRow = {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  parent_name: string | null;
  business_count: number;
  selected: boolean;
  order: number | null;
  icon_url: string | null;
  card_image_url?: string | null;
  card_appearance?: CategoryAppearance;
  card_overrides?: Partial<CategoryAppearance>;
};
type CategoryAppearance = { mode: "solid" | "gradient" | "image"; background_color: string; gradient_color: string; overlay_color: string; overlay_opacity: number; text_color: string; border_color: string; border_width: number };
type ManagerResponse = { selected: PopularCategoryRow[]; matches: PopularCategoryRow[]; max_categories: number };

const api = `${PUBLIC_API_BASE_URL}/api/operations/homepage-popular-categories/`;
const control = "rounded border border-slate-300 bg-white px-3 py-2 text-sm";
const defaultAppearance: CategoryAppearance = { mode: "gradient", background_color: "#f8fafc", gradient_color: "#eef2ff", overlay_color: "#0f172a", overlay_opacity: 0, text_color: "#0f172a", border_color: "#cbd5e1", border_width: 1 };

function AppearanceEditor({ value, onChange, onSave, onReset, saving, resetLabel = "Use inherited defaults" }: { value: CategoryAppearance; onChange: (value: CategoryAppearance) => void; onSave: () => void; onReset?: () => void; saving: boolean; resetLabel?: string }) {
  const colorField = (label: string, key: "background_color" | "gradient_color" | "overlay_color" | "text_color" | "border_color") => <label className="flex items-center gap-2 text-xs font-medium">{label}<input type="color" value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.value })} /></label>;
  return <div className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
    <label className="text-xs font-medium">Background<select className={`${control} mt-1 block w-full`} value={value.mode} onChange={(event) => onChange({ ...value, mode: event.target.value as CategoryAppearance["mode"] })}><option value="solid">Solid colour</option><option value="gradient">Gradient</option><option value="image">Category image</option></select></label>
    {colorField("Background", "background_color")}{value.mode === "gradient" && colorField("Gradient end", "gradient_color")}{colorField("Overlay", "overlay_color")}
    <label className="text-xs font-medium">Overlay opacity<input className={`${control} mt-1 block w-full`} type="number" min="0" max="0.8" step="0.05" value={value.overlay_opacity} onChange={(event) => onChange({ ...value, overlay_opacity: Math.max(0, Math.min(0.8, Number(event.target.value) || 0)) })} /></label>
    {colorField("Text", "text_color")}{colorField("Border", "border_color")}
    <label className="text-xs font-medium">Border width<input className={`${control} mt-1 block w-full`} type="number" min="0" max="8" value={value.border_width} onChange={(event) => onChange({ ...value, border_width: Math.max(0, Math.min(8, Number(event.target.value) || 0)) })} /></label>
    <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4"><button type="button" className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} onClick={onSave}>Save appearance</button>{onReset && <button type="button" className={control} disabled={saving} onClick={onReset}>{resetLabel}</button>}</div>
  </div>;
}

async function responseBody(response: Response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || "Popular Categories could not be saved.");
  return body;
}

export default function PopularCategoriesManager({ lang }: { lang: string }) {
  const [selected, setSelected] = useState<PopularCategoryRow[]>([]);
  const [matches, setMatches] = useState<PopularCategoryRow[]>([]);
  const [maxCategories, setMaxCategories] = useState(24);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [globalAppearance, setGlobalAppearance] = useState<CategoryAppearance>(defaultAppearance);
  const [cardLayouts, setCardLayouts] = useState<DirectoryCardLayouts>(DEFAULT_DIRECTORY_CARD_LAYOUTS);
  const [editingAppearance, setEditingAppearance] = useState<number | null>(null);
  const [categoryAppearance, setCategoryAppearance] = useState<CategoryAppearance>(defaultAppearance);

  const load = useCallback(async (search: string, signal?: AbortSignal) => {
    const response = await fetch(`${api}?q=${encodeURIComponent(search)}`, { credentials: "include", cache: "no-store", signal });
    const body = await responseBody(response) as ManagerResponse;
    setSelected(body.selected);
    setMatches(body.matches);
    setMaxCategories(body.max_categories);
      const defaultsResponse = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/category-card-appearance/`, { credentials: "include", cache: "no-store", signal });
      const defaultsBody = await responseBody(defaultsResponse) as { appearance?: Partial<CategoryAppearance> };
      setGlobalAppearance({ ...defaultAppearance, ...defaultsBody.appearance });
      const layoutsResponse = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/directory-card-layouts/`, { credentials: "include", cache: "no-store", signal });
      const layoutsBody = await responseBody(layoutsResponse) as { layouts?: DirectoryCardLayouts };
      if (layoutsBody.layouts) setCardLayouts(layoutsBody.layouts);
  }, []);

  async function saveCardLayouts() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/directory-card-layouts/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layouts: cardLayouts }) });
      const body = await responseBody(response) as { layouts: DirectoryCardLayouts };
      setCardLayouts(body.layouts); setNotice("Directory card dimensions saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Directory card dimensions could not be saved."); }
    finally { setSaving(false); }
  }

  async function resetCardLayouts() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/directory-card-layouts/`, { method: "DELETE" });
      const body = await responseBody(response) as { layouts: DirectoryCardLayouts };
      setCardLayouts(body.layouts); setNotice("Directory card dimensions reset to defaults.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Directory card dimensions could not be reset."); }
    finally { setSaving(false); }
  }

  async function saveGlobalAppearance() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/category-card-appearance/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appearance: globalAppearance }) });
      await responseBody(response); setNotice("Global category card defaults saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Category card defaults could not be saved."); }
    finally { setSaving(false); }
  }

  async function saveCategoryAppearance(category: PopularCategoryRow) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/categories/${category.id}/card-appearance/`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appearance: categoryAppearance }) });
      const body = await responseBody(response) as { appearance: CategoryAppearance };
      setSelected((rows) => rows.map((row) => row.id === category.id ? { ...row, card_overrides: body.appearance } : row));
      setEditingAppearance(null); setNotice(`${category.name} appearance saved.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Category appearance could not be saved."); }
    finally { setSaving(false); }
  }

  async function resetCategoryAppearance(category: PopularCategoryRow) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/categories/${category.id}/card-appearance/`, { method: "DELETE" });
      await responseBody(response);
      setSelected((rows) => rows.map((row) => row.id === category.id ? { ...row, card_overrides: {} } : row));
      setEditingAppearance(null); setNotice(`${category.name} now inherits global defaults.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Category defaults could not be restored."); }
    finally { setSaving(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void load(query.trim(), controller.signal).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Popular Categories could not be loaded.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, query]);

  async function saveSelection(next: PopularCategoryRow[], success: string) {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(api, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category_ids: next.map((row) => row.id) }),
      });
      const body = await responseBody(response) as ManagerResponse;
      setSelected(body.selected); setMatches(body.matches); setNotice(success);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Popular Categories could not be saved.");
      try { await load(query.trim()); } catch { /* Keep the original error visible. */ }
    } finally { setSaving(false); }
  }

  function add(category: PopularCategoryRow) {
    if (selected.some((item) => item.id === category.id) || selected.length >= maxCategories) return;
    void saveSelection([...selected, category], `${category.name} added to the homepage set.`);
  }

  function remove(category: PopularCategoryRow) {
    void saveSelection(selected.filter((item) => item.id !== category.id), `${category.name} removed from the homepage set.`);
  }

  function reorder(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= selected.length) return;
    const next = [...selected];
    [next[index], next[target]] = [next[target], next[index]];
    void saveSelection(next, "Popular Categories order saved.");
  }

  async function uploadIcon(category: PopularCategoryRow, file: File) {
    setSaving(true); setError(""); setNotice("");
    const form = new FormData(); form.set("icon", file);
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/categories/${category.id}/icon/`, { method: "POST", body: form });
      const body = await responseBody(response) as { icon_url: string | null };
      setSelected((rows) => rows.map((row) => row.id === category.id ? { ...row, icon_url: body.icon_url } : row));
      setMatches((rows) => rows.map((row) => row.id === category.id ? { ...row, icon_url: body.icon_url } : row));
      setNotice(`${category.name} icon saved as an optimized WebP.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Category icon could not be saved."); }
    finally { setSaving(false); }
  }

  async function removeIcon(category: PopularCategoryRow) {
    if (saving) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/categories/${category.id}/icon/`, { method: "DELETE" });
      const body = await responseBody(response) as { icon_url: string | null };
      setSelected((rows) => rows.map((row) => row.id === category.id ? { ...row, icon_url: body.icon_url } : row));
      setMatches((rows) => rows.map((row) => row.id === category.id ? { ...row, icon_url: body.icon_url } : row));
      setNotice(`${category.name} icon removed; the homepage fallback is active.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Category icon could not be removed."); }
    finally { setSaving(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-[1600px]">
        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p>
          <h1 className="mt-1 text-3xl font-bold">Popular Categories</h1>
          <p className="mt-1 text-sm text-slate-600">Choose and order canonical categories for the homepage carousel. Category photography remains unchanged.</p>
        </header>
        <OperationsNavigation lang={lang} active="Popular Categories" />
        {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="category-card-defaults-heading">
          <h2 id="category-card-defaults-heading" className="text-xl font-bold">Directory category card defaults</h2>
          <p className="mt-1 text-sm text-slate-600">Set the appearance inherited across category, country, city, and search directory cards. Category image mode uses that category’s existing card image.</p>
          <AppearanceEditor value={globalAppearance} onChange={setGlobalAppearance} onSave={() => void saveGlobalAppearance()} saving={saving} />
        </section>

        <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="directory-card-size-heading">
          <h2 id="directory-card-size-heading" className="text-xl font-bold">Directory card dimensions</h2>
          <p className="mt-1 text-sm text-slate-600">Set responsive shared sizing for the country city, popular business type, and European Markets cards. Minimum widths shrink to the available mobile width.</p>
          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            {([
              ["country_cities", "Cities in this country"],
              ["popular_business_types", "Popular Business Types"],
              ["european_markets", "Explore businesses across Europe"],
            ] as [DirectoryCardType, string][]).map(([cardType, label]) => (
              <fieldset key={cardType} className="min-w-0 rounded-lg border border-slate-200 p-3">
                <legend className="px-1 text-sm font-semibold">{label}</legend>
                <div className="grid grid-cols-2 gap-3">
                  {([ ["min_width", "Minimum width", 180, 360], ["min_height", "Minimum height", 100, 500], ["padding", "Internal padding", 8, 40], ["gap", "Card gap", 8, 32] ] as ["min_width" | "min_height" | "padding" | "gap", string, number, number][]).map(([key, fieldLabel, min, max]) => (
                    <label key={key} className="text-xs font-medium text-slate-700">{fieldLabel} (px)
                      <input className={`${control} mt-1 block w-full`} type="number" min={min} max={max} step="1" value={cardLayouts[cardType][key]} onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isInteger(next) || next < min || next > max) return;
                        setCardLayouts((current) => ({ ...current, [cardType]: { ...current[cardType], [key]: next } }));
                      }} />
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving} onClick={() => void saveCardLayouts()}>Save dimensions</button>
            <button type="button" className={control} disabled={saving} onClick={() => void resetCardLayouts()}>Reset to default dimensions</button>
          </div>
        </section>

        <section aria-labelledby="selected-popular-categories" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 id="selected-popular-categories" className="text-xl font-bold">Homepage set</h2><p className="mt-1 text-sm text-slate-600">{selected.length} of {maxCategories} maximum · target around 18 categories</p></div>
          </div>
          {loading && !selected.length ? <p className="py-8 text-center text-slate-500">Loading Popular Categories…</p> : selected.length ? (
            <ol className="mt-4 divide-y divide-slate-200">
              {selected.map((category, index) => (
                <li key={category.id} className="grid gap-4 py-4 md:grid-cols-[minmax(15rem,1fr)_minmax(16rem,1.2fr)_auto] md:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-8 shrink-0 text-sm font-bold text-slate-500">{index + 1}.</span>
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-purple-50 p-2">
                      {category.icon_url ? <Image src={category.icon_url} alt="" width={512} height={512} sizes="56px" unoptimized className="h-full w-full object-contain" /> : <span className="text-2xl text-purple-700" aria-label="No icon uploaded; fallback will be used">✦</span>}
                    </div>
                    <div className="min-w-0"><h3 className="truncate font-semibold">{category.name}</h3><p className="truncate text-xs text-slate-600">{category.parent_name ? `Under ${category.parent_name}` : "Top-level category"}</p><p className="text-xs text-slate-500">{category.business_count.toLocaleString()} public businesses</p></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className={`${control} cursor-pointer`}>{category.icon_url ? "Replace icon" : "Upload icon"}<input className="sr-only" type="file" accept="image/png,image/webp,image/jpeg" disabled={saving} aria-label={`${category.icon_url ? "Replace" : "Upload"} ${category.name} icon`} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadIcon(category, file); event.currentTarget.value = ""; }} /></label>
                    {category.icon_url && <button type="button" className={`${control} text-red-700`} disabled={saving} onClick={() => void removeIcon(category)}>Remove icon</button>}
                    <Link href={localizedCategoryPath(lang, category.slug)} className="text-sm font-semibold text-blue-700 hover:underline">Open category page</Link>
                  </div>
                  <div className="flex items-center gap-2 md:justify-end">
                    <button type="button" className={control} aria-label={`Move ${category.name} up`} disabled={saving || index === 0} onClick={() => reorder(index, -1)}>Move up</button>
                    <button type="button" className={control} aria-label={`Move ${category.name} down`} disabled={saving || index === selected.length - 1} onClick={() => reorder(index, 1)}>Move down</button>
                    <button type="button" className={`${control} text-red-700`} disabled={saving} onClick={() => remove(category)}>Remove</button>
                  </div>
                  <div className="md:col-span-3">
                    <button type="button" className="text-sm font-semibold text-blue-700 underline" onClick={() => { setEditingAppearance(editingAppearance === category.id ? null : category.id); setCategoryAppearance({ ...defaultAppearance, ...category.card_appearance, ...category.card_overrides }); }}>Appearance {Object.keys(category.card_overrides || {}).length ? "(custom override)" : "(inherited defaults)"}</button>
                    {editingAppearance === category.id && <AppearanceEditor value={categoryAppearance} onChange={setCategoryAppearance} onSave={() => void saveCategoryAppearance(category)} onReset={() => void resetCategoryAppearance(category)} saving={saving} />}
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="py-8 text-center text-slate-600">No categories are configured yet. Search below to add canonical categories.</p>}
        </section>

        <section aria-labelledby="add-popular-categories" className="mt-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 id="add-popular-categories" className="text-xl font-bold">Add an existing category</h2>
          <label className="mt-3 block text-sm font-medium">Search categories
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Category name, slug or parent" className={`${control} mt-1 block w-full max-w-2xl`} />
          </label>
          {loading && query && <p className="mt-3 text-sm text-slate-500">Searching…</p>}
          {!loading && query && <ul className="mt-3 divide-y divide-slate-200 rounded border border-slate-200">
            {matches.map((category) => <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 p-3"><div><p className="font-semibold">{category.name}</p><p className="text-xs text-slate-600">{category.parent_name ? `Under ${category.parent_name} · ` : "Top-level · "}{category.business_count.toLocaleString()} public businesses</p></div><button type="button" className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={saving || selected.length >= maxCategories} onClick={() => add(category)}>Add to homepage</button></li>)}
            {!matches.length && <li className="p-4 text-sm text-slate-500">No matching public categories are available to add.</li>}
          </ul>}
        </section>
      </div>
    </main>
  );
}
