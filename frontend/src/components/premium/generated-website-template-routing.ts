import type { GeneratedWebsiteVisualTemplateId } from './generated-website-visual-template-catalog';
import { DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID, resolveGeneratedWebsiteTemplateFamily } from './generated-website-template-ids';

const PREVIEW_TEMPLATE_ALIASES: Readonly<Record<string, GeneratedWebsiteVisualTemplateId>> = {
  current: 'classic-business',
};

/**
 * Resolve a saved Website template for both public rendering and private
 * preview. A query override is preview-only; without one this is entirely
 * driven by the persisted draft or published snapshot value.
 */
export function resolveGeneratedWebsiteVisualTemplateId(
  storedTemplateId?: string,
  previewTemplateId?: string,
): GeneratedWebsiteVisualTemplateId {
  const override = String(previewTemplateId || '').trim().toLowerCase();
  if (override && PREVIEW_TEMPLATE_ALIASES[override]) return PREVIEW_TEMPLATE_ALIASES[override];
  if (override) return resolveGeneratedWebsiteTemplateFamily(override);
  return resolveGeneratedWebsiteTemplateFamily(storedTemplateId || DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID);
}
