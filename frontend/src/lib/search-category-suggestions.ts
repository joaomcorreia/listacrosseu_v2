export type SearchCategoryOption = { label: string; value: string };

function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
}

export function getSearchCategorySuggestions(
  categories: SearchCategoryOption[],
  query: string,
  limit = 4,
): SearchCategoryOption[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery || limit <= 0) return [];
  const terms = normalizedQuery.split(/\s+/).filter((term) => term.length > 2);
  return categories.filter((category) => {
    const label = normalize(`${category.label} ${category.value}`);
    return label.includes(normalizedQuery) || terms.some((term) => label.includes(term));
  }).slice(0, limit);
}
