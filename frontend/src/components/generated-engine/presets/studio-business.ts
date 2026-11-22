import type { Preset } from '../model';

/** Classic Business v3: presentation defaults only, never owner content. */
export const STUDIO_BUSINESS: Preset = {
  id: 'studio-business-v2', name: 'Studio Business',
  tokens: {
    background: '#ffffff', foreground: '#20282d', accent: '#334e61',
    headingFont: 'Arial, Helvetica, sans-serif', bodyFont: 'Arial, Helvetica, sans-serif',
    headingWeight: '650', border: '#dce1e4', radius: '3px',
    maxWidth: '1280px', sectionSpace: 'clamp(52px, 6vw, 82px)',
  },
  sections: [
    { type: 'header', variant: 'compact', enabled: true, appearance: { background: '#ffffff', foreground: '#20282d' } },
    { type: 'hero', variant: 'image-right', enabled: true, appearance: { background: '#f0f2f3', foreground: '#20282d', overlay: 0 } },
    { type: 'services', variant: 'service-grid', enabled: true, appearance: { background: '#ffffff' } },
    { type: 'about', variant: 'framed-split', enabled: true, appearance: { background: '#f6f7f8' } },
    { type: 'highlights', variant: 'value-columns', enabled: true, appearance: { background: '#20282d', foreground: '#ffffff' } },
    { type: 'gallery', variant: 'project-grid', enabled: true, appearance: { background: '#ffffff' } },
    { type: 'faq', variant: 'ruled-split', enabled: true, appearance: { background: '#f6f7f8' } },
    { type: 'opening_hours', variant: 'compact-hours', enabled: true, appearance: { background: '#ffffff' } },
    { type: 'cta', variant: 'solid-split', enabled: true, appearance: { background: '#20282d', foreground: '#ffffff', image: '', overlay: 0 } },
    { type: 'contact', variant: 'office-split', enabled: true, appearance: { background: '#ffffff' } },
    { type: 'footer', variant: 'light-columns', enabled: true, appearance: { background: '#f0f2f3', foreground: '#20282d' } },
  ],
};
