'use client';

import type { GeneratedAboutFeature } from './generated-page-schema';

type Props = {
  features: GeneratedAboutFeature[];
  editorEnabled: boolean;
  display: boolean;
  labels: { heading: string; suggest: string; add: string; remove: string; title: string; description: string };
  onChange: (features: GeneratedAboutFeature[]) => void;
  onSuggest: () => Promise<string>;
};

export default function AboutKeyPointsEditor({ features, editorEnabled, display, labels, onChange, onSuggest }: Props) {
  const visibleFeatures = features.filter((feature) => feature.title?.trim() || feature.description?.trim());

  async function suggest() {
    const result = await onSuggest();
    const suggested = result.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    if (suggested.length) onChange(suggested.slice(0, 5).map((title) => ({ title })));
  }

  if (!editorEnabled && !display) return null;
  return <div className={display ? 'about-key-points mt-8' : 'mt-6 rounded-xl border border-slate-200 bg-white/70 p-4'}>
    {editorEnabled && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-600">{labels.heading}</p><button type="button" onClick={() => void suggest()} className="rounded border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-700">{labels.suggest}</button></div>}
    {display && visibleFeatures.length > 0 && <div className="space-y-3">{visibleFeatures.slice(0, 5).map((feature, index) => <article key={`about-feature-${index}`} className="rounded-xl border border-slate-200 bg-white/75 p-4"><h3 className="font-bold text-slate-900">{feature.title}</h3>{feature.description && <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">{feature.description}</p>}</article>)}</div>}
    {editorEnabled && <div className="space-y-3">{features.map((feature, index) => <div key={`about-feature-edit-${index}`} className="rounded-lg border border-slate-200 bg-white p-3"><div className="grid gap-2 sm:grid-cols-2"><input value={feature.title || ''} onChange={(event) => onChange(features.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} placeholder={labels.title} className="min-w-0 rounded border border-slate-300 px-2 py-2 text-sm" /><input value={feature.description || ''} onChange={(event) => onChange(features.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item))} placeholder={labels.description} className="min-w-0 rounded border border-slate-300 px-2 py-2 text-sm" /></div><button type="button" onClick={() => onChange(features.filter((_, itemIndex) => itemIndex !== index))} className="mt-2 text-xs font-semibold text-slate-600 underline">{labels.remove}</button></div>)}<button type="button" onClick={() => onChange([...features, { title: '', description: '' }])} className="rounded border border-slate-300 px-3 py-2 text-xs font-bold">+ {labels.add}</button></div>}
  </div>;
}
