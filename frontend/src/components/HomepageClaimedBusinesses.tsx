import Link from "@/components/NavigationLink";
import ClaimedBusinessCard from "@/components/ClaimedBusinessCard";
import { fetchHomepageClaimedBusinesses } from "@/lib/api/listings";
import { localizedCountryPath } from "@/lib/localized-routes";

const copy = {
  en: { title: "Businesses on ListAcrossEU", count: "businesses" },
  pt: { title: "Empresas no ListAcrossEU", count: "empresas" },
  nl: { title: "Bedrijven op ListAcrossEU", count: "bedrijven" },
  fr: { title: "Entreprises sur ListAcrossEU", count: "entreprises" },
  de: { title: "Unternehmen auf ListAcrossEU", count: "Unternehmen" },
  es: { title: "Empresas en ListAcrossEU", count: "empresas" },
} as const;

export default async function HomepageClaimedBusinesses({ lang }: { lang: string }) {
  let groups;
  try {
    groups = (await fetchHomepageClaimedBusinesses(lang)).groups;
  } catch {
    return null;
  }
  const visibleGroups = groups;
  if (!visibleGroups.length) return null;
  const labels = copy[lang as keyof typeof copy] || copy.en;

  return (
    <section className="border-y border-slate-200 bg-slate-50 py-12" aria-labelledby="homepage-claimed-heading">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 id="homepage-claimed-heading" className="text-3xl font-black tracking-tight text-slate-950">{labels.title}</h2>
        <div className="mt-8 space-y-10">
          {visibleGroups.map((group) => {
            const countryName = group.country.localized_name || group.country.name;
            const countrySlug = group.country.localized_slug || group.country.slug;
            return (
              <section key={group.country.id} aria-labelledby={`homepage-claimed-country-${group.country.id}`}>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                  <h3 id={`homepage-claimed-country-${group.country.id}`} className="text-xl font-black text-slate-900">{countryName}</h3>
                  <Link prefetch={false} href={localizedCountryPath(lang, countrySlug)} className="text-sm font-bold text-blue-700 hover:underline">
                    {group.count.toLocaleString()} {labels.count}
                  </Link>
                </div>
                <div
                  className="claimed-business-grid"
                  data-claimed-columns={Math.min(group.businesses.length, 6)}
                >
                  {group.businesses.map((business) => <ClaimedBusinessCard key={business.id} business={business} lang={lang} />)}
                </div>
                {group.count > 12 && <Link prefetch={false} href={localizedCountryPath(lang, countrySlug)} className="mt-4 inline-flex text-sm font-bold text-blue-700 hover:underline">View all businesses in {countryName} →</Link>}
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}
