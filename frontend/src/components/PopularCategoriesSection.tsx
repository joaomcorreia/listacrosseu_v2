import { fetchHomepagePopularCategories, fetchPopularCategories } from "@/lib/category-directory";
import PopularCategoryCarousel from "@/components/PopularCategoryCarousel";

export const POPULAR_CATEGORY_LIMIT = 24;

export default async function PopularCategoriesSection({ lang }: { lang: string }) {
  const [configured, available] = await Promise.all([
    fetchHomepagePopularCategories(lang).catch(() => []),
    fetchPopularCategories(lang).catch(() => []),
  ]);
  const selected = configured.length ? configured : available
    .filter((category) => (category.business_count || 0) > 0)
    .sort((left, right) => (right.business_count || 0) - (left.business_count || 0) || left.name.localeCompare(right.name));
  const visible = selected.slice(0, POPULAR_CATEGORY_LIMIT);
  if (!visible.length) return null;
  return <PopularCategoryCarousel categories={visible} lang={lang} />;
}
