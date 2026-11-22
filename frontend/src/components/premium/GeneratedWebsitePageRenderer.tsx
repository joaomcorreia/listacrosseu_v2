'use client';

import { resolveGeneratedWebsiteVisualTemplate, type GeneratedWebsiteVisualTemplateProps } from './generated-website-visual-template-registry';
import { GeneratedWebsiteBackToTop } from './GeneratedWebsiteSharedBehaviors';
import { GeneratedWebsiteAppearanceLayer } from './GeneratedWebsiteAppearance';

// Thin page dispatcher: all page views still consume the same normalized website
// object and the same rendered editor. Dedicated compositions can be extracted
// here later without creating page-specific content stores.
export default function GeneratedWebsitePageRenderer(props: GeneratedWebsiteVisualTemplateProps & { visualTemplate?: string }) {
  const template = resolveGeneratedWebsiteVisualTemplate(props.visualTemplate);
  const Renderer = template.renderer;
  return <div className="generated-website-renderer scroll-smooth motion-reduce:scroll-auto [&_[id]]:scroll-mt-24">
    <GeneratedWebsiteAppearanceLayer website={props.initial} page={props.activePage || 'home'}>
      <Renderer {...props} />
    </GeneratedWebsiteAppearanceLayer>
    <GeneratedWebsiteBackToTop avoidEditorControls={Boolean(props.privatePreview && !props.readOnly)} />
  </div>;
}
