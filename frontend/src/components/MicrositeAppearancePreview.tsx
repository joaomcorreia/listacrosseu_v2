import type { CSSProperties } from 'react';
import type { PublishedMicrositeAppearance } from '@/lib/micrositeAppearance';

export default function MicrositeAppearancePreview({
  appearance,
}: {
  appearance: PublishedMicrositeAppearance;
}) {
  const mode = appearance.background_mode || (appearance.background_image ? 'image' : 'color');
  const backgroundImage = mode === 'gradient'
    ? `linear-gradient(${appearance.gradient_direction || 'to bottom'}, ${appearance.gradient_color_1 || '#0F172A'}, ${appearance.gradient_color_2 || '#2563EB'})`
    : undefined;
  const style = {
    backgroundColor: appearance.background_color || '#0F172A',
    backgroundImage,
    backgroundPosition: 'center',
    backgroundSize: 'cover',
    borderColor: appearance.border_color || '#2563EB',
    borderWidth: `${Math.max(0, Math.min(8, appearance.border_width ?? 4))}px`,
    '--microsite-preview-heading': appearance.heading_color || appearance.text_color || '#FFFFFF',
    '--microsite-preview-body': appearance.body_text_color || appearance.text_color || '#FFFFFF',
    '--microsite-preview-link': appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF',
    '--microsite-preview-link-hover': appearance.link_hover_color || appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF',
  } as CSSProperties;

  return <div aria-label="MicroSite section appearance preview" className="relative isolate flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border-solid p-6 text-center" style={style}>
    {mode === 'image' && appearance.background_image && <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img aria-hidden="true" alt="" src={appearance.background_image} className="absolute inset-0 -z-20 h-full w-full object-cover" />
    </>}
    <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ backgroundColor: appearance.overlay_color || '#0F172A', opacity: Math.max(0, Math.min(1, appearance.overlay_opacity ?? 0.72)) }} />
    <div className="max-w-2xl">
      <h3 className="text-2xl font-black" style={{ color: 'var(--microsite-preview-heading)' }}>A welcoming place for your next visit</h3>
      <p className="mt-3 text-base leading-7" style={{ color: 'var(--microsite-preview-body)' }}>Tell visitors what makes this business special, what they can expect, and how your team can help.</p>
      <a role="link" tabIndex={0} onClick={(event) => event.preventDefault()} className="microsite-appearance-preview-link mt-3 inline-block underline underline-offset-4">Example link</a>
    </div>
    <style jsx global>{`.microsite-appearance-preview-link { color: var(--microsite-preview-link) !important; } .microsite-appearance-preview-link:hover, .microsite-appearance-preview-link:focus-visible { color: var(--microsite-preview-link-hover) !important; }`}</style>
  </div>;
}
