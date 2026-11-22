import creationPresets from '../../../../shared/generated-website-creation-presets.json';
import { HOTEL_GUESTHOUSE } from './presets/hotel-guesthouse';
import { FITNESS_TRAINING } from './presets/fitness-training';
import { BARBER_GROOMING } from './presets/barber-grooming';
import { LOCAL_BUSINESS_CLASSIC } from './presets/local-business-classic';
import { MODERN_LOCAL_BUSINESS } from './presets/modern-local-business';
import { LEGAL_CONSULTING } from './presets/legal-consulting';
import { CREATIVE_STUDIO } from './presets/creative-studio';
import { MODERN_RETAIL } from './presets/modern-retail';
import { CAFE_BAKERY } from './presets/cafe-bakery';
import { MODERN_RESTAURANT } from './presets/modern-restaurant';
import { TAKEAWAY_STREET_FOOD } from './presets/takeaway-street-food';
import { CONTRACTOR_CONSTRUCTION } from './presets/contractor-construction';
import { PREMIUM_HOME_SERVICE } from './presets/premium-home-service';
import { BEAUTY_WELLNESS } from './presets/beauty-wellness';
import { HOME_SERVICES } from './presets/home-services';
import { SECTION_TYPES, type Preset } from './model';
import { STUDIO_BUSINESS as BASE_STUDIO_BUSINESS } from './presets/studio-business';
import { PROFESSIONAL_FOCUS } from './presets/professional-focus';
import { ATELIER_BOUTIQUE } from './presets/atelier-boutique';
import { GARAGE_WORKS } from './presets/garage-works';


/** Presentation only: no business name, translations, images, prices or content. */
const BASE_RESTAURANT_EDITORIAL: Preset = {
  id: 'restaurant-editorial-v2', name: 'Restaurant Editorial',
  tokens: {
    background: '#f7f3eb', foreground: '#28372d', accent: '#9b492e',
    headingFont: 'Georgia, Times New Roman, serif', bodyFont: 'Arial, Helvetica, sans-serif',
    maxWidth: '1240px', sectionSpace: 'clamp(56px, 7vw, 100px)',
  },
  sections: SECTION_TYPES.map((type) => ({
    type, variant: ({ hero: 'photographic', about: 'split', services: 'menu', gallery: 'triptych', highlights: 'numbered', contact: 'split' } as Record<string, string>)[type] || 'editorial',
    appearance: type === 'hero' || type === 'cta' ? { background: '#28372d', foreground: '#fffaf0', overlay: type === 'hero' ? 0.58 : 0.7 }
      : type === 'footer' ? { background: '#28372d', foreground: '#fffaf0' }
      : type === 'services' || type === 'faq' ? { background: '#fffcf6' } : {},
  })),
};

export function getPreset(id: string): Preset {
  const preset = TEMPLATE_PRESETS.find((entry) => entry.id === id);
  if (!preset) throw new Error(`Unknown preset: ${id}`);
  return preset;
}

const BASE_PRESETS = [BASE_RESTAURANT_EDITORIAL, BASE_STUDIO_BUSINESS, PROFESSIONAL_FOCUS, ATELIER_BOUTIQUE, GARAGE_WORKS, HOME_SERVICES, CONTRACTOR_CONSTRUCTION, PREMIUM_HOME_SERVICE, BEAUTY_WELLNESS, CAFE_BAKERY, MODERN_RESTAURANT, TAKEAWAY_STREET_FOOD, LEGAL_CONSULTING, CREATIVE_STUDIO, MODERN_RETAIL, HOTEL_GUESTHOUSE, FITNESS_TRAINING, BARBER_GROOMING, LOCAL_BUSINESS_CLASSIC, MODERN_LOCAL_BUSINESS];

/** One shared manifest defines section defaults for creation and frontend rendering. */
export const TEMPLATE_PRESETS: Preset[] = BASE_PRESETS.map(preset => ({ ...preset, pageVariants: creationPresets.find(entry => entry.id === preset.id)!.pageVariants as import('./pages').PageVariants, sections: preset.sections.map(section => ({
  ...section, variant: creationPresets.find(entry => entry.id === preset.id)?.sections.find(entry => entry.type === section.type)?.variant || section.variant,
})) }));

export const RESTAURANT_EDITORIAL = getPreset('restaurant-editorial-v2');
export const STUDIO_BUSINESS = getPreset('studio-business-v2');
