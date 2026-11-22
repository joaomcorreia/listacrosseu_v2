'use client';

import type { ComponentType } from 'react';
import GeneratedWebsiteTemplate from './GeneratedWebsiteTemplate';
import RestaurantReferenceTemplate from './RestaurantReferenceTemplate';
import AstrologyCosmicTemplate from './AstrologyCosmicTemplate';
import RestaurantModernBistroTemplate from './RestaurantModernBistroTemplate';
import { buildFullGeneratedWebsiteShowcase, type GeneratedWebsiteVisualTemplateShowcase } from './generatedWebsiteShowcase';
import { findMatchingGeneratedWebsiteVisualTemplates, GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG, type GeneratedWebsiteTemplateMatchQuery, type GeneratedWebsiteVisualTemplateCatalogEntry, type GeneratedWebsiteVisualTemplateId } from './generated-website-visual-template-catalog';
import { resolveGeneratedWebsiteVisualTemplateId } from './generated-website-template-routing';
import type { GeneratedWebsite, GeneratedWebsitePage } from './generated-page-schema';

export type { GeneratedWebsiteTemplateMatchQuery, GeneratedWebsiteVisualTemplateId } from './generated-website-visual-template-catalog';

export type GeneratedWebsiteVisualTemplateProps = {
  initial: GeneratedWebsite;
  businessId: string;
  lang: string;
  readOnly?: boolean;
  privatePreview?: boolean;
  activePage?: GeneratedWebsitePage;
  visualTemplateShowcase?: GeneratedWebsiteVisualTemplateShowcase;
};

export type GeneratedWebsiteVisualTemplate = GeneratedWebsiteVisualTemplateCatalogEntry & {
  renderer: ComponentType<GeneratedWebsiteVisualTemplateProps>;
};

function CurrentGeneratedWebsiteRenderer(props: GeneratedWebsiteVisualTemplateProps) {
  return <GeneratedWebsiteTemplate {...props} />;
}

function RestaurantEditorialRenderer({ initial, businessId, lang, activePage, privatePreview, readOnly, visualTemplateShowcase }: GeneratedWebsiteVisualTemplateProps) {
  const preview = visualTemplateShowcase === 'full' ? buildFullGeneratedWebsiteShowcase(initial) : initial;
  return <RestaurantReferenceTemplate initial={preview} lang={lang} activePage={activePage} businessId={businessId} privatePreview={privatePreview} readOnly={readOnly} />;
}

function AstrologyCosmicRenderer({ initial, lang, activePage, visualTemplateShowcase }: GeneratedWebsiteVisualTemplateProps) {
  const preview = visualTemplateShowcase === 'full' ? buildFullGeneratedWebsiteShowcase(initial) : initial;
  return <AstrologyCosmicTemplate initial={preview} lang={lang} activePage={activePage} />;
}

function RestaurantModernRenderer(props: GeneratedWebsiteVisualTemplateProps) {
  return <RestaurantModernBistroTemplate {...props} variant="modern" />;
}

function RestaurantBistroRenderer(props: GeneratedWebsiteVisualTemplateProps) {
  return <RestaurantModernBistroTemplate {...props} variant="bistro" />;
}

function RestaurantFineDiningRenderer(props: GeneratedWebsiteVisualTemplateProps) {
  return <RestaurantModernBistroTemplate {...props} variant="fine-dining" />;
}

const RENDERERS: Record<GeneratedWebsiteVisualTemplateId, ComponentType<GeneratedWebsiteVisualTemplateProps>> = {
  'classic-business': CurrentGeneratedWebsiteRenderer,
  'service-pro': CurrentGeneratedWebsiteRenderer,
  'restaurant-editorial': RestaurantEditorialRenderer,
  'restaurant-modern': RestaurantModernRenderer,
  'restaurant-bistro': RestaurantBistroRenderer,
  'restaurant-fine-dining': RestaurantFineDiningRenderer,
  'astrology-cosmic': AstrologyCosmicRenderer,
};

export const GENERATED_WEBSITE_VISUAL_TEMPLATES: readonly GeneratedWebsiteVisualTemplate[] = GENERATED_WEBSITE_VISUAL_TEMPLATE_CATALOG
  .map((template) => ({ ...template, renderer: RENDERERS[template.id] }));

export function listGeneratedWebsiteVisualTemplates() {
  return GENERATED_WEBSITE_VISUAL_TEMPLATES;
}

export function getGeneratedWebsiteVisualTemplate(id?: string) {
  return GENERATED_WEBSITE_VISUAL_TEMPLATES.find((template) => template.id === id);
}

export function resolveGeneratedWebsiteVisualTemplate(id?: string): GeneratedWebsiteVisualTemplate {
  const canonicalId = resolveGeneratedWebsiteVisualTemplateId(id);
  return getGeneratedWebsiteVisualTemplate(canonicalId) || GENERATED_WEBSITE_VISUAL_TEMPLATES[0];
}

export function findGeneratedWebsiteVisualTemplates(query: GeneratedWebsiteTemplateMatchQuery = {}) {
  return findMatchingGeneratedWebsiteVisualTemplates(GENERATED_WEBSITE_VISUAL_TEMPLATES, query);
}
