import { MICROSITE_PAGE_REGISTRY, type RegisteredMicrositePageId } from './microsite-page-order';

export const OWNER_MICROSITE_SECTIONS = MICROSITE_PAGE_REGISTRY.map(({ id, ownerLabel, uiKey }) => ({
  id,
  label: ownerLabel,
  uiKey,
})) as Array<{ id: RegisteredMicrositePageId; label: string; uiKey: string }>;

export type OwnerMicroSiteSection = RegisteredMicrositePageId;

export function resolveOwnerMicroSiteSection(value: string | null | undefined): OwnerMicroSiteSection {
  if (value === 'opening_hours') return 'hours';
  return OWNER_MICROSITE_SECTIONS.find((section) => section.id === value)?.id || 'business';
}
