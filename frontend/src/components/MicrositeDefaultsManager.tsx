"use client";

import { useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { OperationsNavigation } from "@/components/OperationsAreaClient";
import MicrositeAppearancePreview from "@/components/MicrositeAppearancePreview";
import ImageUploadButton from "@/components/ImageUploadButton";
import MicrositeAccordion from "@/components/MicrositeAccordion";
import { MICROSITE_PAGE_REGISTRY, MICROSITE_SYSTEM_PAGE_ORDER, moveMicrositePage, normalizeMicrositePageOrder, type MicrositePageId } from "@/lib/microsite-page-order";

type Appearance = {
  background_mode?: "image" | "color" | "gradient" | null;
  gradient_color_1?: string;
  gradient_color_2?: string;
  gradient_direction?: "to bottom" | "to right" | "to bottom right";
  available_to_businesses?: boolean;
  border_width?: number;
  text_color?: string;
  heading_color?: string;
  body_text_color?: string;
  background_image: string;
  background_color: string;
  overlay_color: string;
  overlay_opacity: number;
  border_color: string;
};
const labels: Record<string, string> = Object.fromEntries(MICROSITE_PAGE_REGISTRY.map(({ id, operationsLabel }) => [id, operationsLabel]));
const newSectionDefaults: Record<string, Appearance> = {
  products: { background_image: "", background_color: "#0F172A", overlay_color: "#0F172A", overlay_opacity: 0.72, border_color: "#2563EB", available_to_businesses: true },
  services: { background_image: "", background_color: "#0F172A", overlay_color: "#0F172A", overlay_opacity: 0.72, border_color: "#2563EB", available_to_businesses: true },
};
const csrf = () => decodeURIComponent(document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || "");

export default function MicrositeDefaultsManager({ lang }: { lang: string }) {
  const [sections, setSections] = useState<Record<string, Appearance>>({});
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState("");
  const [selectedFileNames, setSelectedFileNames] = useState<Record<string, string>>({});
  const [pageOrder, setPageOrder] = useState<MicrositePageId[]>([...MICROSITE_SYSTEM_PAGE_ORDER]);
  const [draggedPage, setDraggedPage] = useState<MicrositePageId | null>(null);
  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { credentials: "include", cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error("Request failed"); return response.json(); })
      .then((body) => { setSections({ ...newSectionDefaults, ...(body.sections || {}) }); setPageOrder(normalizeMicrositePageOrder(body.page_order)); })
      .catch(() => setMessage("Unable to load microsite defaults."));
  }, []);

  async function upload(section: string, image?: File) {
    if (!image) return;
    setSelectedFileNames((current) => ({ ...current, [section]: image.name }));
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
    setUploading(section);
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() }, body: JSON.stringify({ section_key: section, ...sections[section] }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(body.detail || "Unable to save default."); return; }
      setSections((current) => ({ ...current, [section]: body.sections[section] }));
      setMessage("Platform default saved. Businesses without an override inherit it automatically.");
    } catch { setMessage("Unable to save default."); }
    finally { setUploading(""); }
  }
  async function savePageOrder(restore = false) {
    setUploading("page-order");
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/operations/microsite-defaults/`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() }, body: JSON.stringify(restore ? { restore_system_default: true } : { page_order: pageOrder }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Unable to save page order.");
      setPageOrder(normalizeMicrositePageOrder(body.page_order));
      setMessage(restore ? "System default order restored." : "Default MicroSite page order saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save page order."); }
    finally { setUploading(""); }
  }
  function update(section: string, field: keyof Appearance, value: string | number | boolean | null | undefined) {
    setSections((current) => ({ ...current, [section]: { ...current[section], [field]: value } }));
  }

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
    <div className="mx-auto max-w-[1600px]">
      <OperationsNavigation lang={lang} active="Microsite Defaults" />
      <header className="mb-6"><h1 className="text-3xl font-bold">MicroSite Defaults</h1>
        <p className="mt-1 text-sm text-slate-600">Set inherited appearance and availability. Individual business overrides are never rewritten.</p></header>
      {message && <p role="status" className="mb-4 rounded border bg-white p-3">{message}</p>}
      <section aria-label="MicroSite page order" className="mb-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">Page Order</h2><p className="mt-1 text-sm text-slate-600">Set the default order used by public MicroSites that inherit platform settings. Business / Home stays first.</p>
        <ol className="mt-4 space-y-2">{pageOrder.map((id, index) => <li key={id} draggable={id !== "business"} onDragStart={() => setDraggedPage(id)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (!draggedPage || id === "business") return; const next = [...pageOrder]; const from = next.indexOf(draggedPage); const to = next.indexOf(id); next.splice(from, 1); next.splice(to, 0, draggedPage); setPageOrder(normalizeMicrositePageOrder(next)); setDraggedPage(null); }} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
          <span aria-hidden="true" className="cursor-grab px-2 text-slate-500">⠿</span><span className="min-w-0 flex-1 font-semibold">{labels[id] || id}</span><button type="button" disabled={id === "business" || index < 2 || Boolean(uploading)} onClick={() => setPageOrder(moveMicrositePage(pageOrder, id, -1))} aria-label={`Move ${labels[id] || id} up`} className="min-h-10 rounded border px-3 disabled:opacity-40">↑</button><button type="button" disabled={id === "business" || index === pageOrder.length - 1 || Boolean(uploading)} onClick={() => setPageOrder(moveMicrositePage(pageOrder, id, 1))} aria-label={`Move ${labels[id] || id} down`} className="min-h-10 rounded border px-3 disabled:opacity-40">↓</button>
        </li>)}</ol>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={Boolean(uploading)} onClick={() => void savePageOrder()} className="min-h-11 rounded bg-blue-700 px-4 font-bold text-white disabled:opacity-50">Save Default Order</button><button type="button" disabled={Boolean(uploading)} onClick={() => void savePageOrder(true)} className="min-h-11 rounded border border-slate-300 px-4 font-bold text-slate-800 disabled:opacity-50">Restore System Default</button></div>
      </section>
      <MicrositeAccordion storageKey="operations-microsite-defaults-panels" panels={[...pageOrder.filter(key => sections[key]).map(key => [key, sections[key]] as const), ...Object.entries(sections).filter(([key]) => !pageOrder.includes(key as MicrositePageId))].map(([key, value]) => {
        const mode = value.background_mode || (value.background_image ? "image" : "color");
        const title = labels[key] || key;
        const input = "mt-1 block min-h-10 w-full rounded border border-slate-300 px-2";
        const color = (field: "background_color" | "overlay_color" | "border_color" | "gradient_color_1" | "gradient_color_2" | "heading_color" | "body_text_color", label: string, fallback: string) =>
          <label key={field}>{label}<input type="color" className={input} value={value[field] || fallback} onChange={(event) => update(key, field, event.target.value.toUpperCase())} /></label>;
        const preview = { ...value, background_mode: value.background_mode || undefined, heading_color: value.heading_color || value.text_color, body_text_color: value.body_text_color || value.text_color };
        return { id: key, title, content: <fieldset aria-label={title} disabled={Boolean(uploading)} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold">{title}</h2>
          <label className="my-3 flex min-h-10 items-center gap-2 text-sm font-bold"><input type="checkbox" checked={value.available_to_businesses !== false} onChange={(event) => update(key, "available_to_businesses", event.target.checked)} />Available to business owners</label>
          <MicrositeAppearancePreview appearance={preview} />
          <div className="my-4 grid gap-3 text-sm font-semibold sm:grid-cols-2">
            <label className="sm:col-span-2">Background mode<select className={input} value={value.background_mode || ""} onChange={(event) => update(key, "background_mode", event.target.value || null)}>
              <option value="">Automatic (legacy)</option><option value="image">Image</option><option value="color">Color</option><option value="gradient">Gradient</option>
            </select></label>
            {mode === "image" && <><label>Background image<input className={input} value={value.background_image} onChange={(event) => update(key, "background_image", event.target.value)} /></label>
              <div><span className="mb-1 block">Default background image</span><ImageUploadButton label={`${title} background`} hasImage={Boolean(value.background_image)} disabled={Boolean(uploading)} selectedFileName={selectedFileNames[key]} onFile={(file) => void upload(key, file)} /></div></>}
            {mode === "color" && color("background_color", "Background colour", "#0F172A")}
            {mode === "gradient" && <>{color("gradient_color_1", "Gradient start", "#0F172A")}{color("gradient_color_2", "Gradient end", "#2563EB")}
              <label>Gradient direction<select className={input} value={value.gradient_direction || "to bottom"} onChange={(event) => update(key, "gradient_direction", event.target.value as Appearance["gradient_direction"])}><option value="to bottom">Down</option><option value="to right">Right</option><option value="to bottom right">Diagonal</option></select></label></>}
            {color("overlay_color", "Overlay colour", "#0F172A")}{color("border_color", "Border colour", "#2563EB")}
            {color("heading_color", "Heading Colour", value.text_color || "#FFFFFF")}{color("body_text_color", "Body Text Colour", value.text_color || "#FFFFFF")}
            <label>Border width<input type="number" min="0" max="8" className={input} value={value.border_width ?? ""} placeholder="4 (default)" onChange={(event) => update(key, "border_width", event.target.value === "" ? null : Number(event.target.value))} /></label>
            <label>Overlay opacity ({Math.round(value.overlay_opacity * 100)}%)<input type="range" min="0" max="1" step="0.01" className="mt-2 block w-full" value={value.overlay_opacity} onChange={(event) => update(key, "overlay_opacity", Number(event.target.value))} /></label>
          </div>
          <button type="button" onClick={() => void save(key)} className="min-h-11 rounded bg-blue-700 px-4 font-bold text-white">Save {title}</button>
        </fieldset> };
      })} />
    </div>
  </main>;
}
