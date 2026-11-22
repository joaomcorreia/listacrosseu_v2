import flagAssetCodes from './flag-asset-codes.json';

export type FlagStyle =
  | 'hero-icon-flags'
  | 'lang-flags'
  | 'rectangle-flags'
  | 'round-flags'
  | 'wave-flags';

const FLAG_CODE_ALIASES: Partial<Record<FlagStyle, Record<string, string>>> = {
  'hero-icon-flags': { gb: 'uk' },
  'lang-flags': { en: 'uk' },
  'rectangle-flags': { uk: 'gb' },
  'round-flags': { gb: 'uk' },
};

/** Build a URL for an existing flag family, preserving the asset's real filename. */
export function getFlagAssetUrl(style: FlagStyle, code: string): string | undefined {
  const normalized = code.trim().toLowerCase();
  const assetCode = FLAG_CODE_ALIASES[style]?.[normalized] || normalized;
  const actualFileCode = flagAssetCodes[style].find((available) => available.toLowerCase() === assetCode);
  if (!actualFileCode) return undefined;
  return `/images/flags/${style}/${actualFileCode}.webp`;
}

export function getLanguageFlagUrl(languageCode: string): string | undefined {
  return getFlagAssetUrl('lang-flags', languageCode.split('-')[0]);
}
