'use client';

import { useEffect, useMemo, useState } from 'react';
import type { GeneratedHeroMode, GeneratedHeroSlide } from './generated-page-schema';
import { visibleGeneratedHeroSlides } from './generated-hero-slider-model';

export default function GeneratedHeroSlider({ slides, renderSlide, primary, mode }: { slides: GeneratedHeroSlide[]; renderSlide: (slide: GeneratedHeroSlide, index: number) => React.ReactNode; primary: string; mode?: GeneratedHeroMode }) {
  const ordered = useMemo(() => visibleGeneratedHeroSlides(slides, mode), [mode, slides]);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  useEffect(() => { if (ordered.length < 2 || paused || reducedMotion) return; const timer = window.setInterval(() => setActive((current) => (current + 1) % ordered.length), 6500); return () => window.clearInterval(timer); }, [ordered.length, paused, reducedMotion]);
  useEffect(() => { if (active >= ordered.length) setActive(0); }, [active, ordered.length]);
  if (!ordered.length) return null;
  return <div className="generated-hero-slider" tabIndex={-1} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }} onKeyDown={(event) => { if (ordered.length < 2) return; if (event.key === 'ArrowLeft') { event.preventDefault(); setPaused(true); setActive((active - 1 + ordered.length) % ordered.length); } if (event.key === 'ArrowRight') { event.preventDefault(); setPaused(true); setActive((active + 1) % ordered.length); } }}><div className="generated-hero-slide-stack">{ordered.map((slide, index) => <div key={`${index}-${slide.order || 0}`} className={`generated-hero-slide-transition ${index === active ? 'generated-hero-slide-active' : 'generated-hero-slide-inactive'}`} aria-hidden={index === active ? undefined : true}>{renderSlide(slide, index)}</div>)}</div>{ordered.length > 1 && <><button type="button" aria-label="Previous hero slide" onClick={() => { setPaused(true); setActive((active - 1 + ordered.length) % ordered.length); }} className="absolute left-5 top-1/2 z-10 rounded-full bg-white/90 px-3 py-2 text-slate-900 shadow">←</button><button type="button" aria-label="Next hero slide" onClick={() => { setPaused(true); setActive((active + 1) % ordered.length); }} className="absolute right-5 top-1/2 z-10 rounded-full bg-white/90 px-3 py-2 text-slate-900 shadow">→</button><div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 gap-2">{ordered.map((_, index) => <button type="button" key={index} aria-label={`Go to slide ${index + 1}`} onClick={() => { setPaused(true); setActive(index); }} className="h-2.5 w-2.5 rounded-full border border-white" style={{ backgroundColor: index === active ? primary : 'transparent' }} />)}</div></>}</div>;
}
