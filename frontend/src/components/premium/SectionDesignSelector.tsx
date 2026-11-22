'use client';

import type { GeneratedSectionDesign } from './generated-section-design-registry';
import type { GeneratedSectionWidth } from './generated-page-schema';

type Props = {
  sectionLabel: string;
  selected: GeneratedSectionDesign;
  options: readonly GeneratedSectionDesign[];
  onSelect: (design: GeneratedSectionDesign) => void;
  selectedWidth?: GeneratedSectionWidth;
  defaultWidth?: GeneratedSectionWidth;
  onWidthChange?: (width?: GeneratedSectionWidth) => void;
};

export default function SectionDesignSelector({ sectionLabel, selected, options, onSelect, selectedWidth, defaultWidth = selected.defaultWidth, onWidthChange }: Props) {
  return <details className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-slate-900">
    <summary className="cursor-pointer list-none text-xs font-bold">Change {sectionLabel} design <span className="font-normal text-slate-500">({selected.id === 'default' ? 'Design 1' : `Design ${selected.id}`})</span></summary>
    {onWidthChange && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2"><label className="text-xs font-semibold text-slate-700">Section width<select aria-label={`${sectionLabel} section width`} value={selectedWidth || ''} onChange={(event) => onWidthChange(event.target.value ? event.target.value as GeneratedSectionWidth : undefined)} className="ml-2 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"><option value="">Template default{defaultWidth === 'full' ? ' (Full width)' : ' (Boxed)'}</option><option value="boxed">Boxed</option><option value="full">Full width</option></select></label>{selectedWidth && <button type="button" onClick={() => onWidthChange(undefined)} className="text-xs font-bold text-slate-600 underline">Reset to template default</button>}</div>}
    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label={`${sectionLabel} design choices`}>
      {options.filter((option) => option.supported).map((option, index) => {
        const isSelected = option.family === selected.family && option.id === selected.id;
        const preview = option.previewReference || (option.family === 'classic-business' ? '/template-previews/classic-business/variant-1.jpg' : '');
        return <button key={`${option.family}/${option.id}`} type="button" aria-label={`${sectionLabel} Design ${index + 1}`} aria-pressed={isSelected} onClick={() => onSelect(option)} className={`group overflow-hidden rounded-lg border text-left text-xs font-semibold transition ${isSelected ? 'border-slate-900 ring-2 ring-slate-300' : 'border-slate-200 hover:border-slate-500'}`}>
          <div className="generated-template-preview-viewport aspect-[16/9] overflow-hidden bg-gradient-to-br from-slate-200 via-slate-100 to-slate-300">{preview && <img src={preview} alt="" className="generated-template-preview-image min-h-full w-full object-cover transition-transform duration-700 motion-reduce:transition-none" />}</div>
          <span className="block px-2 py-2">Design {index + 1}{isSelected && <span className="ml-1 text-[10px] uppercase tracking-wide text-emerald-700">Selected</span>}</span>
        </button>;
      })}
    </div>
  </details>;
}
