"use client";

import Image from "next/image";
import Link from "@/components/NavigationLink";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslations } from "@/i18n/translations";
import { localizedCategoryPath, localizedPath } from "@/lib/localized-routes";
import type { Category } from "@/lib/api/listings";
import { useCallback, useEffect, useRef, useState } from "react";

type HomepageCategory = Category & { plural_name?: string; icon_url?: string | null };
const CAROUSEL_COPY: Record<string, { controls: string; previous: string; next: string; items: string; reduced: string; paused: string; moving: string }> = {
  en: { controls: "Popular category carousel controls", previous: "Previous popular categories", next: "Next popular categories", items: "Popular categories", reduced: "Automatic movement is disabled by your motion preference.", paused: "Automatic movement is paused.", moving: "Automatic movement may advance slowly." },
  nl: { controls: "Bediening voor populaire categorieën", previous: "Vorige populaire categorieën", next: "Volgende populaire categorieën", items: "Populaire categorieën", reduced: "Automatisch bewegen is uitgeschakeld door uw bewegingsvoorkeur.", paused: "Automatisch bewegen is gepauzeerd.", moving: "Automatisch bewegen kan langzaam doorgaan." },
  pt: { controls: "Controlos do carrossel de categorias populares", previous: "Categorias populares anteriores", next: "Categorias populares seguintes", items: "Categorias populares", reduced: "O movimento automático está desativado pela sua preferência de movimento.", paused: "O movimento automático está em pausa.", moving: "O movimento automático pode avançar lentamente." },
  fr: { controls: "Commandes du carrousel des catégories populaires", previous: "Catégories populaires précédentes", next: "Catégories populaires suivantes", items: "Catégories populaires", reduced: "Le défilement automatique est désactivé selon votre préférence de mouvement.", paused: "Le défilement automatique est en pause.", moving: "Le défilement automatique peut avancer lentement." },
  de: { controls: "Steuerung für beliebte Kategorien", previous: "Vorherige beliebte Kategorien", next: "Nächste beliebte Kategorien", items: "Beliebte Kategorien", reduced: "Die automatische Bewegung ist aufgrund Ihrer Bewegungseinstellung deaktiviert.", paused: "Die automatische Bewegung ist angehalten.", moving: "Die automatische Bewegung kann langsam weiterlaufen." },
  es: { controls: "Controles del carrusel de categorías populares", previous: "Categorías populares anteriores", next: "Categorías populares siguientes", items: "Categorías populares", reduced: "El movimiento automático está desactivado según tu preferencia de movimiento.", paused: "El movimiento automático está en pausa.", moving: "El movimiento automático puede avanzar lentamente." },
};

function fallbackMark(category: Category) {
  const key = `${category.slug} ${category.name}`.toLowerCase();
  if (/restaurant|food|dining|cafe|bakery/.test(key)) return "✦";
  if (/repair|auto|automotive|car|vehicle/.test(key)) return "⚙";
  if (/shop|retail|fashion|jewel|shoe/.test(key)) return "◆";
  if (/health|medical|beauty|wellness/.test(key)) return "+";
  if (/legal|account|professional|consult/.test(key)) return "§";
  return "•";
}

