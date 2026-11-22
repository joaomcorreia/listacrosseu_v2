import Link from "@/components/NavigationLink";
import { getTranslations } from "@/i18n/translations";
import { localizedPath } from "@/lib/localized-routes";
import { fetchPopularCategories } from "@/lib/category-directory";
import CategoryCard from "@/components/CategoryCard";

export const POPULAR_CATEGORY_LIMIT = 6;
const titles: Record<string, string> = { en: "Popular Categories", pt: "Categorias populares", nl: "Populaire categorieën", fr: "Catégories populaires", de: "Beliebte Kategorien", es: "Categorías populares" };

export default async function PopularCategoriesSection({ lang }: { lang: string }) {
  const categories = await fetchPopularCategories(lang).catch(() => []);
  const visible = categories.slice(0, POPULAR_CATEGORY_LIMIT);
  if (!visible.length) return null;
  const t = getTranslations(lang);
  return <section className="w-full border-y border-slate-200 bg-slate-50 py-12 sm:py-14" aria-labelledby="homepage-popular-categories-heading"><div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-purple-700">ListAcrossEU</p><h2 id="homepage-popular-categories-heading" className="mt-2 text-3xl font-black tracking-tight text-slate-950">{titles[lang] || titles.en}</h2></div><Link href={localizedPath(lang, "categories")} className="text-sm font-bold text-purple-700 hover:underline">{t.directory.categories.viewAllCategories} →</Link></div><div className="mt-7 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{visible.map((category) => <CategoryCard key={category.id} category={category} lang={lang} />)}</div></div></section>;
}
