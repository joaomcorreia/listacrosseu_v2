"use client";
import { useNavigationRouter as useRouter } from "@/hooks/useNavigationRouter";

import { useEffect, useId, useRef, useState } from "react";


export type BusinessSuggestion = {
  id: number;
  name: string;
  city: string;
  country: string;
  category: string;
  logo_url?: string;
  canonical_path: string;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  lang: string;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  inputClassName?: string;
};

export default function BusinessAutocompleteInput({ value, onChange, lang, placeholder, ariaLabel, className = "", inputClassName = "" }: Props) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [suggestions, setSuggestions] = useState<BusinessSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    function closeOnOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);

  useEffect(() => {
    const query = value.trim();
    requestRef.current?.abort();
    if (query.length < 2) {
      setSuggestions([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/listings/search-suggestions/?q=${encodeURIComponent(query)}&lang=${encodeURIComponent(lang)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("suggestions unavailable");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setSuggestions(Array.isArray(data.results) ? data.results : []);
        setActiveIndex(-1);
        setOpen(true);
      } catch (error) {
        if ((error as Error).name !== "AbortError") setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, lang]);

  function choose(item: BusinessSuggestion) {
    setOpen(false);
    if (item.canonical_path) router.push(item.canonical_path);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      choose(suggestions[activeIndex]);
    }
  }

  const showMenu = open && value.trim().length >= 2;
  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => { if (value.trim().length >= 2) setOpen(true); }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showMenu}
        aria-controls={showMenu ? listId : undefined}
        aria-activedescendant={activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
        className={inputClassName}
      />
      {showMenu && (
        <div id={listId} role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-left shadow-2xl">
          {loading && <p className="px-3 py-2 text-xs text-slate-500">Loading suggestions…</p>}
          {!loading && suggestions.map((item, index) => (
            <button
              key={item.id}
              id={`${listId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={activeIndex === index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${activeIndex === index ? "bg-blue-50" : "hover:bg-slate-50"}`}
            >
              {item.logo_url ? <img src={item.logo_url} alt="" className="h-8 w-8 shrink-0 rounded object-contain" /> : <span className="h-8 w-8 shrink-0 rounded bg-slate-100" aria-hidden="true" />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-slate-900">{item.name}</span>
                <span className="block truncate text-xs text-slate-600">{[item.city, item.country].filter(Boolean).join(", ")}{item.category ? ` · ${item.category}` : ""}</span>
              </span>
            </button>
          ))}
          {!loading && suggestions.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No business suggestions found.</p>}
          <button type="submit" className="mt-1 w-full border-t border-slate-100 px-3 py-2 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50">Search ListAcrossEU for “{value.trim()}” →</button>
        </div>
      )}
    </div>
  );
}
