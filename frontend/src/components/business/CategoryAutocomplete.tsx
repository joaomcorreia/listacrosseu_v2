'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useParams } from 'next/navigation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { getClaimedListingUiCopy, useTranslations } from '@/i18n/translations';

export type CategoryOption = { id: number; name: string; default_name?: string; localized_name?: string; slug?: string };
const DEFAULT_CATEGORY_ASSIGNMENT_LIMIT = 6;

export function useCategoryAssignmentLimit() {
  const [limit, setLimit] = useState(DEFAULT_CATEGORY_ASSIGNMENT_LIMIT);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/category-assignment-policy/`, { cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data: unknown) => {
        const value = data && typeof data === 'object' ? Number((data as { max_categories?: unknown }).max_categories) : NaN;
        if (Number.isInteger(value) && value >= 1) setLimit(value);
      })
      .catch((error: unknown) => { if ((error as { name?: string })?.name !== 'AbortError') return; });
    return () => controller.abort();
  }, []);
  return limit;
}

type Props = {
  valueId?: number | string | null;
  selectedCategory?: CategoryOption | null;
  onSelect: (category: CategoryOption | null) => void | boolean;
  onSuggest?: (term: string) => void;
  suggesting?: boolean;
  suggestionValue?: string;
  onSuggestionChange?: (value: string) => void;
  onCancelSuggestion?: () => void;
  onInvalid?: () => void;
  allowSuggest?: boolean;
  suggestionActionLabel?: string;
  className?: string;
  inputClassName?: string;
};

export default function CategoryAutocomplete({ valueId, selectedCategory, onSelect, onSuggest, suggesting = false, suggestionValue = '', onSuggestionChange, onCancelSuggestion, onInvalid, allowSuggest = true, suggestionActionLabel, className = '', inputClassName = '' }: Props) {
  const params = useParams();
  const language = String(params?.lang || 'en').toLowerCase();
  const t = useTranslations(language);
  const selectedName = selectedCategory?.localized_name || selectedCategory?.name || '';
  const [query, setQuery] = useState(selectedName);
  const [results, setResults] = useState<CategoryOption[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const inputId = useId();

  useEffect(() => {
    if (valueId && selectedName) setQuery(selectedName);
  }, [valueId, selectedName]);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, []);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (suggesting || normalizedQuery.length < 2) {
      setResults([]);
      setOpen(false);
      return undefined;
    }
    const controller = new AbortController();
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-categories/?q=${encodeURIComponent(normalizedQuery)}&lang=${encodeURIComponent(language)}`, { cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then((response) => response.ok ? response.json() : [])
      .then((data: unknown) => {
        const matches = Array.isArray(data) ? data.slice(0, 8) as CategoryOption[] : [];
        setResults(matches);
        setActiveIndex(0);
        setOpen(true);
      })
      .catch((error: unknown) => { if ((error as { name?: string })?.name !== 'AbortError') setResults([]); });
    return () => controller.abort();
  }, [language, query, suggesting]);

  function select(category: CategoryOption) {
    const accepted = onSelect(category);
    if (accepted === false) {
      setQuery('');
      setResults([]);
      setOpen(false);
      return;
    }
    setQuery(category.localized_name || category.name);
    setResults([]);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (suggesting) return;
    if (!open || !results.length) {
      if (event.key === 'Escape') setOpen(false);
      if (allowSuggest && event.key === 'Enter' && open && query.trim().length >= 2) {
        event.preventDefault();
        onSuggest?.(query.trim());
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      select(results[activeIndex] || results[0]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  if (suggesting) {
    return <div ref={rootRef} className={`relative ${className}`}><label htmlFor={inputId} className="sr-only">{t.forms.listBusiness.fields.category}</label><input id={inputId} required value={suggestionValue} onChange={(event) => onSuggestionChange?.(event.target.value)} placeholder={t.forms.listBusiness.placeholders.category} className={inputClassName || 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600'} /><button type="button" onClick={onCancelSuggestion} className="mt-1 text-xs font-semibold text-blue-700 hover:underline">{t.forms.listBusiness.actions.searchCategories}</button></div>;
  }

  const invalid = !valueId && Boolean(query.trim());
  const handleBlur = () => {
    const normalized = query.trim().toLocaleLowerCase();
    const exact = results.find((option) => [option.localized_name, option.name].filter(Boolean).some((value) => value!.trim().toLocaleLowerCase() === normalized));
    if (exact) select(exact);
    else if (invalid) onInvalid?.();
  };
  return <div ref={rootRef} className={`relative ${className}`}><label htmlFor={inputId} className="sr-only">{t.forms.listBusiness.fields.category}</label><input id={inputId} role="combobox" aria-autocomplete="list" aria-controls={listboxId} aria-expanded={open && query.trim().length >= 2} aria-invalid={invalid} value={query} onChange={(event) => { setQuery(event.target.value); onSelect(null); }} onFocus={() => { if (query.trim().length >= 2) setOpen(true); }} onBlur={handleBlur} onKeyDown={handleKeyDown} placeholder={t.forms.listBusiness.placeholders.category} className={`${inputClassName || 'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600'} ${invalid ? 'border-amber-500' : ''}`} />{open && query.trim().length >= 2 && <div id={listboxId} role="listbox" className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">{results.map((option, index) => <button key={option.id} type="button" role="option" aria-selected={index === activeIndex} onMouseDown={(event) => event.preventDefault()} onClick={() => select(option)} className={`block w-full px-3 py-2 text-left text-sm ${index === activeIndex ? 'bg-blue-50 text-blue-900' : 'text-slate-800 hover:bg-slate-50'}`}>{option.localized_name || option.name}</button>)}{!results.length && allowSuggest && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onSuggest?.(query.trim())} className="block w-full border-t border-slate-100 px-3 py-2 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50">{suggestionActionLabel || t.forms.listBusiness.suggestionPrompt.replace('{term}', query.trim())}</button>}</div>}</div>;
}

export function CategorySelectionFields({ options, primaryId, additionalIds, onPrimarySelect, onAdditionalChange, onSuggest, className = '', inputClassName = '' }: { options: CategoryOption[]; primaryId?: number | string | null; additionalIds: Array<number | string>; onPrimarySelect: (category: CategoryOption | null) => void; onAdditionalChange: (ids: Array<number | string>) => void; onSuggest?: (term: string) => void; className?: string; inputClassName?: string }) {
  const copy = getClaimedListingUiCopy(String(useParams()?.lang || 'en'));
  const maxAdditionalCategories = Math.max(0, useCategoryAssignmentLimit() - (primaryId ? 1 : 0));
  const selected = (id: number | string | null | undefined) => options.find((item) => item.id === Number(id)) || null;
  const add = (category: CategoryOption | null, index: number) => {
    if (!category || Number(category.id) === Number(primaryId) || additionalIds.some((id, itemIndex) => itemIndex !== index && Number(id) === Number(category.id))) return;
    const next = [...additionalIds]; next[index] = category.id; onAdditionalChange(next);
  };
  return <div className={className}><p className="mb-1 text-xs font-bold uppercase tracking-wide opacity-75">{copy.category}</p><CategoryAutocomplete valueId={primaryId} selectedCategory={selected(primaryId)} onSelect={onPrimarySelect} onSuggest={onSuggest} inputClassName={inputClassName} /><p className="mt-3 text-xs font-bold uppercase tracking-wide opacity-75">{copy.category} <span className="font-normal normal-case">{copy.optional}</span></p>{additionalIds.map((id, index) => <div key={`${id}-${index}`} className="mt-2 flex items-start gap-2"><div className="min-w-0 flex-1"><CategoryAutocomplete valueId={id} selectedCategory={selected(id)} onSelect={(category) => add(category, index)} allowSuggest={false} inputClassName={inputClassName} /></div><button type="button" onClick={() => onAdditionalChange(additionalIds.filter((_, itemIndex) => itemIndex !== index))} className="rounded px-2 py-2 text-xs font-bold opacity-80 hover:bg-white/10" aria-label={copy.removeCategory}>{copy.removeCategory}</button></div>)}{additionalIds.length < maxAdditionalCategories && <button type="button" onClick={() => onAdditionalChange([...additionalIds, ''])} className="mt-2 text-xs font-bold underline">+ {copy.addCategory}</button>}</div>;
}

export function AdditionalCategoryFields({ options, primaryId, additionalIds, onChange, className = '' }: { options: CategoryOption[]; primaryId?: number | string | null; additionalIds: Array<number | string>; onChange: (ids: Array<number | string>) => void; className?: string }) {
  const copy = getClaimedListingUiCopy(String(useParams()?.lang || 'en'));
  const maxAdditionalCategories = Math.max(0, useCategoryAssignmentLimit() - (primaryId ? 1 : 0));
  const selected = (id: number | string) => options.find((item) => item.id === Number(id)) || null;
  const update = (category: CategoryOption | null, index: number) => {
    if (!category || Number(category.id) === Number(primaryId) || additionalIds.some((id, itemIndex) => itemIndex !== index && Number(id) === Number(category.id))) return;
    const next = [...additionalIds]; next[index] = category.id; onChange(next);
  };
  return <div className={className}><p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-600">{copy.category} <span className="font-normal normal-case">{copy.optional}</span></p>{additionalIds.map((id, index) => <div key={`${id}-${index}`} className="mt-2 flex items-start gap-2"><div className="min-w-0 flex-1"><CategoryAutocomplete valueId={id} selectedCategory={selected(id)} onSelect={(category) => update(category, index)} allowSuggest={false} /></div><button type="button" onClick={() => onChange(additionalIds.filter((_, itemIndex) => itemIndex !== index))} className="rounded px-2 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100" aria-label={copy.removeCategory}>{copy.removeCategory}</button></div>)}{additionalIds.length < maxAdditionalCategories && <button type="button" onClick={() => onChange([...additionalIds, ''])} className="mt-2 text-xs font-bold text-blue-700 underline">+ {copy.addCategory}</button>}</div>;
}
