import Image from "next/image";
import Link from "@/components/NavigationLink";
import { Layers } from "lucide-react";
import { getTranslations } from "@/i18n/translations";
import { localizedCategoryPath, localizedPath } from "@/lib/localized-routes";
import { INTERNAL_BACKEND_URL } from "@/lib/env.server";

type CategoryLink = { id: number; name: string; localized_name: string; slug: string; localized_slug: string; image_url: string | null; business_count: number };
type CategoryGroup = { id: number; parent: CategoryLink; children: CategoryLink[] };

const copy: Record<string, { title: string; description: string; viewAll: string }> = {
  en: { title: "Explore by category", description: "Browse curated business areas and the services within them.", viewAll: "View all" },
  pt: { title: "Explore por categoria", description: "Descubra áreas de atividade e os serviços relacionados.", viewAll: "Ver tudo" },
  nl: { title: "Ontdek per categorie", description: "Bekijk geselecteerde bedrijfstakken en de bijbehorende diensten.", viewAll: "Bekijk alles" },
  fr: { title: "Explorer par catégorie", description: "Découvrez des secteurs sélectionnés et les services associés.", viewAll: "Tout voir" },
  de: { title: "Nach Kategorie entdecken", description: "Entdecken Sie ausgewählte Branchen und passende Dienstleistungen.", viewAll: "Alle anzeigen" },
  es: { title: "Explorar por categoría", description: "Descubra sectores seleccionados y sus servicios relacionados.", viewAll: "Ver todo" },
};

async function fetchCategoryGroups(lang: string): Promise<CategoryGroup[]> {
  try {
    const response = await fetch(`${INTERNAL_BACKEND_URL}/api/listings/homepage-category-groups/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" });
    if (!response.ok) return [];
    const data = await response.json() as { groups?: CategoryGroup[] };
    return Array.isArray(data.groups) ? data.groups : [];
  } catch {
    return [];
  }
}

export default async function CategoryGroupsSection({ lang = "en" }: { lang?: string }) {
  const [groups, labels] = await Promise.all([
    fetchCategoryGroups(lang),
    Promise.resolve(copy[lang] || copy.en),
  ]);
  if (!groups.length) return null;
  const categoriesLabel = getTranslations(lang).directory.categories.viewAllCategories;

  return (
    <section aria-labelledby="homepage-category-groups-heading" className="border-y border-slate-200 bg-white py-12 sm:py-16">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-purple-700">ListAcrossEU</p>
            <h2 id="homepage-category-groups-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">{labels.title}</h2>
            <p className="mt-2 text-base text-slate-600">{labels.description}</p>
          </div>
          <Link href={localizedPath(lang, "categories")} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-sm text-sm font-bold text-purple-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purple-700">
            {categoriesLabel}<span aria-hidden="true"> &#8594;</span>
          </Link>
        </header>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {groups.map(({ id, parent, children }) => {
            const parentName = parent.localized_name || parent.name;
            const parentHref = localizedCategoryPath(lang, parent.localized_slug || parent.slug);
            return (
              <article key={id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-purple-200 hover:shadow-md">
                <Link href={parentHref} aria-label={`${parentName} category`} className="group relative block h-48 overflow-hidden bg-gradient-to-br from-purple-100 via-slate-100 to-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-purple-700 sm:h-52">
                  {parent.image_url ? (
                    <Image src={parent.image_url} alt={parentName} fill sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw" unoptimized className="object-cover transition duration-300 group-hover:scale-[1.02]" />
                  ) : (
                    <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-purple-500"><Layers size={54} strokeWidth={1.4} /></span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent px-5 pb-4 pt-12 text-2xl font-black text-white">{parentName}</span>
                </Link>
                <div className="p-5">
                  <ul aria-label={`${parentName} subcategories`} className="flex flex-wrap gap-2">
                    {children.map((child) => (
                      <li key={child.id}>
                        <Link href={localizedCategoryPath(lang, child.localized_slug || child.slug)} className="inline-flex min-h-10 items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-purple-300 hover:bg-purple-50 hover:text-purple-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-700">
                          {child.localized_name || child.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link href={parentHref} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-bold text-purple-700 hover:text-purple-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-700">
                    {labels.viewAll} {parentName}<span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
