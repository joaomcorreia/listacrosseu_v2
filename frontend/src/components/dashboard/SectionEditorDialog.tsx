'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = { open: boolean; title: string; dirty: boolean; saveDisabled?: boolean; children: ReactNode; onClose: () => void; onDiscard: () => void; onSave: () => void };
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function SectionEditorDialog({ open, title, dirty, saveDisabled, children, onClose, onDiscard, onSave }: Props) {
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => { const element = document.createElement('div'); document.body.appendChild(element); setPortal(element); return () => element.remove(); }, []);
  useEffect(() => {
    if (!open || !portal) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    const siblings = Array.from(document.body.children).filter((element) => element !== portal) as HTMLElement[];
    const inertValues = siblings.map((element) => ({ element, inert: element.inert }));
    siblings.forEach((element) => { element.inert = true; }); document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => (dialog.current?.querySelector<HTMLElement>(FOCUSABLE) || dialog.current)?.focus());
    return () => { cancelAnimationFrame(frame); document.body.style.overflow = oldOverflow; inertValues.forEach(({ element, inert }) => { element.inert = inert; }); requestAnimationFrame(() => previousFocus.current?.focus()); setConfirmDiscard(false); };
  }, [open, portal]);
  const requestClose = () => { if (dirty) setConfirmDiscard(true); else onClose(); };
  const trapFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); requestClose(); return; }
    if (event.key !== 'Tab') return;
    const fields = Array.from(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) || []).filter((element) => element.offsetParent !== null);
    if (!fields.length) { event.preventDefault(); dialog.current?.focus(); return; }
    const first = fields[0], last = fields[fields.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  if (!open || !portal) return null;
  return createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-0 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="section-editor-title" tabIndex={-1} onKeyDown={trapFocus} className="flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden rounded-none bg-white text-slate-900 shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl sm:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-6"><h2 id="section-editor-title" className="text-xl font-black sm:text-2xl">Edit {title}</h2><button type="button" aria-label="Close section editor" onClick={requestClose} className="min-h-11 min-w-11 rounded-lg hover:bg-slate-100"><X /></button></header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
      <footer className="shrink-0 border-t border-slate-200 p-4 sm:px-6">{confirmDiscard && <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3" role="alert"><p className="font-bold">Discard unsaved changes?</p><p className="mt-1 text-sm">Your unsaved section edits will be removed.</p><div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setConfirmDiscard(false)} className="min-h-11 rounded border px-4 font-bold">Keep editing</button><button type="button" onClick={() => { onDiscard(); setConfirmDiscard(false); onClose(); }} className="min-h-11 rounded bg-red-700 px-4 font-bold text-white">Discard changes</button></div></div>}<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={requestClose} className="min-h-11 rounded-lg border border-slate-300 px-5 font-bold">Cancel</button><button type="button" disabled={saveDisabled} onClick={onSave} className="min-h-11 rounded-lg bg-blue-700 px-5 font-bold text-white">Keep changes</button></div><p className="mt-2 text-right text-xs text-slate-500">Use Save draft below to save privately. Publish changes separately when ready.</p></footer>
    </div>
  </div>, portal);
}
