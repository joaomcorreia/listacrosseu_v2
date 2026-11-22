'use client';

import { useState } from 'react';
import InlineEditable from './InlineEditable';
import UserSuppliedLink from '@/components/UserSuppliedLink';
import type { GeneratedWebsite } from './generated-page-schema';

type About = GeneratedWebsite['website']['sections']['about'];
type Props = {
  about: About;
  mainImage: string;
  secondaryImage: string;
  designId: string;
  editorEnabled: boolean;
  privatePreview: boolean;
  primary: string;
  labels: Record<string, string>;
  aiAvailable: boolean;
  onChange: (patch: Partial<About>) => void;
  onSuggest: (field: string, value: string) => Promise<string>;
  onSuggestVariant?: (field: string, value: string, direction: 'shorter' | 'longer') => Promise<string>;
};

const LIMITS = { eyebrow: 40, title: 70, featureTitle: 45, featureDescription: 150, cta: 25 };

export default function ClassicBusinessAbout({ about, mainImage, secondaryImage, designId, editorEnabled, privatePreview, primary, labels, aiAvailable, onChange, onSuggest, onSuggestVariant }: Props) {
  const [activeField, setActiveField] = useState<string | null>(null);
  const isDesignTwo = designId === '2';
  const features: Array<{ title?: string; description?: string }> = about.features || [];

  function edit(field: string, value: string, patch: Partial<About>, limit: number, className: string, as: 'p' | 'h2' | 'span') {
    const next = value.slice(0, limit);
    return <div className="min-w-0"><InlineEditable as={as} value={value} fieldId={`about.${field}`} activeField={activeField} onSelect={setActiveField} onChange={(current) => onChange({ ...patch, [field]: current.slice(0, limit) })} className={className} multiline={as === 'p'} onSuggest={() => onSuggest(`about.${field}`, value)} onSuggestVariant={onSuggestVariant ? (direction) => onSuggestVariant(`about.${field}`, value, direction) : undefined} aiAvailable={aiAvailable} />{editorEnabled && <p className="mt-1 text-[10px] font-semibold text-slate-500">{next.length} / {limit}</p>}</div>;
  }

  function featureEditor() {
    if (!editorEnabled) return null;
    return null;
    return <div className="mt-7 rounded-xl border border-slate-200 bg-white/70 p-4"><div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-600">{labels.aboutKeyPoints}</p><button type="button" onClick={() => void onSuggest('about.features', features.map((feature) => `${feature.title || ''}: ${feature.description || ''}`).join('\n')).then((result) => { const points = result.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 2).map((title) => ({ title })); if (points.length) onChange({ features: points }); })} className="rounded border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-700">{labels.aiSuggestKeyPoints}</button></div>{features.map((feature, index) => <div key={`about-feature-${index}`} className="mb-3 rounded-lg border border-slate-200 bg-white p-3 last:mb-0"><input value={feature.title || ''} maxLength={LIMITS.featureTitle} onChange={(event) => onChange({ features: features.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item) })} placeholder={labels.aboutPointTitle} className="w-full rounded border border-slate-300 px-2 py-2 text-sm" /><p className="mt-1 text-right text-[10px] text-slate-500">{(feature.title || '').length} / {LIMITS.featureTitle}</p><input value={feature.description || ''} maxLength={LIMITS.featureDescription} onChange={(event) => onChange({ features: features.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item) })} placeholder={labels.aboutPointDescription} className="mt-2 w-full rounded border border-slate-300 px-2 py-2 text-sm" /><p className="mt-1 text-right text-[10px] text-slate-500">{(feature.description || '').length} / {LIMITS.featureDescription}</p><button type="button" onClick={() => onChange({ features: features.filter((_, itemIndex) => itemIndex !== index) })} className="mt-1 text-xs font-semibold text-slate-600 underline">{labels.removePoint}</button></div>)}{features.length < 2 && <button type="button" onClick={() => onChange({ features: [...features, { title: '', description: '' }] })} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">+ {labels.addPoint}</button>}</div>;
  }

  const renderedFeatures = features.length > 0 ? <ul className="mt-6 grid gap-3 sm:grid-cols-2">{features.map((feature, index) => <li key={`${feature.title}-${index}`} className="rounded-xl border border-slate-200 bg-white/80 p-3 shadow-sm"><p className="font-bold text-slate-900">{feature.title}</p>{feature.description && <p className="mt-1 text-sm leading-6 text-slate-600">{feature.description}</p>}</li>)}</ul> : null;
  const body = editorEnabled && about.text ? <InlineEditable as="p" value={about.text} fieldId="about.text" activeField={activeField} onSelect={setActiveField} onChange={(value) => onChange({ text: value })} className="mt-4 whitespace-pre-line text-base leading-8 text-slate-600" multiline onSuggest={() => onSuggest('about.text', about.text || '')} onSuggestVariant={onSuggestVariant ? (direction) => onSuggestVariant('about.text', about.text || '', direction) : undefined} aiAvailable={aiAvailable} /> : null;
  const content = <div className="about-content min-w-0 flex-1">{edit('eyebrow', about.eyebrow || 'About', { eyebrow: about.eyebrow || 'About' }, LIMITS.eyebrow, 'text-xs font-bold uppercase tracking-[0.25em]', 'p')}{edit('title', about.title || 'About', { title: about.title || 'About' }, LIMITS.title, 'mt-4 text-3xl font-black', 'h2')}{(about.intro || privatePreview) && edit('intro', about.intro || 'Add a short introduction', { intro: about.intro || '' }, LIMITS.featureDescription, 'mt-5 max-w-2xl text-lg leading-8 text-slate-700', 'p')}{body}{renderedFeatures}{featureEditor()}{about.cta_label && <div className="mt-7">{editorEnabled ? edit('cta_label', about.cta_label, { cta_label: about.cta_label }, LIMITS.cta, 'inline-flex rounded-full px-5 py-3 text-sm font-bold text-white', 'span') : <UserSuppliedLink href={about.cta_href || '#contact'} className="inline-flex rounded-full px-5 py-3 text-sm font-bold text-white" style={{ backgroundColor: primary }}>{about.cta_label}</UserSuppliedLink>}</div>}{editorEnabled && <input type="url" value={about.image || ''} onChange={(event) => onChange({ image: event.target.value })} placeholder={labels.optionalImageUrl} className="mt-5 w-full rounded border border-slate-300 bg-white/80 px-3 py-2 text-sm text-slate-800" />}</div>;
  const media = <div className={`about-media relative min-w-0 md:w-[48%] md:shrink-0 ${isDesignTwo ? 'about-media-two' : 'about-media-one'}`}>{mainImage ? <img src={mainImage} alt="" className="about-main-image aspect-[4/3] w-full rounded-2xl object-cover" /> : editorEnabled && <div className="flex aspect-[4/3] items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 text-sm text-slate-500">{labels.optionalImageUrl}</div>}{secondaryImage && <img src={secondaryImage} alt="" className={`about-secondary-image aspect-[4/3] object-cover shadow-md ${isDesignTwo ? 'rounded-full' : 'rounded-xl'}`} />}</div>;
  return <div className={`classic-business-about classic-business-about-${isDesignTwo ? '2' : '1'} flex flex-col gap-8 md:items-center ${isDesignTwo ? 'md:flex-row-reverse' : 'md:flex-row'}`}>{media}{content}</div>;
}
