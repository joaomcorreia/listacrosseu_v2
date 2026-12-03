export type HomepageCmsSection = {
  id: number;
  key: string;
  type: string;
  order: number;
  active: boolean;
  title?: string;
  subtitle?: string;
};

export const HOMEPAGE_SKIPPED_TYPES = new Set(["category_grid", "listings_claimed", "listings_premium"]);
const HOMEPAGE_OBSOLETE_KEYS = new Set(["country_explorer"]);

const TYPE_LABELS: Record<string, string> = {
  hero: "Hero", cta_band: "Call to action", country_grid: "Explore by Country",
  market_columns: "Top Cities by Business Activity", feature_cards: "Why Choose ListAcrossEU",
  blog_featured: "Featured Blog Posts", blog_cards: "Blog posts", listings_mixed: "Free listings",
  problem_solution: "Problem and solution", benefits: "Benefits", how_it_works: "How it works",
  trust_gdpr: "Trust and privacy", who_its_for: "Who it is for", future_features: "Future features",
  final_cta: "Final call to action", homepage_explore_country: "Explore by Country",
  homepage_popular_categories: "Popular Categories", homepage_claimed_businesses: "Claimed Businesses",
  homepage_category_groups: "Explore by category",
};

export function isHomepageCmsSectionSupported(section: HomepageCmsSection) {
  return !HOMEPAGE_SKIPPED_TYPES.has(section.type) && Boolean(TYPE_LABELS[section.type]);
}

export function isHomepageCmsSectionRendered(section: HomepageCmsSection) {
  return section.active && !HOMEPAGE_OBSOLETE_KEYS.has(section.key) && isHomepageCmsSectionSupported(section);
}

export function homepageSectionLabel(section: HomepageCmsSection) {
  return section.title?.trim() || TYPE_LABELS[section.type] || section.key;
}

export type HomepageEditorSection = HomepageCmsSection;
