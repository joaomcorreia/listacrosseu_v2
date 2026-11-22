import assert from 'node:assert/strict';
// @ts-expect-error Node's native TypeScript runner requires the source extension.
import { reorderGeneratedHeroSlides, visibleGeneratedHeroSlides } from './generated-hero-slider-model.ts';
const slides = [
  { title: 'One', order: 0 }, { title: 'Two', order: 1 }, { title: 'Three', order: 2 }, { title: 'Four', order: 3 }, { title: 'Five', order: 4 },
];
assert.equal(visibleGeneratedHeroSlides(slides, 'single').length, 1);
assert.equal(visibleGeneratedHeroSlides(slides, 'slider').length, 4);
assert.equal(reorderGeneratedHeroSlides(slides.slice(0, 2), 0, 1)[0].title, 'Two');
assert.equal(reorderGeneratedHeroSlides(slides.slice(0, 2), 1, 1)[1].title, 'Two');
