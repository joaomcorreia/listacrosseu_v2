'use client';
import { useRef, useState } from 'react';
import Hero from './sections/Hero';
import type { SectionProps } from './sections/common';
import type { Appearance } from './model';
import { safeMedia } from './model';
import { heroSlides, SPLIT_HERO_VARIANTS } from './hero-slides';
import { websiteLabels } from './languages';
import SectionMotion from './SectionMotion';



/** Manual navigation: no unexpected rotation, timers or hidden image preloads. */
export default function HeroCarousel(props: SectionProps & { appearance: Appearance }) {
  const slides = heroSlides(props.section);
  const [index, setIndex] = useState(0);
  const active = Math.min(index, slides.length - 1), slide = slides[active];
  const touch = useRef<{ x: number; y: number } | null>(null);
  const primary = slide.id === 'primary';
  const mediaId = slide.mediaId ?? (primary ? props.section.media[0] : undefined);
  const override = primary && slide.mediaId === undefined ? props.appearance.image : undefined;
  const media = override !== undefined ? { ...props.site.shared.media, 'hero-override': { src: override } } : props.site.shared.media;
  const section = { ...props.section, media: override !== undefined ? ['hero-override'] : mediaId ? [mediaId] : [] };
  const site = { ...props.site, shared: { ...props.site.shared, media } };
  const backdrop = !SPLIT_HERO_VARIANTS.includes(section.variant) ? safeMedia(media[section.media[0]]?.src || '') : '';
  const labels = websiteLabels(props.language);
  const go = (step: number) => setIndex((active + step + slides.length) % slides.length);
  return <div className="ge-hero-carousel" data-slide={active + 1} onTouchStart={event => {
    if ((event.target as HTMLElement).closest('a,button,[contenteditable]')) return;
    touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }} onTouchEnd={event => {
    if (!touch.current) return;
    const dx = event.changedTouches[0].clientX - touch.current.x, dy = event.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (slides.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }}>
    {/* Only the visible image is mounted; slide one receives loading priority. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {backdrop && <div className="ge-backdrop" aria-hidden="true"><img src={backdrop} alt="" loading={active === 0 ? 'eager' : 'lazy'} fetchPriority={active === 0 ? 'high' : 'auto'} /></div>}
    <SectionMotion preset={site.preset} section={section}><Hero {...props} site={site} section={section} textItemId={primary ? undefined : slide.id} actionTarget={slide.target} imagePriority={active === 0} /></SectionMotion>
    {slides.length > 1 && <div className="ge-slide-controls" role="group" aria-label="Hero slides">
      <button aria-label={labels.previousSlide} onClick={() => go(-1)}>←</button>
      {slides.map((entry, i) => <button key={entry.id} aria-label={`${labels.slide} ${i + 1}`} aria-pressed={i === active} onClick={() => setIndex(i)}>{i + 1}</button>)}
      <button aria-label={labels.nextSlide} onClick={() => go(1)}>→</button>
      <span className="ge-sr-only" aria-live="polite">{labels.slide} {active + 1} / {slides.length}</span>
    </div>}
  </div>;
}
