'use client';

import GeneratedHeroSlider from './GeneratedHeroSlider';
import UserSuppliedLink from '@/components/UserSuppliedLink';
import type { GeneratedHeroMode, GeneratedHeroSlide } from './generated-page-schema';

type Props = {
  mode?: GeneratedHeroMode;
  slides: GeneratedHeroSlide[];
  primary: string;
  fallbackTitle: string;
  fallbackTagline?: string;
  ctaHref?: string;
  className?: string;
};

export default function GeneratedWebsiteHeroSlider({ mode, slides, primary, fallbackTitle, fallbackTagline, ctaHref = '#contact', className = '' }: Props) {
  return <><style>{'main:has(.generated-shared-hero-slider) > .generated-hero-slider + section { display: none; }'}</style><GeneratedHeroSlider mode={mode} slides={slides} primary={primary} renderSlide={(slide) => <section className={`generated-shared-hero-slider relative isolate overflow-hidden px-5 py-24 text-white sm:px-8 sm:py-32 ${className}`} style={{ backgroundColor: slide.background_color || '#0f172a', backgroundImage: slide.background_image ? `linear-gradient(90deg, rgba(15,23,42,.72), rgba(15,23,42,.36)), url("${slide.background_image.replace(/"/g, '%22')}")` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}><div className="relative mx-auto max-w-4xl text-center"><h1 className="text-4xl font-black tracking-tight sm:text-6xl">{slide.title || fallbackTitle}</h1>{(slide.tagline || fallbackTagline) && <p className="mx-auto mt-6 max-w-2xl whitespace-pre-line text-lg leading-8 text-white/80">{slide.tagline || fallbackTagline}</p>}{slide.cta_label && <UserSuppliedLink href={slide.cta_href || ctaHref} className="mt-8 inline-flex rounded-full bg-white px-6 py-3 text-sm font-bold text-slate-900">{slide.cta_label}</UserSuppliedLink>}</div></section>} /> </>;
}
