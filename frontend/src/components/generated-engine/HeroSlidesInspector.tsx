import type { ReactNode } from 'react';
import type { Section, TextTarget, Website } from './model';
import { addHeroSlide, heroSlides, safeAction, updateHeroSlide } from './hero-slides';

export default function HeroSlidesInspector({ site, section, change, editField, upload, busy }: {
  site: Website; section: Section; change: (update: (site: Website) => Website) => void;
  editField: (field: TextTarget['field'], itemId?: string) => ReactNode;
  upload: (file: File | undefined, slideId: string) => void; busy: boolean;
}) {
  const slides = heroSlides(section);
  return <div className="ge-editor-block"><h3>Hero slides</h3><p>One slide is static. Add up to three more; visitors control navigation. New slides start empty.</p>
    {slides.map((slide, index) => <details key={slide.id} open={index > 0}><summary>Slide {index + 1}{index === 0 ? ' · original hero' : ''}</summary>
      {index > 0 && <>{editField('eyebrow', slide.id)}{editField('title', slide.id)}{editField('body', slide.id)}{editField('action', slide.id)}</>}
      <label>Image<select aria-label={`Slide ${index + 1} image`} value={slide.mediaId ?? 'default'} onChange={event => change(draft => updateHeroSlide(draft, section.id, slide.id, { mediaId: event.target.value === 'default' ? undefined : event.target.value }))}>
        <option value="default">{index === 0 ? 'Original hero image / background' : 'No image'}</option><option value="">No image</option>
        {Object.keys(site.shared.media).map(id => <option key={id} value={id}>{id}</option>)}
      </select></label>
      <label>Upload slide image<input aria-label={`Upload slide ${index + 1} image`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => upload(event.target.files?.[0], slide.id)} /></label>
      <label>CTA target<input aria-label={`Slide ${index + 1} target`} placeholder="Default contact section" value={slide.target ?? ''} onChange={event => change(draft => updateHeroSlide(draft, section.id, slide.id, { target: event.target.value || undefined }))} /></label>
      {slide.target && !safeAction(slide.target) && <p role="alert">Use a section anchor, local path, HTTP(S), email or phone link.</p>}
      {index > 0 && <button onClick={() => change(draft => ({ ...draft, sections: draft.sections.map(row => row.id === section.id ? { ...row, slides: heroSlides(row).filter(entry => entry.id !== slide.id) } : row) }))}>Remove slide {index + 1}</button>}
    </details>)}
    <button disabled={slides.length >= 4} onClick={() => change(draft => addHeroSlide(draft, section.id, `slide-${crypto.randomUUID().slice(0, 8)}`))}>Add hero slide</button>
  </div>;
}
