'use client';

import { useState } from 'react';
import { getDashboardUiCopy } from '@/i18n/translations';
import { WHY_CHOOSE_PRESETS } from './whyChoosePresets';

export type MicroSiteBenefit = { id: string; title: string; description: string };

export default function MicroSiteBenefitsEditor({
  lang,
  sourceLanguage,
  reasons,
  items,
  sectionTitle,
  legacyDescription,
  disabled = false,
  onSectionTitleChange,
  onChange,
}: {
  lang: string;
  sourceLanguage: string;
  reasons: string[];
  items: MicroSiteBenefit[];
  sectionTitle?: string;
  legacyDescription?: string;
  disabled?: boolean;
  onSectionTitleChange?: (value: string) => void;
  onChange: (reasons: string[], items: MicroSiteBenefit[]) => void;
}) {
  const copy: Record<string,string> = {
    whyChoose:'Why Choose Us', benefitHelp:'Choose up to three reasons and edit their cards.', benefitTitle:'Benefit title',
    optionalDescription:'Optional description', remove:'Remove', words:'words', existingBenefits:'Existing description',
    benefitWordLimit:'Keep the description to 15 words.', benefitSourceOnly:'Edit in {language}.',
    benefitDraftHelp:'Save the draft before publishing.', ...getDashboardUiCopy(lang),
  };
  const selected = reasons.filter((key) => WHY_CHOOSE_PRESETS.some((preset) => preset.key === key)).slice(0, 3);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const updateItem = (id: string, field: 'title' | 'description', value: string) => {
    onChange(selected, selected.map((key) => {
      const current = items.find((item) => item.id === key);
      const preset = WHY_CHOOSE_PRESETS.find((item) => item.key === key)!;
      const row = current || { id: key, title: preset.label, description: '' };
      return key === id ? { ...row, [field]: value } : row;
    }));
  };

  const toggle = (key: string) => {
    if (disabled) return;
    const next = selected.includes(key) ? selected.filter((value) => value !== key)
      : selected.length < 3 ? [...selected, key] : selected;
    const nextItems = next.map((id) => items.find((item) => item.id === id)
      || { id, title: WHY_CHOOSE_PRESETS.find((preset) => preset.key === id)?.label || id, description: '' });
    onChange(next, nextItems);
    setExpandedItemId(next.includes(key) ? key : null);
  };


  return <section aria-labelledby="microsite-benefits-editor-title" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    {onSectionTitleChange ? <label id="microsite-benefits-editor-title" className="block text-lg font-black text-slate-950">{copy.whyChoose}<input aria-label={copy.whyChoose} value={sectionTitle || ''} maxLength={60} disabled={disabled} onChange={(event) => onSectionTitleChange(event.target.value)} className="mt-1 block min-h-10 w-full rounded border border-slate-300 bg-white px-2 py-1 text-base font-normal" /></label> : <h2 id="microsite-benefits-editor-title" className="text-lg font-black text-slate-950">{copy.whyChoose}</h2>}
    <p className="mt-1 text-sm text-slate-600">{copy.benefitHelp}</p>
    {disabled && <p role="status" className="mt-2 text-sm font-semibold text-amber-800">{copy.benefitSourceOnly.replace('{language}', sourceLanguage.toUpperCase())}</p>}
    <div className="mt-4 flex flex-wrap gap-2">{WHY_CHOOSE_PRESETS.map((preset) => {
      const pressed = selected.includes(preset.key);
      return <button type="button" key={preset.key} aria-pressed={pressed} disabled={disabled || (!pressed && selected.length >= 3)} onClick={() => toggle(preset.key)} className={`min-h-10 rounded-full border px-3 py-1.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 ${pressed ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'}`}>{copy[`benefit_${preset.key}`] || preset.label}</button>;
    })}</div>
    {selected.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{selected.map((id) => {
      const item = items.find((row) => row.id === id) || { id, title: WHY_CHOOSE_PRESETS.find((row) => row.key === id)?.label || id, description: '' };
      const wordCount = item.description.trim() ? item.description.trim().split(/\s+/).length : 0;
      const overWordLimit = wordCount > 15;
      const expanded = expandedItemId === id;
      return <article key={id} data-microsite-benefit-editor-item={id} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        <h3><button type="button" aria-expanded={expanded} aria-controls={`benefit-editor-${id}`} onClick={() => setExpandedItemId(expanded ? null : id)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left font-bold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><span className="truncate">{item.title || copy.benefitTitle}</span><span aria-hidden="true">{expanded ? '−' : '+'}</span></button></h3>
        <div id={`benefit-editor-${id}`} hidden={!expanded} className="space-y-2 border-t border-slate-200 p-3">
          <label className="block text-sm font-bold text-slate-800">{copy.benefitTitle}<input aria-label={`${copy.benefitTitle} ${id}`} value={item.title} maxLength={60} disabled={disabled} onChange={(event) => updateItem(id, 'title', event.target.value)} className="mt-1 block min-h-10 w-full rounded border border-slate-300 bg-white px-2 py-1 font-normal" /></label>
          <label className="block text-sm font-bold text-slate-800">{copy.optionalDescription}<textarea aria-label={`${copy.optionalDescription} ${id}`} aria-invalid={overWordLimit} aria-describedby={`benefit-description-limit-${id}`} value={item.description} maxLength={180} rows={3} disabled={disabled} onChange={(event) => updateItem(id, 'description', event.target.value)} className="mt-1 block w-full resize-y rounded border border-slate-300 bg-white p-2 font-normal" /></label>
          <div className="flex flex-wrap items-center justify-between gap-2"><span id={`benefit-description-limit-${id}`} role={overWordLimit ? 'alert' : undefined} className={`text-xs ${overWordLimit ? 'font-semibold text-red-700' : 'text-slate-600'}`}>{wordCount} / 15 {copy.words}{overWordLimit ? ` — ${copy.benefitWordLimit}` : ''}</span><button type="button" disabled={disabled} onClick={() => toggle(id)} className="text-xs font-bold text-red-700 underline">{copy.remove}</button></div>
        </div>
      </article>;
    })}</div>}
    {legacyDescription?.trim() && <p className="mt-4 rounded bg-slate-50 p-3 text-sm text-slate-600">{copy.existingBenefits}: {legacyDescription}</p>}
    <p className="mt-3 text-xs text-slate-500">{copy.benefitDraftHelp}</p>
  </section>;
}
