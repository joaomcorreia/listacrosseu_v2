"use client";

import { useEffect, useState, type DragEvent, type ReactNode } from "react";

export type MicrositeAccordionPanel = {
  id: string;
  title: string;
  titleAction?: ReactNode;
  content: ReactNode | (() => ReactNode);
  actions?: ReactNode;
  onOpen?: () => void;
  draggable?: boolean;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onDragOver?: (event: DragEvent<HTMLElement>) => void;
  onDrop?: (event: DragEvent<HTMLElement>) => void;
};

export default function MicrositeAccordion({ panels, storageKey, toolbar, activePanelId, expandLabel = 'Expand all', collapseLabel = 'Collapse all' }: { panels: MicrositeAccordionPanel[]; storageKey: string; toolbar?: ReactNode; activePanelId?: string; expandLabel?: string; collapseLabel?: string }) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const panelIds = panels.map(panel => panel.id).join("|");
  const activePanelExists = Boolean(activePanelId && panels.some((panel) => panel.id === activePanelId));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (Array.isArray(saved)) setExpanded(saved.filter((id): id is string => typeof id === "string" && panelIds.split("|").includes(id)));
    } catch { /* Ignore invalid local state. */ }
    // panel IDs are immutable within a panel set; changes in visible content
    // must not reset open state or localStorage.
  }, [storageKey, panelIds]);
  useEffect(() => {
    if (!activePanelId || !activePanelExists) return;
    setExpanded((current) => {
      if (current.includes(activePanelId)) return current;
      const next = [...current, activePanelId];
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
      return next;
    });
  }, [activePanelId, activePanelExists, panelIds, storageKey]);
  const setOpen = (next: string[]) => {
    setExpanded(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  };
  const allOpen = panels.length > 0 && panels.every(panel => expanded.includes(panel.id));
  return <div className="w-full" data-microsite-accordion>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-2">{toolbar}</div>
      <div className="flex flex-wrap justify-end gap-2">
      <button type="button" onClick={() => setOpen(panels.map(panel => panel.id))} disabled={allOpen} className="min-h-10 rounded border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50">{expandLabel}</button>
      <button type="button" onClick={() => setOpen([])} disabled={expanded.length === 0} className="min-h-10 rounded border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50">{collapseLabel}</button>
      </div>
    </div>
    <div className="space-y-3">{panels.map(panel => {
      const open = expanded.includes(panel.id);
      return <section key={panel.id} draggable={panel.draggable} onDragStart={panel.onDragStart} onDragOver={panel.onDragOver} onDrop={panel.onDrop} className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex min-h-14 items-center gap-2 pr-3">
          <h2 className="min-w-0 flex-1"><button type="button" aria-expanded={open} aria-controls={`${storageKey}-${panel.id}`} onClick={() => { setOpen(open ? expanded.filter(id => id !== panel.id) : [...expanded, panel.id]); if (!open) panel.onOpen?.(); }} className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-3 text-left text-lg font-bold text-slate-950 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700"><span>{panel.title}</span><span aria-hidden="true" className="text-blue-700">{open ? "−" : "+"}</span></button></h2>
          {panel.titleAction && <div className="flex shrink-0 items-center">{panel.titleAction}</div>}
          {panel.actions && <div className="flex shrink-0 items-center gap-1" aria-label={`${panel.title} ordering controls`}>{panel.actions}</div>}
        </div>
        <div id={`${storageKey}-${panel.id}`} hidden={!open} className="border-t border-slate-200 p-3 sm:p-4">{open ? (typeof panel.content === 'function' ? panel.content() : panel.content) : null}</div>
      </section>;
    })}</div>
  </div>;
}
