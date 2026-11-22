'use client';

import type { GeneratedHeroMode, GeneratedHeroSlide } from './generated-page-schema';
import { reorderGeneratedHeroSlides } from './generated-hero-slider-model';

type Props = {
  mode?: GeneratedHeroMode;
  slides: GeneratedHeroSlide[];
  onModeChange: (mode?: GeneratedHeroMode) => void;
  onSlidesChange: (slides: GeneratedHeroSlide[]) => void;
};

const blankSlide = (order: number): GeneratedHeroSlide => ({ enabled: true, title: '', tagline: '', cta_label: '', cta_href: '', background_image: '', background_color: '', order });

export default function GeneratedHeroSliderSettings({ mode, slides, onModeChange, onSlidesChange }: Props) {
  const activeMode = mode || 'single';
  const update = (index: number, patch: Partial<GeneratedHeroSlide>) => onSlidesChange(slides.map((slide, itemIndex) => itemIndex === index ? { ...slide, ...patch } : slide));
  const reorder = (index: number, direction: -1 | 1) => {
    onSlidesChange(reorderGeneratedHeroSlides(slides, index, direction));
  };
  const changeMode = (nextMode: GeneratedHeroMode) => {
    onModeChange(nextMode);
    if (nextMode === 'slider' && slides.length < 2) onSlidesChange([...slides, blankSlide(slides.length)]);
  };

  return <div className="space-y-3 rounded border border-slate-200 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Hero &amp; Slider</p><p className="mt-1 text-[11px] text-slate-500">Template styling stays intact while slide content remains reusable across templates.</p></div><select aria-label="Hero display mode" value={activeMode} onChange={(event) => changeMode(event.target.value as GeneratedHeroMode)} className="rounded border border-slate-300 px-2 py-1.5 text-xs font-semibold"><option value="single">Single Hero</option><option value="slider">Slider</option></select></div>
    <div className="space-y-2">{slides.slice(0, 4).map((slide, index) => <div key={`hero-slide-${index}`} className="rounded border border-slate-200 p-2">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-700">Slide {index + 1}</span><div className="flex gap-1"><button type="button" onClick={() => reorder(index, -1)} disabled={index === 0} aria-label={`Move slide ${index + 1} up`} className="rounded border px-2 py-1 text-[11px] disabled:opacity-40">↑</button><button type="button" onClick={() => reorder(index, 1)} disabled={index === slides.length - 1} aria-label={`Move slide ${index + 1} down`} className="rounded border px-2 py-1 text-[11px] disabled:opacity-40">↓</button><button type="button" onClick={() => onSlidesChange(slides.filter((_, itemIndex) => itemIndex !== index).map((item, itemIndex) => ({ ...item, order: itemIndex })))} disabled={slides.length <= 1} className="rounded border px-2 py-1 text-[11px] font-semibold disabled:opacity-40">Remove</button></div></div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2"><input aria-label={`Slide ${index + 1} heading`} value={slide.title || ''} onChange={(event) => update(index, { title: event.target.value })} placeholder="Heading" className="rounded border px-2 py-1.5 text-xs" /><input aria-label={`Slide ${index + 1} short text`} value={slide.tagline || ''} onChange={(event) => update(index, { tagline: event.target.value })} placeholder="Short text / subheading" className="rounded border px-2 py-1.5 text-xs" /><input aria-label={`Slide ${index + 1} background image`} type="url" value={slide.background_image || ''} onChange={(event) => update(index, { background_image: event.target.value })} placeholder="Background image URL" className="rounded border px-2 py-1.5 text-xs" /><label className="flex items-center gap-2 rounded border px-2 py-1 text-xs">Background color<input aria-label={`Slide ${index + 1} background color`} type="color" value={slide.background_color || '#0f172a'} onChange={(event) => update(index, { background_color: event.target.value })} className="h-7 w-9" /></label><input aria-label={`Slide ${index + 1} CTA label`} value={slide.cta_label || ''} onChange={(event) => update(index, { cta_label: event.target.value })} placeholder="CTA label (optional)" className="rounded border px-2 py-1.5 text-xs" /><input aria-label={`Slide ${index + 1} CTA target`} type="url" value={slide.cta_href || ''} onChange={(event) => update(index, { cta_href: event.target.value })} placeholder="CTA target / link" className="rounded border px-2 py-1.5 text-xs" /></div><button type="button" onClick={() => update(index, { background_image: '', background_color: '' })} className="mt-2 text-left text-[11px] font-semibold text-slate-600 underline">Reset slide background to template default</button>
    </div>)}</div>
    <div className="flex flex-wrap gap-2"><button type="button" onClick={() => onSlidesChange([...slides, blankSlide(slides.length)])} disabled={slides.length >= 4} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">Add slide</button><button type="button" onClick={() => onModeChange(undefined)} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold">Reset slider to template default</button></div>
    {activeMode === 'slider' && slides.length < 2 && <p className="text-[11px] font-semibold text-amber-700">Slider mode requires at least two slides.</p>}
  </div>;
}
