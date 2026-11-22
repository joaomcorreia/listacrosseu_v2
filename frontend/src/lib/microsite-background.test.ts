import assert from 'node:assert/strict';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { resolveBackgroundUploadUrl } from './microsite-background.ts';

const response = {
  background_image: '/media/business-old.jpg',
  claimed_listing_draft: {
    background_image: '/media/business-old.jpg',
    microsite_backgrounds: { about: '/media/about.jpg', faq: '/media/faq.jpg' },
    microsite_appearance: { about: { background_image: '/media/about.jpg' } },
  },
};

assert.equal(resolveBackgroundUploadUrl(response, 'about'), '/media/about.jpg');
assert.equal(resolveBackgroundUploadUrl(response, 'faq'), '/media/faq.jpg');
assert.equal(resolveBackgroundUploadUrl(response, 'business'), '/media/business-old.jpg');
assert.equal(resolveBackgroundUploadUrl({ background_image: '/media/old.jpg', claimed_listing_draft: { microsite_backgrounds: { about: '/media/new.jpg' } } }, 'about'), '/media/new.jpg');
