'use client';

import { useState, type KeyboardEvent } from 'react';
import { useParams } from 'next/navigation';
import { getGeneratedWebsiteUiCopy } from '@/i18n/translations';

type EditableTag = 'span' | 'p' | 'h1' | 'h2' | 'h3';

type InlineEditableProps = {
  as?: EditableTag;
  value: string;
  fieldId: string;
  activeField: string | null;
  onSelect: (fieldId: string) => void;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  onSuggest?: () => Promise<string>;
  onSuggestVariant?: (direction: 'shorter' | 'longer') => Promise<string>;
  aiAvailable?: boolean;
};

export default function InlineEditable({
  as = 'span',
  value,
  fieldId,
  activeField,
  onSelect,
  onChange,
  className = '',
  placeholder = 'Click to edit',
  multiline = false,
  onSuggest,
  onSuggestVariant,
  aiAvailable = true,
}: InlineEditableProps) {
  const params = useParams<{ lang?: string }>();
  const copy = getGeneratedWebsiteUiCopy(String(params?.lang || 'en'));
  const Tag = as;
  const selected = activeField === fieldId;
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');

  function commit(target: HTMLElement) {
    const nextValue = target.innerText.replace(/\u00a0/g, ' ').trim();
    onChange(nextValue);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.currentTarget.blur();
      return;
    }
    if (!multiline && event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  async function requestSuggestion(direction?: 'shorter' | 'longer') {
    const request = direction ? onSuggestVariant : onSuggest;
    if (!request) return;
    if (!aiAvailable) {
      setSuggestionError(copy.aiUnavailable);
      return;
    }
    setSuggesting(true);
    setSuggestion(null);
    setSuggestionError('');
    try {
      const result = direction ? await onSuggestVariant?.(direction) : await onSuggest?.();
      if (!result) throw new Error(copy.suggestionFailed);
      setSuggestion(result);
    } catch (error) {
      setSuggestionError(error instanceof Error ? error.message : copy.suggestionFailed);
    } finally {
      setSuggesting(false);
    }
  }

  const editableElement = (
    <Tag
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`Edit ${fieldId}`}
        data-editor-field={fieldId}
        data-placeholder={placeholder}
        onFocus={() => onSelect(fieldId)}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(fieldId);
        }}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={handleKeyDown}
        className={`${className} min-w-[1ch] cursor-text rounded-sm outline-none transition hover:ring-2 hover:ring-blue-400/70 focus:ring-2 focus:ring-blue-500 ${selected ? 'ring-2 ring-blue-500' : ''}`}
    >
      {value || placeholder}
    </Tag>
  );

  if (!onSuggest && !onSuggestVariant) return editableElement;

  const suggestionElement = suggestion ? (
    <Tag className={`${className} min-w-[1ch] rounded-sm bg-blue-50/80 outline-none`} role="status">
      {suggestion}
    </Tag>
  ) : editableElement;

  return (
    <div className="relative">
      {suggestionElement}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-left" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => void requestSuggestion()} disabled={suggesting} className="rounded border border-blue-200 bg-white/80 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60">
          {suggesting ? copy.generating : copy.aiSuggest}
        </button>
        {suggestion && onSuggestVariant && <>
          <button type="button" onClick={() => void requestSuggestion('shorter')} disabled={suggesting} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{copy.shorter || 'Shorter'}</button>
          <button type="button" onClick={() => void requestSuggestion('longer')} disabled={suggesting} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{copy.longer || 'Longer'}</button>
        </>}
        {suggestionError && <span className="text-xs font-medium text-red-700" role="alert">{suggestionError}</span>}
        {suggestion && <div className="w-full rounded-lg border border-blue-200 bg-blue-50/80 p-3 text-sm text-slate-800 shadow-sm">
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => { onChange(suggestion); setSuggestion(null); setSuggestionError(''); }} className="rounded bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800">{copy.accept}</button>
            <button type="button" onClick={() => void requestSuggestion()} disabled={suggesting} className="rounded border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-60">{copy.tryAgain}</button>
            <button type="button" onClick={() => { setSuggestion(null); setSuggestionError(''); }} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">{copy.cancel}</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
