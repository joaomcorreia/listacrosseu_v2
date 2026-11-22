import type { GeneratedAboutFeature, GeneratedFaqItem, GeneratedOpeningHour, GeneratedWebsite } from './generated-page-schema';

export type GeneratedWebsiteVisualTemplateShowcase = 'full';

const showcaseServices = [
  { name: 'Featured service', description: 'Preview content for this section.' },
  { name: 'Specialist support', description: 'Preview content for this section.' },
  { name: 'Personal consultations', description: 'Preview content for this section.' },
  { name: 'Flexible options', description: 'Preview content for this section.' },
];
const showcaseHighlights: GeneratedAboutFeature[] = [
  { title: 'Personal approach', description: 'Preview content for this section.' },
  { title: 'Trusted experience', description: 'Preview content for this section.' },
  { title: 'Thoughtful service', description: 'Preview content for this section.' },
];
const showcaseHours: GeneratedOpeningHour[] = [
  { day: 'Monday – Friday', hours: '09:00 – 18:00' },
  { day: 'Saturday', hours: 'By appointment' },
  { day: 'Sunday', hours: 'Closed' },
];
const showcaseFaqs: GeneratedFaqItem[] = [
  { question: 'How can I get started?', answer: 'Preview answer for the FAQ layout.' },
  { question: 'How can I get in touch?', answer: 'Preview answer for the FAQ layout.' },
  { question: 'Where can I find you?', answer: 'Preview answer for the FAQ layout.' },
];

function fill<T>(existing: T[], fallback: T[], minimum: number) {
  return existing.length >= minimum ? existing : [...existing, ...fallback.slice(0, minimum - existing.length)];
}

/**
 * Adds non-persisted content only for development previews whose source data
 * is too sparse to exercise a complete visual template.
 */
export function buildFullGeneratedWebsiteShowcase(input: GeneratedWebsite): GeneratedWebsite {
  const website = input.website;
  const sections = website.sections;
  const actualServices = sections.services.items.filter((item) => typeof item === 'string'
    ? Boolean(item.trim())
    : Boolean(item.name?.trim() && !item.private_placeholder));
  const actualHighlights = sections.why_choose?.highlights?.filter((item) => item.title || item.description) || [];
  const actualHours = sections.opening_hours?.items?.filter((item) => item.day || item.hours) || [];
  const actualFaqs = sections.faq?.items?.filter((item) => item.question || item.answer) || [];
  const contact = website.contact || { phone: '', email: '', website: '' };

  return {
    ...input,
    website: {
      ...website,
      social_links: { ...(website.social_links || {}) },
      contact_form: { enabled: true, ...(website.contact_form || {}) },
      sections: {
        ...sections,
        hero: { ...sections.hero, enabled: true, title: sections.hero.title || input.business_name, tagline: sections.hero.tagline || 'Preview content for the hero section.', cta_label: sections.hero.cta_label || 'Learn more', secondary_cta_label: sections.hero.secondary_cta_label || 'Get in touch' },
        about: { ...sections.about, enabled: true, eyebrow: sections.about.eyebrow || 'About', title: sections.about.title || `Meet ${input.business_name}`, intro: sections.about.intro || sections.about.text || 'Preview content for the About section.' },
        services: { ...sections.services, enabled: true, eyebrow: sections.services.eyebrow || 'Services', title: sections.services.title || 'What we offer', intro: sections.services.intro || 'Preview content for the services section.', items: fill(actualServices, showcaseServices, 4) },
        why_choose: { enabled: true, title: sections.why_choose?.title || 'Why choose us', text: sections.why_choose?.text || 'Preview content for the Why Choose Us section.', highlights: fill(actualHighlights, showcaseHighlights, 3) },
        opening_hours: { enabled: true, title: sections.opening_hours?.title || 'Opening hours', items: fill(actualHours, showcaseHours, 3) },
        faq: { enabled: true, title: sections.faq?.title || 'Frequently asked questions', items: fill(actualFaqs, showcaseFaqs, 3) },
        contact: { ...sections.contact, enabled: true, location_label: sections.contact.location_label || 'Location', location_title: sections.contact.location_title || 'Find us', location_intro: sections.contact.location_intro || 'Preview content for the location section.' },
      },
      contact: { ...contact, title: contact.title || 'Let’s connect', message: contact.message || 'Preview content for the contact section.' },
    },
  };
}
