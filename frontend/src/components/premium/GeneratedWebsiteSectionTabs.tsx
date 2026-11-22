'use client';

import { useEffect, type ReactNode } from 'react';
import { GENERATED_WEBSITE_EDITOR_SECTIONS, type GeneratedWebsiteEditorSectionId } from './generated-website-editor-sections';
export { GENERATED_WEBSITE_EDITOR_SECTIONS, type GeneratedWebsiteEditorSectionId } from './generated-website-editor-sections';

export default function GeneratedWebsiteSectionTabs({ activeSection, onChange, children }: { activeSection: GeneratedWebsiteEditorSectionId; onChange: (section: GeneratedWebsiteEditorSectionId) => void; children: ReactNode }) {
  useEffect(() => {
    const selected = document.querySelector<HTMLButtonElement>(`[data-generated-section-tab="${activeSection}"]`);
    selected?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activeSection]);
  return <section aria-label="Website sections" className="rounded-xl border border-slate-200 bg-white p-3 font-sans shadow-sm">
    <div role="tablist" aria-label="Website editor sections" className="flex snap-x gap-1 overflow-x-auto border-b border-slate-200 pb-2" onKeyDown={(event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = GENERATED_WEBSITE_EDITOR_SECTIONS.findIndex((item) => item.id === activeSection);
      const next = event.key === 'ArrowRight' ? (current + 1) % GENERATED_WEBSITE_EDITOR_SECTIONS.length : (current - 1 + GENERATED_WEBSITE_EDITOR_SECTIONS.length) % GENERATED_WEBSITE_EDITOR_SECTIONS.length;
      onChange(GENERATED_WEBSITE_EDITOR_SECTIONS[next].id);
    }}>
      {GENERATED_WEBSITE_EDITOR_SECTIONS.map((section) => <button key={section.id} type="button" role="tab" id={`generated-section-tab-${section.id}`} data-generated-section-tab={section.id} aria-selected={activeSection === section.id} tabIndex={activeSection === section.id ? 0 : -1} onClick={() => onChange(section.id)} className={`shrink-0 snap-start whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${activeSection === section.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{section.label}</button>)}
    </div>
    <div role="tabpanel" aria-labelledby={`generated-section-tab-${activeSection}`} className="pt-3">{children}</div>
  </section>;
}
