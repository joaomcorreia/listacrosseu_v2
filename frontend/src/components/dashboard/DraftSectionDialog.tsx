'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = {
  open: boolean;
  title: string;
  sectionName?: string;
  dirty: boolean;
  saving?: boolean;
  saveDisabled?: boolean;
  statusMessage?: string;
  statusKind?: 'status' | 'error';
  copy?: Partial<{ close: string; discardTitle: string; discardMessage: string; keepEditing: string; discard: string; saving: string; saveError: string; cancel: string; saveDraft: string }>;
  children: ReactNode;
  onClose: () => void;
  onDiscard: () => void;
  onSave: () => Promise<boolean>;
};

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function SectionEditorDialog({ open, title, sectionName = 'section', dirty, saving = false, saveDisabled = false, statusMessage = '', statusKind = 'status', copy = {}, children, onClose, onDiscard, onSave }: Props) {
  const labels = {
    close: copy.close || 'Close section editor', discardTitle: copy.discardTitle || 'Discard unsaved {section} changes?',
    discardMessage: copy.discardMessage || 'Your edits will be removed. The saved draft and published MicroSite will stay unchanged.',
    keepEditing: copy.keepEditing || 'Keep editing', discard: copy.discard || 'Discard changes', saving: copy.saving || 'Saving…',
    saveError: copy.saveError || 'Could not save the draft. Your edits are still here; try again.',
    cancel: copy.cancel || 'Cancel', saveDraft: copy.saveDraft || 'Save draft',
  };
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [savePending, setSavePending] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const element = document.createElement('div');
    element.dataset.sectionEditorPortal = '';
    document.body.appendChild(element);
    setPortal(element);
    return () => element.remove();
  }, []);

  useEffect(() => {
    if (!open || !portal) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const oldOverflow = document.body.style.overflow;
    const siblings = Array.from(document.body.children).filter((element) => element !== portal) as HTMLElement[];
    const inertValues = siblings.map((element) => ({ element, inert: element.inert }));
    siblings.forEach((element) => { element.inert = true; });
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => {
      const first = dialog.current?.querySelector<HTMLElement>(FOCUSABLE);
      (first || dialog.current)?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = oldOverflow;
      inertValues.forEach(({ element, inert }) => { element.inert = inert; });
      window.requestAnimationFrame(() => previousFocus.current?.focus());
      setConfirmDiscard(false);
      setSaveError('');
    };
  }, [open, portal]);

  const requestClose = () => {
    if (savePending || saving) return;
    if (dirty) {
      setConfirmDiscard(true);
      window.requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('[data-keep-editing]')?.focus());
      return;
    }
    onClose();
  };

  const discard = () => {
    onDiscard();
    setConfirmDiscard(false);
    onClose();
  };

  const save = async () => {
    if (savePending || saving || saveDisabled) return;
    setSavePending(true);
    setSaveError('');
    try {
      if (await onSave()) {
        setConfirmDiscard(false);
        onClose();
      } else if (!statusMessage) {
        setSaveError(labels.saveError);
      }
    } catch (error) {
        setSaveError(error instanceof Error ? error.message : labels.saveError);
    } finally {
      setSavePending(false);
    }
  };

  const trapFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const fields = Array.from(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) || [])
      .filter((element) => element.offsetParent !== null && !element.closest('[inert]'));
    if (!fields.length) { event.preventDefault(); dialog.current?.focus(); return; }
    const first = fields[0];
    const last = fields[fields.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialog.current?.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.current?.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  };

  if (!open || !portal) return null;
  return createPortal(<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-0 sm:p-6" data-section-editor-backdrop onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="section-editor-dialog-title" tabIndex={-1} onKeyDown={trapFocus} className="flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden bg-white text-slate-900 shadow-2xl sm:h-auto sm:max-h-[min(90dvh,56rem)] sm:max-w-3xl sm:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
        <h2 id="section-editor-dialog-title" className="text-xl font-black sm:text-2xl">{title}</h2>
        <button ref={closeButton} type="button" onClick={requestClose} aria-label={labels.close} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"><X aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">{children}</div>
      <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-4 sm:px-6">
        {confirmDiscard && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3" role="alert"><p className="font-bold text-amber-950">{labels.discardTitle.replace('{section}', sectionName)}</p><p className="mt-1 text-sm text-amber-900">{labels.discardMessage}</p><div className="mt-3 flex flex-wrap justify-end gap-2"><button type="button" data-keep-editing onClick={() => setConfirmDiscard(false)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-bold">{labels.keepEditing}</button><button type="button" onClick={discard} className="min-h-11 rounded-lg bg-red-700 px-4 font-bold text-white">{labels.discard}</button></div></div>}
        {(savePending || saving) && <p role="status" className="mb-3 text-sm font-semibold text-slate-700">{labels.saving}</p>}
        {saveError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800">{saveError}</p>}
        {statusMessage && <p role={statusKind === 'error' ? 'alert' : 'status'} className={`mb-3 rounded-lg p-3 text-sm font-semibold ${statusKind === 'error' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'}`}>{statusMessage}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={requestClose} disabled={savePending || saving} className="min-h-11 rounded-lg border border-slate-300 bg-white px-5 font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50">{labels.cancel}</button>
          <button type="button" onClick={() => void save()} disabled={savePending || saving || saveDisabled} className="min-h-11 rounded-lg bg-blue-700 px-5 font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{savePending || saving ? labels.saving : labels.saveDraft}</button>
        </div>
      </footer>
    </div>
  </div>, portal);
}
