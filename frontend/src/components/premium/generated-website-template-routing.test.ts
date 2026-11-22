// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { resolveGeneratedWebsiteVisualTemplateId } from './generated-website-template-routing.ts';

const expected = new Map([
  ['classic-business', 'classic-business'],
  ['service-pro', 'service-pro'],
  ['restaurant-editorial', 'restaurant-editorial'],
  ['astrology-cosmic', 'astrology-cosmic'],
  ['editorial-v1', 'classic-business'],
  ['barber', 'classic-business'],
]);

for (const [stored, resolved] of expected) {
  if (resolveGeneratedWebsiteVisualTemplateId(stored) !== resolved) {
    throw new Error(`${stored} did not resolve to ${resolved}`);
  }
}

if (resolveGeneratedWebsiteVisualTemplateId('restaurant-editorial', 'astrology-cosmic') !== 'astrology-cosmic') {
  throw new Error('A private preview override did not take precedence');
}
if (resolveGeneratedWebsiteVisualTemplateId('unknown-template') !== 'classic-business') {
  throw new Error('Unknown stored values did not fail safely to Classic Business');
}
