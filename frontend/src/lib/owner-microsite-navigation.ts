export const OWNER_MICROSITE_SECTIONS = [
  { id: 'business', label: 'Business details' },
  { id: 'about', label: 'About Us' },
  { id: 'what_we_do', label: 'What We Do' },
  { id: 'why_choose', label: 'Why Choose Us' },
  { id: 'photos', label: 'Photos' },
  { id: 'videos', label: 'Videos' },
  { id: 'hours', label: 'Opening hours' },
  { id: 'faq', label: 'FAQ' },
  { id: 'contact', label: 'Contact' },
] as const;

export type OwnerMicroSiteSection = (typeof OWNER_MICROSITE_SECTIONS)[number]['id'];

export function resolveOwnerMicroSiteSection(value: string | null | undefined): OwnerMicroSiteSection {
  return OWNER_MICROSITE_SECTIONS.find((section) => section.id === value)?.id || 'business';
}
