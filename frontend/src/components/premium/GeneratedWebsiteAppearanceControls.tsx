'use client';

import { useEffect, useState } from 'react';
import { HOMEPAGE_APPEARANCE_SECTIONS } from './GeneratedWebsiteAppearance';
import type { GeneratedAppearanceAnimation, GeneratedAppearanceEasing, GeneratedAppearanceSection, GeneratedAppearanceOverride, GeneratedAppearanceSpeed, GeneratedWebsiteAppearance } from './generated-page-schema';

type Props = {
  appearance: GeneratedWebsiteAppearance;
  page: string;
  onChange: (next: GeneratedWebsiteAppearance) => void;
  onUpload?: (target: { kind: 'background'; section: string; page: 'homepage' | 'inner_page' }, file: File) => Promise<string | null>;
  section?: GeneratedAppearanceSection | 'body';
};

const copy = (value?: GeneratedAppearanceOverride) => value?.color || value?.image || value?.animation ? 'Custom' : 'Template default';

export default function GeneratedWebsiteAppearanceControls({ appearance, page, onChange, onUpload, section }: Props) {
  const [previews, setPreviews] = useState<Record<string, string>>({});
  useEffect(() => () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const homepage = page === 'home';
  const updateHome = (key: GeneratedAppearanceSection, value?: GeneratedAppearanceOverride) => {
    const next = { ...(appearance.homepage || {}) };
    if (value && (value.color || value.image)) next[key] = value;
    else delete next[key];
    onChange({ ...appearance, homepage: Object.keys(next).length ? next : undefined });
  };
  const updateInner = (key: 'hero' | 'body', value?: GeneratedAppearanceOverride) => {
    const next = { ...(appearance.inner_page || {}) };
    if (value && (value.color || value.image)) next[key] = value;
    else delete next[key];
    onChange({ ...appearance, inner_page: Object.keys(next).length ? next : undefined });
  };
  const control = (section: string, label: string, value: GeneratedAppearanceOverride | undefined, onUpdate: (value?: GeneratedAppearanceOverride) => void) => { const patch = (next: Partial<GeneratedAppearanceOverride>) => onUpdate({ ...(value || {}), ...next }); const key = `${page}:${section}`; const preview = previews[key] || value?.image; return <div className="rounded border border-slate-200 p-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-700">{label}</span><span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{copy(value)}</span></div>{preview && <img src={preview} alt="Selected background preview" className="mt-2 h-20 w-full rounded object-cover" />}<div className="mt-2 flex items-center gap-2"><input type="color" aria-label={`${label} color`} value={value?.color || '#ffffff'} onChange={(event) => patch({ color: event.target.value })} className="h-7 w-9 cursor-pointer rounded border p-0.5" /><input type="url" aria-label={`${label} image URL`} value={value?.image || ''} onChange={(event) => { const image = event.target.value; if (image) patch({ image }); else { const next = { ...value }; delete next.image; onUpdate(Object.keys(next).length ? next : undefined); } }} placeholder="Image URL" className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-[11px]" /></div>{onUpload && <label className="mt-2 inline-block cursor-pointer text-[11px] font-bold text-blue-700 underline">Choose image<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const nextPreview = URL.createObjectURL(file); setPreviews((current) => { if (current[key]) URL.revokeObjectURL(current[key]); return { ...current, [key]: nextPreview }; }); void onUpload({ kind: 'background', section, page: page === 'home' ? 'homepage' : 'inner_page' }, file).then((url) => { if (url) setPreviews((current) => { if (current[key]) URL.revokeObjectURL(current[key]); const next = { ...current }; delete next[key]; return next; }); }); }} /></label>}<div className="mt-2 grid grid-cols-3 gap-2"><select aria-label={`${label} entrance effect`} value={value?.animation || ''} onChange={(event) => { const animation = event.target.value as GeneratedAppearanceAnimation; if (animation) patch({ animation }); else { const next = { ...value }; delete next.animation; onUpdate(Object.keys(next).length ? next : undefined); } }} className="rounded border border-slate-300 px-1 py-1 text-[11px]"><option value="">Template effect</option><option value="none">None</option><option value="fade">Fade</option><option value="slide-up">Slide up</option><option value="slide-left">Slide left</option><option value="slide-right">Slide right</option><option value="zoom">Zoom</option></select><select aria-label={`${label} animation easing`} value={value?.easing || ''} onChange={(event) => { const easing = event.target.value as GeneratedAppearanceEasing; if (easing) patch({ easing }); else { const next = { ...value }; delete next.easing; onUpdate(Object.keys(next).length ? next : undefined); } }} className="rounded border border-slate-300 px-1 py-1 text-[11px]"><option value="">Template easing</option><option value="ease">Ease</option><option value="ease-in">Ease-in</option><option value="ease-out">Ease-out</option><option value="ease-in-out">Ease-in-out</option></select><select aria-label={`${label} animation speed`} value={value?.speed || ''} onChange={(event) => { const speed = event.target.value as GeneratedAppearanceSpeed; if (speed) patch({ speed }); else { const next = { ...value }; delete next.speed; onUpdate(Object.keys(next).length ? next : undefined); } }} className="rounded border border-slate-300 px-1 py-1 text-[11px]"><option value="">Template speed</option><option value="fast">Fast</option><option value="normal">Normal</option><option value="slow">Slow</option></select></div><div className="mt-2 flex items-center justify-between gap-2"><button type="button" onClick={() => { const next = { ...value }; delete next.image; onUpdate(Object.keys(next).length ? next : undefined); }} className="text-[11px] font-semibold text-slate-600 underline">Remove image</button><button type="button" onClick={() => onUpdate(undefined)} className="text-[11px] font-bold text-slate-700 underline">Reset to template default</button></div></div>; };

  return <div className="space-y-3">
    <p className="text-xs text-slate-500">Template defaults stay active until you choose a custom color or image.</p>
    {homepage ? <div className="grid gap-2">{(section ? HOMEPAGE_APPEARANCE_SECTIONS.filter((item) => item.key === section) : HOMEPAGE_APPEARANCE_SECTIONS).map(({ key, label }) => <div key={key}>{control(key, label, appearance.homepage?.[key], (value) => updateHome(key, value))}</div>)}</div> : <div className="grid gap-2"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Inner page appearance</p>{(!section || section === 'hero') && control('hero', 'Hero background', appearance.inner_page?.hero, (value) => updateInner('hero', value))}{(!section || section === 'body') && control('body', 'Body background', appearance.inner_page?.body, (value) => updateInner('body', value))}</div>}
  </div>;
}
