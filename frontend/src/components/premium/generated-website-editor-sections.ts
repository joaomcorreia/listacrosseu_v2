export const GENERATED_WEBSITE_EDITOR_SECTIONS = [
  { id: 'hero', label: 'Slider' },
  { id: 'about', label: 'About' },
  { id: 'services', label: 'Services / Products' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'why_choose', label: 'Why Choose Us' },
  { id: 'opening_hours', label: 'Opening Hours' },
  { id: 'faq', label: 'FAQ' },
  { id: 'cta', label: 'CTA' },
  { id: 'contact', label: 'Contact' },
  { id: 'location', label: 'Location' },
] as const;

export type GeneratedWebsiteEditorSectionId = typeof GENERATED_WEBSITE_EDITOR_SECTIONS[number]['id'];
