import CountryThumbnail from "@/components/CountryThumbnail";
import Link from "@/components/NavigationLink";
import { localizedCityPath, localizedCountryPath } from "@/lib/localized-routes";
import type { DirectoryCardLayout } from "@/lib/directory-card-layout";

export type CountryCardCity = { id: number; name: string; localized_name?: string; slug: string; localized_slug?: string; population?: number | null };
export type CountryCardIndustry = { label: string; categorySlug?: string; parentCategorySlug?: string };
export type CountryCardCountry = {
  id: number; name: string; slug: string; localized_name?: string; localized_slug?: string; code?: string;
  business_count: number; city_count: number; major_cities?: CountryCardCity[]; industries?: CountryCardIndustry[];
  image_url?: string | null; video_url?: string | null;
};

function flag(code?: string) {
  if (!code || code.length !== 2) return "🌍";
  return String.fromCodePoint(...code.toUpperCase().split("").map((letter) => 127397 + letter.charCodeAt(0)));
}

export default function CountryCard({ country, lang, className = "", layout }: { country: CountryCardCountry; lang: string; eager?: boolean; className?: string; layout?: DirectoryCardLayout }) {
  const countrySlug = country.localized_slug || country.slug;
  const countryHref = localizedCountryPath(lang, countrySlug);
  return (
    <article style={layout ? { minHeight: layout.min_height } : undefined} className={`flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${className}`}>
      <Link prefetch={false} href={countryHref} className="block">
        <div className="relative aspect-[15/8] w-full items-center justify-center bg-gradient-to-br from-blue-100 via-slate-100 to-emerald-100">
          {country.image_url ? (
            <CountryThumbnail src={country.image_url} />
          ) : <span className="text-7xl" aria-hidden="true">{flag(country.code)}</span>}
        </div>
      </Link>
      <div style={layout ? { padding: layout.padding } : undefined} className="min-w-0 flex-1 p-5">
        <Link prefetch={false} href={countryHref} className="text-xl font-bold text-slate-950 hover:text-blue-700">{country.localized_name || country.name}</Link>
        <dl className="mt-4 text-sm">
          <div><dt className="text-slate-500">Businesses listed</dt><dd className="font-semibold text-slate-900"><Link prefetch={false} href={countryHref} className="hover:text-blue-700">{country.business_count.toLocaleString()}</Link></dd></div>
        </dl>
        {country.major_cities?.length ? <div className="mt-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Major cities</h3><ul className="mt-2 space-y-1">{country.major_cities.map((city) => <li key={city.id}><Link prefetch={false} href={localizedCityPath(lang, countrySlug, city.localized_slug || city.slug)} className="text-sm font-medium text-blue-700 hover:underline">{city.localized_name || city.name}</Link></li>)}</ul></div> : null}
        {country.industries?.length ? <div className="mt-4"><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key industries</h3><ul className="mt-2 space-y-1">{country.industries.slice(0, 3).map((industry) => <li key={industry.label}>{industry.categorySlug ? <Link prefetch={false} href={countryHref} className="text-sm text-blue-700 hover:underline">{industry.label}</Link> : <span className="text-sm text-slate-700">{industry.label}</span>}</li>)}</ul></div> : null}
      </div>
    </article>
  );
}
