export type DirectoryCardType = "country_cities" | "popular_business_types" | "european_markets";
export type DirectoryCardLayout = { min_width: number; min_height: number; padding: number; gap: number };
export type DirectoryCardLayouts = Record<DirectoryCardType, DirectoryCardLayout>;

export const DEFAULT_DIRECTORY_CARD_LAYOUTS: DirectoryCardLayouts = {
  country_cities: { min_width: 250, min_height: 150, padding: 20, gap: 20 },
  popular_business_types: { min_width: 220, min_height: 130, padding: 20, gap: 16 },
  european_markets: { min_width: 280, min_height: 300, padding: 20, gap: 20 },
};

export function normalizeDirectoryCardLayouts(value: unknown): DirectoryCardLayouts {
  const result = structuredClone(DEFAULT_DIRECTORY_CARD_LAYOUTS);
  if (!value || typeof value !== "object") return result;
  for (const cardType of Object.keys(result) as DirectoryCardType[]) {
    const candidate = (value as Record<string, unknown>)[cardType];
    if (!candidate || typeof candidate !== "object") continue;
    for (const [key, minimum, maximum] of [["min_width", 180, 360], ["min_height", 100, 500], ["padding", 8, 40], ["gap", 8, 32]] as const) {
      const number = (candidate as Record<string, unknown>)[key];
      if (typeof number === "number" && Number.isInteger(number) && number >= minimum && number <= maximum) {
        result[cardType][key] = number;
      }
    }
  }
  return result;
}

export function responsiveCardGridStyle(layout: DirectoryCardLayout) {
  return {
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${layout.min_width}px), 1fr))`,
    gap: `${layout.gap}px`,
  } as const;
}
