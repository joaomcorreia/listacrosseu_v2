import type { CountryCategoryCityGroupsResult, Business } from "@/lib/api/listings";
import BusinessCard from "@/components/BusinessCard";

/**
 * The country-category page also has a client enhancement for view toggles and
 * pagination. Keep the first response useful when that enhancement has not
 * hydrated yet: the directory's primary results are rendered on the server.
 */
export default function CountryCategoryServerResults({
  lang,
  groups,
  categoryName,
}: {
  lang: string;
  groups: CountryCategoryCityGroupsResult;
  categoryName: string;
}) {
  return (
    <div className="space-y-10" data-ssr-directory-results="country-category">
      {groups.cities.map((group) => {
        const businesses = [...group.claimed_results, ...group.ordinary_results] as Business[];
        if (!businesses.length) return null;
        const cityName = group.city.localized_name || group.city.name;
        return (
          <section key={group.city.id} aria-labelledby={`ssr-city-${group.city.id}-heading`}>
            <div className="mb-4">
              <h2 id={`ssr-city-${group.city.id}-heading`} className="text-2xl font-bold text-slate-900">
                {cityName}
              </h2>
              <p className="text-sm text-slate-500">{group.total.toLocaleString()} {categoryName.toLowerCase()}</p>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {businesses.map((business) => (
                <BusinessCard key={business.id} business={business as any} lang={lang} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
