import type { Language, TextTarget, Website } from './model';

export function translationStatus(site: Website, language: Language, target: TextTarget): string {
  if (language === site.languages.primary) return 'Source';
  const row = site.localized[language]?.[target.sectionId];
  const value = target.itemId ? row?.items?.[target.itemId]?.[target.field] : row?.[target.field];
  if (!value?.trim()) return 'Missing translation / using source fallback';
  const key = JSON.stringify([target.sectionId, ...(target.itemId ? ['items', target.itemId] : []), target.field]);
  return site.translationMeta?.[language]?.[key] === 'generated' ? 'Generated translation' : 'Owner-edited translation';
}

export function translationTargets(site: Website): TextTarget[] {
  return Object.entries(site.localized[site.languages.primary] || {}).flatMap(([sectionId, text]) =>
    Object.entries(text).flatMap(([field, value]): TextTarget[] => field === 'items'
      ? Object.entries(text.items || {}).flatMap(([itemId, item]) => Object.entries(item).filter(([, content]) => content?.trim()).map(([field]) => ({sectionId, itemId, field: field as TextTarget['field']})))
      : typeof value === 'string' && value.trim() ? [{sectionId, field: field as TextTarget['field']}] : []));
}
