import Image from "next/image";
import Link from "@/components/NavigationLink";
import { Building2, MapPin } from "lucide-react";
import { getTranslations } from "@/i18n/translations";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";
import { localizedCityPath, localizedPath } from "@/lib/localized-routes";

type City = {
  id: number; name: string; localized_name: string; slug: string; localized_slug: string;
  country: { name: string; localized_name: string; slug: string; localized_slug: string };
  business_count: number; image_url: string | null;
};

const topFiveCopy: Record<string, { title: string; subtitle: string }> = {
  en: { title: "Top 5 EU Cities", subtitle: "Explore businesses in five leading European cities." },
  nl: { title: "Top 5 EU-steden", subtitle: "Ontdek bedrijven in vijf toonaangevende Europese steden." },
  pt: { title: "5 principais cidades da UE", subtitle: "Explore empresas em cinco grandes cidades europeias." },
  fr: { title: "Top 5 des villes de l’UE", subtitle: "Découvrez les entreprises de cinq grandes villes européennes." },
  de: { title: "Top 5 EU-Städte", subtitle: "Entdecken Sie Unternehmen in fünf führenden europäischen Städten." },
  es: { title: "Las 5 principales ciudades de la UE", subtitle: "Descubre empresas en cinco grandes ciudades europeas." },
};

async function fetchPopularCities(lang: string, group: "popular" | "top-five"): Promise<City[]> {
  try {
    const groupQuery = group === "top-five" ? "&group=top-five" : "";
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/homepage-popular-cities/?lang=${encodeURIComponent(lang)}${groupQuery}`, { cache: "no-store" });
    if (!response.ok) return [];
    const data = await response.json() as City[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function TopCities({ lang = "en", group = "popular" }: { lang?: string; group?: "popular" | "top-five" }) {
  const [cities, t] = await Promise.all([fetchPopularCities(lang, group), Promise.resolve(getTranslations(lang))]);
  if (!cities.length) return null;
  const copy = group === "top-five"
    ? { ...t.home.topCities, ...(topFiveCopy[lang] || topFiveCopy.en) }
    : t.home.topCities;
  const headingId = group === "top-five" ? "top-five-eu-cities-heading" : "popular-cities-heading";

  return <section aria-labelledby={headingId} className="border-y border-slate-200 bg-slate-50 py-12 sm:py-16">
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div><h2 id={headingId} className="text-3xl font-black tracking-tight text-slate-950">{copy.title}</h2><p className="mt-2 text-base text-slate-600">{copy.subtitle}</p></div>
        <Link href={localizedPath(lang, "cities")} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-sm text-sm font-bold text-blue-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800">
          {copy.viewAll}<span aria-hidden="true"> &#8594;</span>
        </Link>
      </header>
      <div className={group === "top-five" ? "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" : "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"}>
        {cities.map((city) => {
          const cityName = city.localized_name || city.name;
          const countryName = city.country.localized_name || city.country.name;
          const href = localizedCityPath(lang, city.country.localized_slug || city.country.slug, city.localized_slug || city.slug);
          return <Link key={city.id} href={href} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
            <div className="relative h-40 overflow-hidden bg-gradient-to-br from-blue-100 via-slate-100 to-emerald-100 sm:h-44">
              {city.image_url ? <Image src={city.image_url} alt={cityName} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" unoptimized className="object-cover transition duration-300 group-hover:scale-[1.02]" /> : <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-blue-700"><MapPin size={46} strokeWidth={1.3} /><Building2 size={22} strokeWidth={1.4} className="absolute mt-2" /></span>}
            </div>
            <div className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{countryName}</p><h3 className="mt-1 text-xl font-bold text-slate-950">{cityName}</h3><p className="mt-2 text-sm font-semibold text-blue-800">{city.business_count.toLocaleString(lang)} {copy.businessesLabel}</p><span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-600">{cityName}<span aria-hidden="true" className="transition-transform group-hover:translate-x-1">&#8594;</span></span></div>
          </Link>;
        })}
      </div>
    </div>
  </section>;
}
