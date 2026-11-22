// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { buildGeneratedWebsiteSavePayload } from './GeneratedWebsiteEditorController.tsx';

const draft = { business_id: 1, business_name: 'Test', business_slug: 'test', template_id: 'restaurant-editorial', template_variant: 'default', website: { target_location: '', target_city: '', target_region: '', target_country: '', service_area: '', layout_mode: 'one_page', theme: { primary: '#123456', dark: '#000000' }, effects: {}, settings: {}, appearance: {}, contact: {}, language_config: {}, localized: {}, sections: { hero: { enabled: true, title: 'Hero', tagline: '', image: '' }, about: { enabled: true, title: 'About', text: '' }, services: { enabled: true, items: [] }, gallery: { enabled: false, items: [] }, contact: { enabled: true, address: '', city: '', region: '', country: '' } }, section_designs: {}, selected_plan: 'one_language', social_links: {}, location: {}, contact_form: {}, review: { required_sections: [], confirmed_sections: [], homepage_confirmed: false, confirmed_languages: {} } } } as any;
const payload = buildGeneratedWebsiteSavePayload(draft);
if (payload.template_id !== 'restaurant-editorial') throw new Error('Shared save payload lost the template ID');
if (payload.sections !== draft.website.sections) throw new Error('Shared save payload did not preserve the canonical sections');
if ('business_id' in payload) throw new Error('Save payload leaked the outer draft envelope');
