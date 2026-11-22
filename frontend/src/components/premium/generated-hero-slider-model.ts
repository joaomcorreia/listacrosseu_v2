import type { GeneratedHeroMode, GeneratedHeroSlide } from './generated-page-schema';

export function visibleGeneratedHeroSlides(slides: GeneratedHeroSlide[], mode?: GeneratedHeroMode) {
  const ordered = slides.filter((slide) => slide.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).slice(0, 4);
  return mode === 'slider' ? ordered : ordered.slice(0, 1);
}

export function reorderGeneratedHeroSlides(slides: GeneratedHeroSlide[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= slides.length) return slides;
  const next = [...slides];
  [next[index], next[target]] = [next[target], next[index]];
  return next.map((slide, itemIndex) => ({ ...slide, order: itemIndex }));
}
