"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { OperationsNavigation } from "@/components/OperationsAreaClient";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";
import { localizedCategoryPath } from "@/lib/localized-routes";

type CategoryRow = { id: number; name: string; localized_name: string; slug: string; localized_slug: string; business_count: number; image_url: string | null };
type GroupRow = { id: number; position: number; active: boolean; parent: CategoryRow; children: CategoryRow[] };
type ResponseBody = { groups: GroupRow[]; parent_matches: CategoryRow[]; child_matches: CategoryRow[]; max_groups: number; max_items_per_group: number; detail?: string };
const endpoint = `${PUBLIC_API_BASE_URL}/api/operations/homepage-category-groups/`;

async function readApi(query = "") {
  const response = await fetch(`${endpoint}${query ? `?${query}` : ""}`, { credentials: "include", cache: "no-store" });
  const data = await response.json() as ResponseBody;
  if (!response.ok) throw new Error(data.detail || "Category Groups could not be loaded.");
  return data;
}

function groupPayload(groups: GroupRow[]) {
  return groups.map((group) => ({
    parent_category_id: group.parent.id,
    category_ids: group.children.map((child) => child.id),
    active: group.active,
  }));
}

function categoryName(category: CategoryRow) { return category.localized_name || category.name; }

export default function CategoryGroupsManager({ lang }: { lang: string }) {
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [parentMatches, setParentMatches] = useState<CategoryRow[]>([]);
  const [childMatches, setChildMatches] = useState<CategoryRow[]>([]);
  const [parentQuery, setParentQuery] = useState("");
  const [childQuery, setChildQuery] = useState("");
  const [expandedParent, setExpandedParent] = useState<number | null>(null);
  const [maxGroups, setMaxGroups] = useState(12);
  const [maxItems, setMaxItems] = useState(12);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await readApi();
      setGroups(data.groups);
      setParentMatches(data.parent_matches);
      setMaxGroups(data.max_groups);
      setMaxItems(data.max_items_per_group);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Category Groups could not be loaded.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      void readApi(`q=${encodeURIComponent(parentQuery)}`).then((data) => {
        if (current) setParentMatches(data.parent_matches);
      }).catch(() => undefined);
    }, 180);
    return () => { current = false; window.clearTimeout(timer); };
  }, [parentQuery]);

  useEffect(() => {
    if (expandedParent === null) { setChildMatches([]); return; }
    let current = true;
    const timer = window.setTimeout(() => {
      void readApi(`parent_id=${expandedParent}&q=${encodeURIComponent(childQuery)}`).then((data) => {
        if (current) setChildMatches(data.child_matches);
      }).catch(() => undefined);
    }, 180);
    return () => { current = false; window.clearTimeout(timer); };
  }, [expandedParent, childQuery]);

  async function save(next: GroupRow[], success: string) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await djangoMutationFetch(endpoint, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groups: groupPayload(next) }),
      });
      const data = await response.json() as ResponseBody;
      if (!response.ok) throw new Error(data.detail || "Category Groups could not be saved.");
      setGroups(data.groups); setNotice(success); setParentMatches(data.parent_matches);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Category Groups could not be saved.");
    } finally { setSaving(false); }
  }

  function reorderGroup(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= groups.length) return;
    const next = [...groups]; [next[index], next[target]] = [next[target], next[index]];
    void save(next, "Category group order saved.");
  }

  function addParent(parent: CategoryRow) {
    if (groups.some((group) => group.parent.id === parent.id) || groups.length >= maxGroups) return;
    const next = [...groups, { id: 0, position: groups.length + 1, active: true, parent, children: [] }];
    setExpandedParent(parent.id); setParentQuery(""); setChildQuery("");
    void save(next, `${categoryName(parent)} added to Category Groups.`);
  }

  function removeGroup(parentId: number) {
    const group = groups.find((item) => item.parent.id === parentId);
    void save(groups.filter((item) => item.parent.id !== parentId), `${group ? categoryName(group.parent) : "Category group"} removed.`);
    if (expandedParent === parentId) setExpandedParent(null);
  }

  function toggleActive(group: GroupRow) {
    const next = groups.map((item) => item.parent.id === group.parent.id ? { ...item, active: !item.active } : item);
    void save(next, `${categoryName(group.parent)} ${group.active ? "deactivated" : "activated"}.`);
  }

  function addChild(group: GroupRow, category: CategoryRow) {
    if (group.children.some((item) => item.id === category.id) || group.children.length >= maxItems) return;
    const next = groups.map((item) => item.parent.id === group.parent.id ? { ...item, children: [...item.children, category] } : item);
    void save(next, `${categoryName(category)} added under ${categoryName(group.parent)}.`);
  }

  function removeChild(group: GroupRow, categoryId: number) {
    const next = groups.map((item) => item.parent.id === group.parent.id ? { ...item, children: item.children.filter((child) => child.id !== categoryId) } : item);
    void save(next, "Subcategory removed.");
  }

  function reorderChild(group: GroupRow, index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= group.children.length) return;
    const children = [...group.children]; [children[index], children[target]] = [children[target], children[index]];
    const next = groups.map((item) => item.parent.id === group.parent.id ? { ...item, children } : item);
    void save(next, `${categoryName(group.parent)} subcategory order saved.`);
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
      <div className="mx-auto max-w-[1600px]">
        <header className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Category Groups</h1>
          <p className="mt-1 text-sm text-slate-600">Choose canonical parent categories, curate their subcategory links, and arrange the homepage section.</p>
        </header>
        <OperationsNavigation lang={lang} active="Category Groups" />
        {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <section aria-labelledby="configured-category-groups" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 id="configured-category-groups" className="text-xl font-bold">Homepage groups</h2><p className="mt-1 text-sm text-slate-600">{groups.length} of {maxGroups} maximum · inactive groups stay saved but do not appear publicly.</p></div>
            {saving && <span role="status" className="text-sm font-semibold text-blue-700">Saving…</span>}
          </div>
          {loading ? <p className="py-8 text-center text-slate-500">Loading Category Groups…</p> : groups.length ? (
            <ol className="mt-4 space-y-4">
              {groups.map((group, index) => {
                const childOptions = childMatches.filter((item) => !group.children.some((child) => child.id === item.id));
                return (
                  <li key={group.parent.id} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold">{index + 1}. {categoryName(group.parent)}</h3>
                        <p className="text-xs text-slate-600">{group.parent.business_count.toLocaleString()} public businesses · {group.children.length} selected subcategories</p>
                        <Link href={localizedCategoryPath(lang, group.parent.localized_slug || group.parent.slug)} className="mt-1 inline-block text-xs font-semibold text-blue-700 underline">Open canonical category page</Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" aria-label={`Move ${categoryName(group.parent)} up`} disabled={saving || index === 0} onClick={() => reorderGroup(index, -1)} className="rounded border px-3 py-2 text-sm disabled:opacity-40">Move up</button>
                        <button type="button" aria-label={`Move ${categoryName(group.parent)} down`} disabled={saving || index === groups.length - 1} onClick={() => reorderGroup(index, 1)} className="rounded border px-3 py-2 text-sm disabled:opacity-40">Move down</button>
                        <button type="button" onClick={() => toggleActive(group)} disabled={saving} className={`rounded px-3 py-2 text-sm font-semibold ${group.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{group.active ? "Active" : "Inactive"}</button>
                        <button type="button" onClick={() => removeGroup(group.parent.id)} disabled={saving} className="rounded border border-red-200 px-3 py-2 text-sm font-semibold text-red-700">Remove group</button>
                      </div>
                    </div>
                    <div className="mt-4">
                      <h4 className="text-sm font-bold">Curated subcategories</h4>
                      {group.children.length ? <ol className="mt-2 flex flex-wrap gap-2">{group.children.map((child, childIndex) => <li key={child.id} className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-1 text-sm"><span>{categoryName(child)} <span className="text-xs text-slate-500">({child.business_count.toLocaleString()})</span></span><button type="button" aria-label={`Move ${categoryName(child)} up`} onClick={() => reorderChild(group, childIndex, -1)} disabled={saving || childIndex === 0} className="rounded px-2 py-1 text-xs hover:bg-white disabled:opacity-30">↑</button><button type="button" aria-label={`Move ${categoryName(child)} down`} onClick={() => reorderChild(group, childIndex, 1)} disabled={saving || childIndex === group.children.length - 1} className="rounded px-2 py-1 text-xs hover:bg-white disabled:opacity-30">↓</button><button type="button" aria-label={`Remove ${categoryName(child)}`} onClick={() => removeChild(group, child.id)} disabled={saving} className="rounded-full px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50">×</button></li>)}</ol> : <p className="mt-2 text-sm text-slate-500">No subcategories selected yet.</p>}
                      <button type="button" aria-expanded={expandedParent === group.parent.id} onClick={() => { setExpandedParent(expandedParent === group.parent.id ? null : group.parent.id); setChildQuery(""); }} className="mt-3 rounded border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">{expandedParent === group.parent.id ? "Close subcategory picker" : "Choose subcategories"}</button>
                      {expandedParent === group.parent.id && <div className="mt-3 rounded bg-slate-50 p-3"><label className="block text-sm font-semibold" htmlFor={`child-search-${group.parent.id}`}>Search descendants of {categoryName(group.parent)}<input id={`child-search-${group.parent.id}`} value={childQuery} onChange={(event) => setChildQuery(event.target.value)} className="mt-1 block w-full rounded border border-slate-300 bg-white px-3 py-2" placeholder="Search subcategories" /></label><ul className="mt-2 divide-y divide-slate-200">{childOptions.map((category) => <li key={category.id} className="flex items-center justify-between gap-3 py-2"><span className="text-sm">{categoryName(category)} <span className="text-xs text-slate-500">· {category.business_count.toLocaleString()} public businesses</span></span><button type="button" disabled={saving || group.children.length >= maxItems} onClick={() => addChild(group, category)} className="rounded bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Add</button></li>)}{!childOptions.length && <li className="py-3 text-sm text-slate-500">No additional descendants found.</li>}</ul></div>}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : <p className="mt-5 rounded bg-slate-50 p-5 text-center text-slate-600">No parent groups selected yet. Search below to add an existing canonical category.</p>}
        </section>

        <section aria-labelledby="add-category-group" className="mt-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 id="add-category-group" className="text-xl font-bold">Add an existing parent category</h2>
          <label htmlFor="parent-category-search" className="mt-3 block text-sm font-semibold">Search categories that have public descendants<input id="parent-category-search" value={parentQuery} onChange={(event) => setParentQuery(event.target.value)} className="mt-1 block w-full rounded border border-slate-300 px-3 py-2" placeholder="Search parent categories" /></label>
          <ul className="mt-3 divide-y divide-slate-100">{parentMatches.filter((category) => !groups.some((group) => group.parent.id === category.id)).map((category) => <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">{categoryName(category)}</p><p className="text-xs text-slate-600">{category.business_count.toLocaleString()} public businesses · existing canonical category</p></div><button type="button" disabled={saving || groups.length >= maxGroups} onClick={() => addParent(category)} className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Add group</button></li>)}{!parentMatches.length && <li className="py-4 text-sm text-slate-500">No matching parent categories.</li>}</ul>
        </section>
      </div>
    </main>
  );
}
