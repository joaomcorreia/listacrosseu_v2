"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import DirectorySearchForm from "@/components/DirectorySearchForm";
import { useTranslations } from "@/i18n/translations";
import { normalizeLang } from "@/lib/lang";

export default function HeaderSearch({ lang, mobile = false, onNavigate }: {
  lang: string;
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const copy = useTranslations(normalizeLang(lang));
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    const desktop = window.matchMedia("(min-width: 1280px)");
    const resize = () => setOpen(false);
    desktop.addEventListener("change", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
      desktop.removeEventListener("change", resize);
    };
  }, [open]);

  return (
    <div ref={root} className="relative" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
    }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={panelId} aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
        className={`${mobile ? "w-full px-3 py-2 text-base font-medium" : "px-2 py-1"} inline-flex items-center gap-1 rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600`}>
        {copy.nav.search}
        <svg aria-hidden="true" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor"><path d="M5.25 7.5L10 12.25 14.75 7.5H5.25z" /></svg>
      </button>
      {open && <div ref={panel} id={panelId} role="dialog" aria-label={copy.nav.search}
        className={`${mobile ? "my-2 w-full" : "absolute left-0 top-full mt-3 w-[26rem] max-w-[calc(100vw-2rem)]"} z-50 rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl`}
        onSubmit={() => { setOpen(false); onNavigate?.(); }}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{copy.nav.search}</span>
          <button type="button" aria-label={copy.nav.closeSearch} onClick={() => { setOpen(false); trigger.current?.focus(); }}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600">
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        <DirectorySearchForm lang={lang} singleField header searchPlaceholder={copy.home.hero.searchPlaceholder} searchAriaLabel={copy.home.hero.searchPlaceholder} />
      </div>}
    </div>
  );
}