export default function PopularCategoryCarousel({ categories, lang }: { categories: Category[]; lang: string }) {
  const t = useTranslations(lang);
  const copy = CAROUSEL_COPY[lang] || CAROUSEL_COPY.en;
  const rail = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  const updateControls = useCallback(() => {
    const element = rail.current;
    if (!element) return;
    setCanScrollBack(element.scrollLeft > 2);
    setCanScrollForward(element.scrollLeft + element.clientWidth < element.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    updateControls();
    window.addEventListener("resize", updateControls);
    return () => window.removeEventListener("resize", updateControls);
  }, [categories.length, updateControls]);

  useEffect(() => {
    if (reducedMotion || paused || categories.length < 2) return;
    const timer = window.setInterval(() => {
      const element = rail.current;
      const card = element?.firstElementChild as HTMLElement | null;
      if (!element || !card || document.hidden) return;
      const gap = Number.parseFloat(window.getComputedStyle(element).columnGap || "0");
      const step = card.getBoundingClientRect().width + gap;
      if (element.scrollLeft + element.clientWidth >= element.scrollWidth - step / 2) return;
      element.scrollBy({ left: step, behavior: "smooth" });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [categories.length, paused, reducedMotion]);

  function move(direction: -1 | 1) {
    const element = rail.current;
    const card = element?.firstElementChild as HTMLElement | null;
    if (!element || !card) return;
    const gap = Number.parseFloat(window.getComputedStyle(element).columnGap || "0");
    const step = card.getBoundingClientRect().width + gap;
    element.scrollBy({ left: step * direction, behavior: reducedMotion ? "auto" : "smooth" });
  }

  function displayCount(category: Category) {
    return t.messages.categoriesPage.businessCount.replace("{count}", (category.business_count || 0).toLocaleString(lang));
  }

  return (
    <section
      aria-labelledby="homepage-popular-categories-heading"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}
      className="w-full border-y border-slate-200 bg-slate-50 py-12 sm:py-14"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-purple-700">ListAcrossEU</p>
            <h2 id="homepage-popular-categories-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">{t.home.categoryGrid.title}</h2>
          </div>
            <div className="flex items-center gap-3">
            <Link href={localizedPath(lang, "categories")} className="text-sm font-bold text-purple-700 hover:underline">{t.directory.categories.viewAllCategories} <span aria-hidden="true">→</span></Link>
            <div className="flex gap-2" aria-label={copy.controls}>
              <button type="button" aria-label={copy.previous} onClick={() => move(-1)} disabled={!canScrollBack} className="rounded-full border border-slate-300 bg-white p-2 text-slate-800 hover:border-purple-500 hover:text-purple-700 disabled:opacity-40" onFocus={() => setPaused(true)}>
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
              <button type="button" aria-label={copy.next} onClick={() => move(1)} disabled={!canScrollForward} className="rounded-full border border-slate-300 bg-white p-2 text-slate-800 hover:border-purple-500 hover:text-purple-700 disabled:opacity-40" onFocus={() => setPaused(true)}>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={rail}
          role="group"
          aria-label={copy.items}
          tabIndex={0}
          onScroll={updateControls}
          className="mt-7 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3 [scrollbar-width:thin] sm:gap-4"
        >
          {categories.map((category) => {
            const homepageCategory = category as HomepageCategory;
            const name = homepageCategory.plural_name || category.localized_name || category.name;
            const href = localizedCategoryPath(lang, category.localized_slug || category.slug);
            return (
              <article key={category.id} aria-roledescription="slide" className="w-[72%] shrink-0 snap-start sm:w-[46%] md:w-[29%] lg:w-[23%] xl:w-[18%]">
                <Link prefetch={false} href={href} aria-label={`${name}, ${displayCount(category)}`} className="group flex min-h-52 h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-700">
                  <div className="flex h-24 w-full items-center justify-center rounded-lg bg-purple-50 p-3">
                    {homepageCategory.icon_url ? (
                      <Image src={homepageCategory.icon_url} alt="" width={512} height={512} sizes="96px" unoptimized className="h-full w-full object-contain" />
                    ) : (
                      <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-4xl font-semibold text-purple-700 shadow-sm">{fallbackMark(category)}</span>
                    )}
                  </div>
                  <div className="mt-4 flex flex-1 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="line-clamp-2 text-base font-bold leading-snug text-slate-950 group-hover:text-purple-700">{name}</h3>
                      <p className="mt-2 text-sm text-slate-600">{displayCount(category)}</p>
                    </div>
                    <ArrowRight size={18} className="mt-0.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-purple-700" aria-hidden="true" />
                  </div>
                </Link>
              </article>
            );
          })}
        </div>
        <p className="sr-only" aria-live="off">{categories.length} {copy.items}. {reducedMotion ? copy.reduced : paused ? copy.paused : copy.moving}</p>
      </div>
    </section>
  );
}
