import { localizedCategoryPath } from './localized-routes';

export type DirectoryLinkCategory = {
  id?: number;
  name?: string;
  slug?: string;
  localized_name?: string;
  localized_slug?: string;
  is_public?: boolean;
  visibility_mode?: string;
  directory_link_eligible?: boolean;
};

export function getDirectoryCategoryHref(category: DirectoryLinkCategory | null | undefined, lang: string): string | null {
  if (
    !category?.id ||
    !category.slug ||
    category.is_public !== true ||
    category.visibility_mode !== 'normal' ||
    category.directory_link_eligible !== true ||
    category.slug === 'uncategorized'
  ) return null;

  return localizedCategoryPath(lang, category.localized_slug || category.slug);
}
