// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { GENERATED_WEBSITE_EDITOR_SECTIONS } from './generated-website-editor-sections.ts';

const labels = GENERATED_WEBSITE_EDITOR_SECTIONS.map((section) => section.label).join('|');
if (labels !== 'Slider|About|Services / Products|Gallery|Why Choose Us|Opening Hours|FAQ|CTA|Contact|Location') {
  throw new Error(`Unexpected Generated Website editor section order: ${labels}`);
}
if (GENERATED_WEBSITE_EDITOR_SECTIONS[0].id !== 'hero') throw new Error('Slider must retain the internal hero section key');
if (new Set(GENERATED_WEBSITE_EDITOR_SECTIONS.map((section) => section.id)).size !== GENERATED_WEBSITE_EDITOR_SECTIONS.length) throw new Error('Editor section IDs must be unique');
