"use client";

import { useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { OperationsNavigation } from "@/components/OperationsAreaClient";

type Appearance = { background_image: string; background_color: string; overlay_color: string; overlay_opacity: number; border_color: string };
const labels: Record<string, string> = { business: "Business / Home", about: "About Us", what_we_do: "What We Do", why_choose: "Why Choose Us", photos: "Photos", hours: "Hours", faq: "FAQ", contact: "Contact" };
const csrf = () => decodeURIComponent(document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || "");

export default function MicrositeDefaultsManager({ lang }: { lang: string }) {
  const [sections, setSections] = useState<Record<string, Appearance>>({});
  const [message, setMessage] = useState("");
  useEffect(() => { fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { credentials: "include", cache: "no-store" }).then((r) => r.json()).then((body) => setSections(body.sections || {})).catch(() => setMessage("Unable to load microsite defaults.")); }, []);
  const [uploading, setUploading] = useState("");
  async function upload(section: string, image?: File) {
    if (!image) return;
    setUploading(section);
    const body = new FormData();
    body.set("section_key", section); body.set("image", image);
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { method: "POST", credentials: "include", headers: { "X-CSRFToken": csrf() }, body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Upload failed.");
      update(section, "background_image", data.background_image);
      setMessage("Default image saved. Existing owner overrides are unchanged.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Upload failed."); }
    finally { setUploading(""); }
  }
  async function save(section: string) {
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() }, body: JSON.stringify({ section_key: section, ...sections[section] }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { setMessage(body.detail || "Unable to save default."); return; }
    setSections(body.sections || sections); setMessage("Platform default saved. Businesses without an override inherit it automatically.");
  }
  function update(section: string, field: keyof Appearance, value: string | number) { setSections((current) => ({ ...current, [section]: { ...current[section], [field]: value } })); }
  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px]"><OperationsNavigation lang={lang} active="Microsite Defaults" /><header className="mb-6"><h1 className="text-3xl font-bold">Microsite Defaults</h1><p className="mt-1 text-sm text-slate-600">Set inherited appearance defaults. Individual business overrides are never rewritten.</p></header><div className="grid gap-4 lg:grid-cols-2">{Object.entries(sections).map(([key, value]) => <section key={key} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">{labels[key] || key}</h2><div aria-label={`${labels[key] || key} appearance preview`} className="relative my-3 h-28 overflow-hidden rounded-xl border-2" style={{ backgroundColor: value.background_color, borderColor: value.border_color }}>{value.background_image && <img alt="" src={value.background_image} className="h-full w-full object-cover" />}<div className="absolute inset-0" style={{ backgroundColor: value.overlay_color, opacity: value.overlay_opacity }} /></div><label className="block text-sm font-semibold">Upload default image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={Boolean(uploading)} onChange={e => void upload(key, e.target.files?.[0])} className="mt-1 block w-full" /></label><p className="mt-1 text-xs text-slate-500">Section key: {key}</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold sm:col-span-2">Background image<input value={value.background_image || ""} onChange={(e) => update(key, "background_image", e.target.value)} className="mt-1 w-full rounded border px-2 py-2" placeholder="/images/..." /></label><label className="text-sm font-semibold">Background color<input type="color" value={value.background_color || "#0F172A"} onChange={(e) => update(key, "background_color", e.target.value.toUpperCase())} className="mt-1 h-10 w-full cursor-pointer rounded border p-1" /></label><label className="text-sm font-semibold">Overlay color<input type="color" value={value.overlay_color || "#0F172A"} onChange={(e) => update(key, "overlay_color", e.target.value.toUpperCase())} className="mt-1 h-10 w-full cursor-pointer rounded border p-1" /></label><label className="text-sm font-semibold">Border/accent color<input type="color" value={value.border_color || "#2563EB"} onChange={(e) => update(key, "border_color", e.target.value.toUpperCase())} className="mt-1 h-10 w-full cursor-pointer rounded border p-1" /></label><label className="text-sm font-semibold">Overlay opacity <span>{Math.round(value.overlay_opacity * 100)}%</span><input type="range" min="0" max="1" step="0.01" value={value.overlay_opacity} onChange={(e) => update(key, "overlay_opacity", Number(e.target.value))} className="mt-2 w-full" /></label></div><button type="button" disabled={Boolean(uploading)} onClick={() => void save(key)} className="mt-4 rounded bg-blue-700 px-4 py-2 font-bold text-white">Save {labels[key] || key}</button></section>)}</div>{message && <p role="status" className="mt-5 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm">{message}</p>}</div></main>;
}
