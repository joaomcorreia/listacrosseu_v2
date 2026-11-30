'use client';

import { useEffect, useRef, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { contentTranslationCopy, retryFailedTranslationLabel, translationFailureMessage } from '@/lib/contentTranslationCopy';
import { LANGUAGE_NAMES } from '@/components/generated-engine/languages';
import '@/components/generated-engine/translation-bar.css';
import { v1LanguageCopy } from '@/lib/v1LanguageCopy';
import LanguageFlag from '@/components/LanguageFlag';
import { languageFieldCount, languagesPageCopy, translationSectionLabels, translationVideoCopy } from '@/lib/languages-page-copy';
import { groupMicrositeTranslationFields, TranslationSectionGroup } from '@/lib/translation-groups';
import { ownerContentTranslationStatus } from '@/lib/ownerContentTranslationStatus';
import { translationRefreshCopy } from '@/lib/translation-refresh-copy';
import { translationQueueCopy } from '@/lib/translationQueueCopy';
import { sourceLanguageConflictCopy } from '@/lib/source-language-conflict-copy';
import { originalPreservedLabel, translationActionState, translationCompletionLabel, translationProgress, translationProgressLabels, translationWordCount } from '@/lib/translation-progress';
import { translationTitleProtectionCopy } from '@/lib/translation-title-protection-copy';

const V1_PUBLIC_LANGUAGES = ['en', 'nl', 'pt', 'fr', 'es', 'de'] as const;

function videoTranslationField(key: string): { videoId: string; field: 'title' | 'body' } | null {
  try {
    const parts = JSON.parse(key);
    if (Array.isArray(parts) && parts.length === 4 && parts[0] === 'videos' && parts[1] === 'items'
      && typeof parts[2] === 'string' && (parts[3] === 'title' || parts[3] === 'body')) {
      return { videoId: parts[2], field: parts[3] };
    }
  } catch { /* Stale review fields remain visible under Other Content. */ }
  return null;
}

type Field = { key: string; source: string; value: string; status: string; keep_original?: boolean; queue_status?: 'queued' | 'generating' | null; retryable?: boolean; owner_edited?: boolean };
type Status = { generation_enabled?: boolean; automatic_worker_enabled?: boolean; automatic_worker_capacity?: 'available' | 'paused' | 'unavailable' | null; source_language: string; source_language_conflict?: { selected_language: string; recorded_language: string; recorded_origin: string } | null; status: string; active_targets?: string[]; queue_eligible?: boolean; error?: string; revision: string; site_languages: { primary: string; enabled: string[]; ready?: string[]; locked?: boolean; suggested_secondary?: string | null; limit: number; replacement?: { current: string | null; current_languages?: string[]; selected_language: string | null; remaining: number; eligible: boolean; next_available_at: string | null } }; refresh_quota?: { remaining: number; limit: number; next_renewal: string }; translation_credits?: { available: number; allowance: number; reserved: number; consumed: number; initial_used: number; incremental_used: number; next_renewal: string }; languages: { language: string; fields: Field[] }[] };
type Edit = { language: string; key: string; value: string; revision: string };
type TranslationAction = 'retry' | 'translate' | 'generate_missing' | 'regenerate' | 'refresh' | 'edit' | 'enable' | 'disable' | 'replace_language' | 'confirm_source_language' | 'keep_original';
type Props = { businessId: number; sourceLanguage?: string; uiLang: string; dirty: boolean; refreshKey: number; csrfToken: () => string; onSourceChange: (language: string, revision: string) => void | Promise<void>; onOwnerTranslationSave?: (edit: { language: string; key: string; value: string }, revision: string) => Promise<void>; view?: 'editor' | 'page' };

export default function ContentTranslationControls({ businessId, sourceLanguage, uiLang, dirty, refreshKey, csrfToken, onSourceChange, onOwnerTranslationSave, view = 'editor' }: Props) {
  const copy = contentTranslationCopy(uiLang);
  const conflictCopy = sourceLanguageConflictCopy(uiLang);
  const languageCopy = v1LanguageCopy(uiLang);
  const queueCopy = translationQueueCopy(uiLang);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [target, setTarget] = useState('');
  const [sourceCorrectionTarget, setSourceCorrectionTarget] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [replacementOpen, setReplacementOpen] = useState(false);
  const [replacementSource, setReplacementSource] = useState('');
  const [replacementTarget, setReplacementTarget] = useState('');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [selectedFailedFields, setSelectedFailedFields] = useState<Record<string, string[]>>({});
  const pollAttempts = useRef(0);
  const pendingGenerationLanguage = useRef<string | null>(null);
  const pendingGenerationFields = useRef<string[]>([]);
  const [pendingGenerationDisplay, setPendingGenerationDisplay] = useState<{
    language: string | null;
    fields: string[];
  }>({ language: null, fields: [] });
  const [openTranslationSections, setOpenTranslationSections] = useState<Set<string>>(() => new Set());
  const pendingOperation = useRef<string | null>(null);
  const endpoint = `${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${businessId}/content-translations/`;
  const clearPendingGeneration = () => {
    pendingGenerationLanguage.current = null;
    pendingGenerationFields.current = [];
    pendingOperation.current = null;
    setPendingGenerationDisplay({ language: null, fields: [] });
  };
  const toggleFailedFieldSelection = (language: string, key: string) => {
    setSelectedFailedFields(previous => {
      const selected = new Set(previous[language] || []);
      if (selected.has(key)) selected.delete(key);
      else selected.add(key);
      return { ...previous, [language]: [...selected] };
    });
  };
  const label = (value: string) => copy[value as keyof typeof copy] || value;
  const languageName = (language: string) => LANGUAGE_NAMES[language as keyof typeof LANGUAGE_NAMES] || language.toUpperCase();
  const progressCopy = translationProgressLabels(uiLang);
  const titleProtectionCopy = translationTitleProtectionCopy(uiLang);
  const fieldStatusLabel = (field: Field) => {
    if (field.status === 'original-preserved') return originalPreservedLabel(uiLang);
    if (!field.source.trim()) return progressCopy.noSource;
    if (status?.refresh_quota?.remaining === 0 && ['missing', 'stale'].includes(field.status)) {
      return `${field.status === 'stale' && field.value.trim() ? progressCopy.outdated : progressCopy.missing} · ${progressCopy.quotaExhausted}`;
    }
    if (!field.value.trim()) return field.status === 'owner-edited' ? `${progressCopy.missing} · ${progressCopy.manualBlank}` : progressCopy.missing;
    if (field.status === 'generated') return progressCopy.translatedState;
    if (field.status === 'owner-edited') return `${progressCopy.translatedState} · ${progressCopy.manual}`;
    if (field.status === 'stale') return progressCopy.outdated;
    if (field.status === 'failed') return progressCopy.failedState;
    return label(field.status);
  };
  const confirmFailedRetry = (fields: Field[]) => !fields.some(field =>
    field.status === 'failed' && field.retryable !== true,
  ) || window.confirm(progressCopy.confirmFailedRetry);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read() {
      try {
        const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('status');
        const next: Status = await response.json();
        if (controller.signal.aborted) return;
        setStatusUnavailable(false);
        setStatus(next);
        const activeTargets = next.active_targets || next.site_languages.enabled;
        const needsWork = activeTargets.some((language) => language !== next.site_languages.primary &&
          next.languages.find((row) => row.language === language)?.fields.some((field) => ['missing', 'stale', 'failed'].includes(field.status)));
        const hasActiveWork = needsWork && ['pending', 'running'].includes(next.status);
        if (hasActiveWork) {
          const delay = Math.min(3000 * (2 ** Math.min(pollAttempts.current, 3)), 15000);
          pollAttempts.current = Math.min(pollAttempts.current + 1, 4);
          timer = setTimeout(read, delay);
        } else if (!hasActiveWork) {
          pollAttempts.current = 0;
        }
        if (pendingGenerationLanguage.current) {
          const fields = next.languages.find(row => row.language === pendingGenerationLanguage.current)?.fields || [];
          const selectedFields = fields.filter(field => pendingGenerationFields.current.includes(field.key));
          const failed = next.status === 'failed' || selectedFields.some(field => field.status === 'failed' || field.retryable);
          const complete = pendingGenerationFields.current.length > 0 && selectedFields.length === pendingGenerationFields.current.length
            && selectedFields.every(field => ['generated', 'owner-edited', 'original-preserved'].includes(field.status));
          if (failed) {
            setMessage(queueCopy.needsAttention);
            clearPendingGeneration();
          } else if (complete) {
            setMessage(queueCopy.updated);
            clearPendingGeneration();
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatusUnavailable(true);
          setError(queueCopy.unavailable);
        }
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, refreshKey, refresh, queueCopy.unavailable, queueCopy.needsAttention, queueCopy.updated]);

  async function mutate(action: TranslationAction, language?: string, replacingLanguage?: string, fieldKeys?: string[], extra?: Record<string, unknown>) {
    if (!status || dirty || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      if (action === 'edit' && edit && onOwnerTranslationSave) {
        await onOwnerTranslationSave({ language: edit.language, key: edit.key, value: edit.value }, status.revision);
        const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
        if (!response.ok) throw new Error('Translation status could not be refreshed.');
        setStatus(await response.json() as Status);
        setEdit(null);
        setMessage('Translation saved to draft.');
        setRefresh(value => value + 1);
        return;
      }
      const generationAction = ['generate_missing', 'translate', 'retry', 'regenerate', 'refresh'].includes(action);
      if (generationAction && language) {
        pendingGenerationLanguage.current = language;
        if (fieldKeys?.length) pendingGenerationFields.current = fieldKeys;
        setPendingGenerationDisplay({
          language,
          fields: fieldKeys?.length ? fieldKeys : pendingGenerationFields.current,
        });
      }
      if (generationAction && !pendingOperation.current) pendingOperation.current = crypto.randomUUID();
      const body = action === 'edit' && edit ? { action, ...edit } : { action, revision: status.revision, ...(language ? { language } : {}), ...(replacingLanguage ? { replacing_language: replacingLanguage } : {}), ...(fieldKeys ? { field_keys: fieldKeys } : {}), ...(action === 'confirm_source_language' ? { confirmed: true } : {}), ...(generationAction ? { operation_id: pendingOperation.current } : {}), ...extra };
      let response: Response;
      try {
        response = await fetch(endpoint, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() }, body: JSON.stringify(body) });
      } catch {
        clearPendingGeneration();
        setStatusUnavailable(true);
        setError(queueCopy.unavailable);
        return;
      }
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409) {
        clearPendingGeneration();
        const detail = typeof payload.detail === 'string' ? payload.detail : copy.conflict;
        const ineligibleFields = Array.isArray(payload.ineligible_fields) ? payload.ineligible_fields : [];
        const rejectedDetails = ineligibleFields.flatMap((item: unknown) => {
          if (!item || typeof item !== 'object') return [];
          const field = item as { key?: unknown; status?: unknown; reason?: unknown };
          if (typeof field.key !== 'string' || typeof field.status !== 'string' || typeof field.reason !== 'string') return [];
          return [`${field.key} (${field.status}; ${field.reason})`];
        });
        const rejectedSummary = rejectedDetails.length
          ? ` Rejected field${rejectedDetails.length === 1 ? '' : 's'}: ${rejectedDetails.slice(0, 5).join(', ')}${rejectedDetails.length > 5 ? `, and ${rejectedDetails.length - 5} more` : ''}.`
          : '';
        setError(`${detail}${rejectedSummary}`);
        setRefresh(value => value + 1);
        return;
      }
      if (response.status === 429 && payload && typeof payload === 'object' && 'translation_credits' in payload) {
        clearPendingGeneration();
        setStatus(payload as Status);
        setError(typeof payload.detail === 'string' ? payload.detail : queueCopy.creditsExhausted);
        return;
      }
      if (response.status >= 500) {
        clearPendingGeneration();
        setStatusUnavailable(true);
        setError(queueCopy.unavailable);
        return;
      }
      if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'save');
      const next: Status = payload;
      setStatusUnavailable(false);
      setStatus(next);
      if (generationAction) pendingOperation.current = null;
      if (language && fieldKeys?.length) {
        setSelectedFailedFields(previous => ({
          ...previous,
          [language]: (previous[language] || []).filter(key => !fieldKeys.includes(key)),
        }));
      }
      if (action === 'generate_missing' || action === 'retry' && language || action === 'regenerate' && language || action === 'translate' && language && fieldKeys?.length) {
        pollAttempts.current = 0;
        if (fieldKeys?.length) pendingGenerationFields.current = fieldKeys;
        setMessage(queueCopy.queued);
        setRefresh(value => value + 1);
      }
      if (action === 'edit') { setEdit(null); setMessage(copy.saved); }
      if (action === 'enable' && language) { setTarget(language); setReviewOpen(true); }
      if (action === 'translate' && language) {
        const fields = next.languages.find(row => row.language === language)?.fields || [];
        const stillNeedsWork = fields.some(field => ['missing', 'stale'].includes(field.status) || field.status === 'failed' && field.retryable);
        setMessage(stillNeedsWork ? '' : languagesPageCopy(uiLang).upToDate);
        setTarget(language);
      }
      setRefresh(value => value + 1);
    } catch (reason) {
      clearPendingGeneration();
      setError(reason instanceof Error ? reason.message : copy.error);
    }
    finally { setBusy(false); }
  }

  async function checkTranslationStatus() {
    if (checkingStatus) return;
    setCheckingStatus(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : queueCopy.unavailable);
      const next = payload as Status;
      setStatus(next);
      setStatusUnavailable(false);
      const currentTarget = target || next.site_languages.enabled.find(code => code !== next.site_languages.primary) || '';
      const targetRow = next.languages.find(row => row.language === currentTarget);
      const unresolved = targetRow?.fields.some(field => ['missing', 'stale', 'failed'].includes(field.status)) || false;
      const failed = next.status === 'failed' || targetRow?.fields.some(field => field.status === 'failed') || false;
      const stateLabel = next.queue_eligible === false ? queueCopy.needsAttention
        : failed ? queueCopy.failedState
        : next.status === 'pending' && unresolved ? queueCopy.queued
          : next.status === 'running' && unresolved ? queueCopy.processing
            : queueCopy.completed;
      setMessage(`${queueCopy.statusChecked}: ${stateLabel}`);
    } catch (reason) {
      setStatusUnavailable(true);
      setError(reason instanceof Error ? reason.message : queueCopy.unavailable);
    } finally {
      setCheckingStatus(false);
    }
  }

  const enabled = status?.site_languages?.enabled || [status?.source_language || 'en'];
  const available = V1_PUBLIC_LANGUAGES.filter(language => !enabled.includes(language));
  const visibleRows = status?.languages.filter(row => enabled.includes(row.language)) || [];
  const selected = visibleRows.find(row => row.language === target) || visibleRows[0];
  const attention = (language: string) => status?.languages.find(row => row.language === language)?.fields.filter(field => ['missing', 'stale', 'failed'].includes(field.status)).length || 0;
  const activeWork = enabled.some(language => language !== status?.site_languages?.primary && attention(language) > 0);
  const queueScopeMissing = Boolean(activeWork && status?.status === 'pending' && status.queue_eligible === false);
  const running = activeWork && status?.status === 'running';
  const queued = activeWork && status?.status === 'pending' && !queueScopeMissing;
  const queuedStatusText = !status?.automatic_worker_enabled ? queueCopy.queuedManualWorker
    : status.automatic_worker_capacity === 'paused' ? queueCopy.queuedBudgetPaused
      : status.automatic_worker_capacity === 'unavailable' ? queueCopy.queuedBudgetUnavailable
        : queueCopy.queued;
  const languageRunning = (language: string) => Boolean(status &&
    status.status === 'running' &&
    (status.active_targets || enabled).includes(language) && attention(language) > 0);
  const sourceReady = Boolean(status?.site_languages?.locked || (sourceLanguage && V1_PUBLIC_LANGUAGES.some(language => language === sourceLanguage) && !dirty));
  const credits = status?.translation_credits;
  const replacement = status?.site_languages?.replacement;
  const replacementDate = replacement?.next_available_at
    ? new Intl.DateTimeFormat(uiLang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(replacement.next_available_at))
    : '';
  const quota = credits ? { remaining: credits.available, limit: credits.allowance, next_renewal: credits.next_renewal } : status?.refresh_quota;
  const generationQuotaExhausted = Boolean(quota && quota.remaining <= 0);
  const refreshLabels = translationRefreshCopy(uiLang);
  const renewal = quota?.next_renewal ? new Intl.DateTimeFormat(uiLang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${quota.next_renewal}T12:00:00Z`)) : '';
  const balanceText = credits ? `${credits.available} / ${credits.allowance} ${queueCopy.balance}` : refreshLabels.remaining.replace('{limit}', String(quota?.limit || 0));
  const quotaDisplay = credits ? balanceText : `${quota?.remaining} ${balanceText}`;
  const renewText = credits ? queueCopy.renews.replace('{date}', renewal) : refreshLabels.renews.replace('{date}', renewal);
  const needsRefresh = enabled.some(language => language !== status?.site_languages?.primary && (status?.languages.find(row => row.language === language)?.fields || []).some(field => ['missing', 'stale'].includes(field.status)));
  const canRetry = enabled.some(language => language !== status?.site_languages?.primary && (status?.languages.find(row => row.language === language)?.fields || []).some(field => field.status === 'failed'));
  const refreshBusy = busy || running || queued;
  // Provider error codes stay in the diagnostic API; owners see localized copy.
  const providerError = status?.error === 'CreditsExhausted' ? queueCopy.creditsExhausted
    : status?.error === 'SourceChanged' ? copy.conflict
      : status?.error ? translationFailureMessage(uiLang, status.error) : '';
  const translationState = (language: string, fields: Field[]) => ownerContentTranslationStatus(
    language,
    status?.site_languages?.primary || status?.source_language || sourceLanguage || 'en',
    fields,
    statusUnavailable ? 'unavailable' : queueScopeMissing ? 'failed' : status?.status || 'done',
    !statusUnavailable,
  );
  const targetStates = enabled
    .filter(language => language !== status?.site_languages?.primary)
    .map(language => translationState(language, status?.languages.find(row => row.language === language)?.fields || []));
  const overviewState = statusUnavailable ? 'temporarilyUnavailable'
    : status?.source_language_conflict ? 'sourceLanguageConflict'
      : targetStates.includes('updating') ? 'updating'
      : targetStates.includes('queued') ? 'queued'
        : targetStates.includes('creditsExhausted') ? 'creditsExhausted'
          : targetStates.includes('temporarilyUnavailable') ? 'temporarilyUnavailable'
          : targetStates.includes('failed') ? 'failed'
            : targetStates.includes('needsUpdating') ? 'needsUpdating'
            : status ? 'complete' : 'needsUpdating';
  const overviewLabel = overviewState === 'queued' ? queueCopy.queuedLabel
    : overviewState === 'updating' ? queueCopy.processing
      : overviewState === 'complete' ? queueCopy.completed
        : overviewState === 'creditsExhausted' ? queueCopy.creditsExhausted
        : overviewState === 'temporarilyUnavailable' ? queueCopy.temporarilyUnavailable
          : overviewState === 'sourceLanguageConflict' ? conflictCopy.confirm
            : overviewState === 'failed' ? queueCopy.failedState
            : queueCopy.needsAttention;
  const sourceConflictPanel = status?.source_language_conflict ? <aside className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
    <p className="font-bold">{conflictCopy.warning.replace('{selected}', languageName(status.source_language_conflict.selected_language)).replace('{recorded}', languageName(status.source_language_conflict.recorded_language))}</p>
    <p className="mt-2">{conflictCopy.review}</p>
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <label className="block font-semibold">{copy.source}<select aria-label={copy.source} className="mt-1 block min-h-10 rounded-lg border border-amber-400 bg-white p-2" value={sourceCorrectionTarget} onChange={event => setSourceCorrectionTarget(event.target.value)}><option value="">{languageCopy.choose}</option>{V1_PUBLIC_LANGUAGES.map(language => <option key={language} value={language}>{languageName(language)}</option>)}</select></label>
      <button type="button" disabled={dirty || busy || !sourceCorrectionTarget} onClick={() => { const prompt = conflictCopy.prompt.replace('{language}', languageName(sourceCorrectionTarget)); if (window.confirm(prompt)) void mutate('confirm_source_language', sourceCorrectionTarget); }} className="min-h-10 rounded-lg bg-amber-900 px-3 py-2 font-bold text-white disabled:opacity-50">{conflictCopy.confirm}</button>
    </div>
  </aside> : null;
  const hasUpdateWork = needsRefresh || canRetry;
  const updateDisabledReason = !status?.generation_enabled ? progressCopy.generationDisabled
    : generationQuotaExhausted && hasUpdateWork ? progressCopy.quotaExhausted
      : status?.source_language_conflict ? copy.conflict
      : !hasUpdateWork ? progressCopy.noUpdateWork : '';
  const updateDisabled = !status?.generation_enabled || Boolean(status?.source_language_conflict) || refreshBusy
    || generationQuotaExhausted || !hasUpdateWork;
  const recoveryLanguage = target || enabled.find(language => language !== (status?.site_languages?.primary || status?.source_language)) || '';
  const updateAction: TranslationAction = queueScopeMissing ? 'translate' : canRetry ? 'retry' : 'refresh';
  const updateLanguage = queueScopeMissing ? recoveryLanguage : undefined;
  if (view === 'page') {
    const pageCopy = languagesPageCopy(uiLang);
    const primaryLanguage = status?.site_languages?.primary || status?.source_language || sourceLanguage || 'en';
    const videoCopy = translationVideoCopy(uiLang);
    const rows = status?.languages || [];
    const selectedRow = rows.find(row => row.language === target) || rows.find(row => enabled.includes(row.language));
    const selectedTranslationPending = Boolean(selectedRow && status && ['pending', 'running'].includes(status.status)
      && (status.active_targets || []).includes(selectedRow.language));
    const translationPage = selectedRow ? groupMicrositeTranslationFields(selectedRow.fields, selectedRow.language, translationSectionLabels(uiLang)) : null;
    const sectionKey = (section: TranslationSectionGroup<Field>) => `${translationPage?.contentType}:${translationPage?.pageId}:${section.id}:${selectedRow?.language}`;
    const hiddenRows = rows.filter(row => !enabled.includes(row.language) && row.language !== primaryLanguage && row.fields.some(field => Boolean(field.value) || field.status !== 'missing'));
    const availableLanguages = V1_PUBLIC_LANGUAGES.filter(language => language !== primaryLanguage && !enabled.includes(language) && !hiddenRows.some(row => row.language === language));
    return <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        {status?.site_languages?.locked
          ? <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><LanguageFlag code={primaryLanguage} />{pageCopy.primary}: {languageName(primaryLanguage)} <span aria-label="Locked">🔒</span></p>
        : <label className="block text-sm font-bold text-slate-900">{pageCopy.primary}<select aria-label={pageCopy.primary} className="mt-2 block min-h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white p-2 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" value={sourceLanguage || 'auto'} onChange={event => { const next = event.target.value; if (next !== (sourceLanguage || 'auto') && window.confirm(copy.confirm)) void Promise.resolve(onSourceChange(next, status?.revision || "")).then(() => setRefresh(value => value + 1)).catch(reason => setError(reason instanceof Error ? reason.message : copy.error)); }}><option value="auto">{copy.automatic}</option>{V1_PUBLIC_LANGUAGES.map(language => <option key={language} value={language}>{languageName(language)}</option>)}</select></label>}
        {!status?.site_languages?.locked && <p className="mt-2 text-xs text-slate-600">{copy.helper}</p>}
        {dirty && <p role="status" className="mt-2 text-sm font-semibold text-amber-800">{copy.dirty}</p>}
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {sourceConflictPanel}
      {status?.error && <p role="alert" className="text-sm font-semibold text-red-700">{providerError || (status.error === 'TranslationRetryRequired' ? copy.failed : status.error === 'SourceChanged' ? copy.conflict : copy.error)}</p>}
      {queueScopeMissing && <p role="alert" className="text-sm font-semibold text-amber-900">{queueCopy.unscoped}</p>}
      {message && <p role="status" className="text-sm font-semibold text-emerald-800">{message}</p>}
      {queued && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="status"><span>{queuedStatusText}</span><button type="button" disabled={checkingStatus} onClick={() => void checkTranslationStatus()} className="font-bold underline disabled:opacity-50">{checkingStatus ? queueCopy.checkingStatus : queueCopy.checkStatus}</button></div>}
      <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">{pageCopy.updatingProtected}</p>
      {quota && <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"><div className="text-sm text-slate-800"><p><strong>{quotaDisplay}</strong></p><p className="mt-1 text-slate-600">{renewText}</p>{credits && <p className="mt-1 text-xs text-slate-600">{queueCopy.initialUsage.replace('{credits}', String(credits.initial_used))} · {queueCopy.editingUsage.replace('{credits}', String(credits.incremental_used))}</p>}{credits?.available === 0 && <p className="mt-1 text-sm font-semibold text-amber-900">Automatic generation has no monthly credits remaining. You can still enter and save translations manually.</p>}</div><button type="button" disabled={updateDisabled || dirty || Boolean(edit)} aria-describedby={updateDisabledReason ? 'translation-update-disabled' : undefined} onClick={() => { const failedFields = enabled.flatMap(language => status?.languages.find(row => row.language === language)?.fields || []).filter(field => field.status === 'failed'); if (confirmFailedRetry(failedFields)) void mutate(updateAction, updateLanguage); }} className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{queued ? queueCopy.queuedLabel : busy || running ? languageCopy.translating : queueScopeMissing ? copy.retry : canRetry ? refreshLabels.retry : refreshLabels.update}</button>{updateDisabledReason && <p id="translation-update-disabled" className="basis-full text-xs leading-5 text-slate-600">{updateDisabledReason}</p>}</div>}
      <section aria-label="Microsite languages" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-lg font-black text-slate-900">{languageCopy.title}</h2><p className="text-sm font-semibold text-slate-600">{enabled.length} / {status?.site_languages?.limit || 3}</p></div>
        {enabled.map(language => {
          const row = rows.find(item => item.language === language);
          const fields = row?.fields || [];
          const progress = translationProgress(fields);
          const missing = progress.missing;
          const failed = progress.failed;
          const stale = progress.outdated;
          const edited = fields.filter(field => field.status === 'owner-edited' && field.value.trim()).length;
          const completed = progress.completed;
          const total = progress.total;
          const remaining = Math.max(0, total - completed);
          const actionState = translationActionState(fields, selectedFailedFields[language] || [],
            status?.generation_enabled === true, quota?.remaining ?? null);
          const { incompleteKeys, failedKeys, selectedFailures, batchKeys, batchTotal } = actionState;
          const batchAction: TranslationAction = status?.site_languages?.locked
            ? 'generate_missing' : selectedFailures.length ? 'retry' : 'translate';
          const batchLabel = selectedFailures.length
            ? `${copy.generateMissing} · ${retryFailedTranslationLabel(uiLang)} (${selectedFailures.length})`
            : copy.generateMissing;
          const generationQuotaExhausted = Boolean(quota && quota.remaining <= 0);
          const bulkGenerationDisabledId = `translation-bulk-generation-disabled-${language}`;
          const isPrimary = language === primaryLanguage;
          const isRunning = languageRunning(language);
          const translationPending = !isPrimary && ['pending', 'running'].includes(status?.status || '')
            && (status?.active_targets || []).includes(language);
          const generationReason = !status?.generation_enabled ? progressCopy.generationDisabled
            : generationQuotaExhausted ? progressCopy.quotaExhausted : '';
          const batchExplanation = generationReason || (!incompleteKeys.length ? progressCopy.noIncompleteFields : '');
          const retryExplanation = generationReason || (failedKeys.length ? progressCopy.retryFailedExplanation : progressCopy.noFailedFields);
          const languageState = ownerContentTranslationStatus(language, primaryLanguage, fields,
            statusUnavailable ? 'unavailable' : isRunning ? 'running' : status?.status || 'done', !statusUnavailable);
          const languageStateLabel = languageState === 'primary' ? pageCopy.primaryStatus
            : languageState === 'sourceLanguageConflict' ? conflictCopy.confirm
              : languageState === 'queued' ? queueCopy.queuedLabel
              : languageState === 'updating' ? queueCopy.processing
                : languageState === 'creditsExhausted' ? queueCopy.creditsExhausted
                : languageState === 'temporarilyUnavailable' ? queueCopy.temporarilyUnavailable
                  : languageState === 'failed' || languageState === 'needsUpdating' ? queueCopy.needsAttention : queueCopy.updated;
          const languageStateClass = languageState === 'updating' ? 'bg-blue-50 text-blue-800'
            : languageState === 'temporarilyUnavailable' || languageState === 'failed' ? 'bg-red-50 text-red-800'
              : languageState === 'complete' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900';
          return <article key={language} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <h3 className="flex min-w-0 items-center gap-2 font-bold text-slate-900"><LanguageFlag code={language} /><span className="break-words">{languageName(language)}</span>{isPrimary && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900">{pageCopy.primaryStatus}</span>}</h3>
                {!isPrimary && <span className={`inline-flex min-h-8 max-w-full items-center rounded-lg px-2.5 py-1 text-sm font-bold ${languageStateClass}`} role="status">{languageStateLabel}</span>}
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                {!isPrimary && <button type="button" disabled={dirty || busy || translationPending || Boolean(actionState.batchDisabledReason)} aria-describedby={batchExplanation ? `${bulkGenerationDisabledId}-${language}-generate` : undefined} onClick={() => { if (!batchKeys.length || !confirmFailedRetry(fields.filter(field => batchKeys.includes(field.key)))) return; setTarget(language); setReviewOpen(true); pendingGenerationFields.current = batchKeys; void mutate(batchAction, language, undefined, batchKeys); }} className="min-h-10 max-w-full rounded-lg bg-blue-700 px-3 py-2 text-left text-sm font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{translationPending ? copy.generatingMissing : batchLabel}{batchTotal > 100 ? ` (100/${batchTotal})` : ''}</button>}
                {!isPrimary && <button type="button" disabled={dirty || busy || translationPending || Boolean(actionState.retryDisabledReason)} aria-describedby={`${bulkGenerationDisabledId}-${language}-retry`} onClick={() => { if (!failedKeys.length || !confirmFailedRetry(fields.filter(field => failedKeys.includes(field.key)))) return; setTarget(language); setReviewOpen(true); const keys = failedKeys.slice(0, 100); pendingGenerationFields.current = keys; void mutate(status?.site_languages?.locked ? 'generate_missing' : 'retry', language, undefined, keys); }} className="min-h-10 max-w-full rounded-lg border border-blue-700 px-3 py-2 text-left text-sm font-bold text-blue-800 disabled:opacity-50">{retryFailedTranslationLabel(uiLang)}</button>}
                {!isPrimary && batchExplanation && <p id={`${bulkGenerationDisabledId}-${language}-generate`} className="basis-full text-xs leading-5 text-slate-600">{batchExplanation}</p>}{!isPrimary && retryExplanation && <p id={`${bulkGenerationDisabledId}-${language}-retry`} className="basis-full text-xs leading-5 text-slate-600">{retryExplanation}</p>}
                {!isPrimary && <button type="button" onClick={() => { setTarget(language); setReviewOpen(true); }} className="min-h-10 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-left text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{copy.review}</button>}
                {!isPrimary && enabled.length <= (status?.site_languages?.limit || 3) && status?.site_languages?.locked && <button type="button" disabled={dirty || busy || !replacement?.eligible} onClick={() => { setReplacementSource(language); setReplacementTarget(''); setReplacementOpen(true); }} className="min-h-10 max-w-full rounded-lg border border-blue-700 px-3 py-2 text-left text-sm font-bold text-blue-800 disabled:opacity-50">{languageCopy.change}</button>}
                {!isPrimary && <button type="button" disabled={dirty || busy} onClick={() => void mutate('disable', language)} className="min-h-10 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-left text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50">{pageCopy.hide}</button>}
              </div>
            </div>
            {!isPrimary && <div className="mt-3 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{missing > 0 && <span>{languageFieldCount(uiLang, 'missing', missing)}</span>}{stale > 0 && <span>{languageFieldCount(uiLang, 'stale', stale)}</span>}{edited > 0 && <span>{languageFieldCount(uiLang, 'edited', edited)}</span>}{!fields.length && <span>{pageCopy.noFields}</span>}{status?.site_languages?.locked && replacement && <span>{replacement.eligible ? languageCopy.eligible : languageCopy.nextChange.replace('{date}', replacementDate)} · {languageCopy.changeCount.replace('{count}', String(replacement.remaining))}</span>}</div>}
            {!isPrimary && total > 0 && <div className="mt-3 w-full min-w-0" aria-label={translationCompletionLabel(uiLang, completed, total)}><div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-slate-700"><span>{translationCompletionLabel(uiLang, completed, total)} · {progress.percent}%</span><span>{remaining} {progressCopy.missing.toLowerCase()}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`${progress.percent}%`}><div className="h-full rounded-full bg-emerald-600 transition-[width]" style={{ width: `${progress.percent}%` }} /></div><p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">{missing > 0 && <span>{missing} {progressCopy.missing.toLowerCase()}</span>}{stale > 0 && <span>{stale} {progressCopy.outdatedCount}</span>}{failed > 0 && <span>{failed} {progressCopy.failedCount}</span>}{progress.originalPreserved > 0 && <span>{progress.originalPreserved} {originalPreservedLabel(uiLang).toLowerCase()}</span>}{progress.translatedWords > 0 && <span>{progress.translatedWords} {progressCopy.words}</span>}</p>{batchTotal > 100 && <p className="mt-1 text-xs text-slate-600">{progressCopy.batchLimit}</p>}</div>}
          </article>;
        })}
        {hiddenRows.map(row => <article key={row.language} className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="flex items-center gap-2 font-bold text-slate-800"><LanguageFlag code={row.language} />{languageName(row.language)}</h3><p className="mt-1 text-sm text-slate-600">{pageCopy.hidden}</p></div><button type="button" disabled={dirty || busy || enabled.length >= (status?.site_languages?.limit || 3)} onClick={() => void mutate('enable', row.language)} className="min-h-10 rounded-lg border border-blue-700 px-3 py-2 text-sm font-bold text-blue-800 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50">{pageCopy.restore}</button></article>)}
      </section>
      {replacementOpen && replacement && replacementSource && enabled.includes(replacementSource) && <section className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4" aria-label={languageCopy.change}>
        <p className="font-bold text-slate-900">{languageCopy.source}: {languageName(primaryLanguage)} · {languageName(replacementSource)}</p>
        <label className="block text-sm font-semibold text-slate-900">{languageCopy.change}<select aria-label={languageCopy.change} value={replacementTarget} onChange={event => setReplacementTarget(event.target.value)} className="mt-2 block min-h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white p-2">
          <option value="">{pageCopy.choose}</option>{V1_PUBLIC_LANGUAGES.filter(language => language !== primaryLanguage && !enabled.includes(language)).map(language => <option key={language} value={language}>{languageName(language)}</option>)}
        </select></label>
        <p className="text-sm text-slate-700">{replacement.eligible ? languageCopy.eligible : languageCopy.nextChange.replace('{date}', replacementDate)} {languageCopy.creditInfo}</p>
        <p className="text-sm text-slate-700">{languageCopy.changeCount.replace('{count}', String(replacement.remaining))}</p>
        <button type="button" disabled={!replacementTarget || dirty || busy || !replacement.eligible} onClick={() => {
          const prompt = languageCopy.replaceConfirm.replace('{current}', languageName(replacementSource)).replace('{next}', languageName(replacementTarget));
          if (window.confirm(prompt)) { void mutate('replace_language', replacementTarget, replacementSource); setReplacementOpen(false); }
        }} className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-50">{languageCopy.change}</button>
      </section>}
      <section className="rounded-xl border border-slate-200 bg-white p-4"><label className="block text-sm font-bold text-slate-900">{pageCopy.add}<select aria-label={pageCopy.add} defaultValue="" disabled={!sourceReady || dirty || busy || enabled.length >= (status?.site_languages?.limit || 3)} onChange={event => { const language = event.target.value; if (language && window.confirm(languageCopy.confirm.replace('{language}', languageName(language)))) void mutate('enable', language); event.target.value = ''; }} className="mt-2 block min-h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><option value="">{pageCopy.choose}</option>{availableLanguages.map(language => <option key={language} value={language}>{languageName(language)}{language === status?.site_languages?.suggested_secondary ? ' (suggested)' : ''}</option>)}</select></label><p className="mt-2 text-sm text-slate-600">{pageCopy.limit.replace('{limit}', String(status?.site_languages?.limit || 3))}</p>{!sourceReady && <p className="mt-1 text-sm text-amber-800">{languageCopy.chooseSource}</p>}</section>
      <details open={reviewOpen && Boolean(selectedRow)} className="rounded-xl border border-blue-200 bg-blue-50/40 p-4" onToggle={event => setReviewOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer font-bold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{copy.review}{selectedRow ? ` · ${languageName(selectedRow.language)}` : ''}</summary>
        {selectedRow && <div className="mt-4 space-y-4"><label className="block text-sm font-bold text-slate-900">{copy.target}<select value={selectedRow.language} disabled={Boolean(edit)} onChange={event => setTarget(event.target.value)} className="mt-1 block min-h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white p-2">{rows.filter(row => enabled.includes(row.language) && row.language !== primaryLanguage).map(row => <option key={row.language} value={row.language}>{languageName(row.language)}</option>)}</select></label>{(() => { const progress = translationProgress(selectedRow.fields); return progress.total > 0 ? <div className="rounded-lg border border-blue-200 bg-white p-3" aria-label={`${languageName(selectedRow.language)} translation progress`}><div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold"><span>{translationCompletionLabel(uiLang, progress.completed, progress.total)}</span><span>{progress.percent}%</span></div><progress className="mt-2 h-2 w-full accent-emerald-600" max={100} value={progress.percent} aria-label={`${languageName(selectedRow.language)} translation completion`} /><p className="mt-1 text-xs text-slate-700">{progress.translated} {progressCopy.translated} · {progress.originalPreserved} {originalPreservedLabel(uiLang).toLowerCase()} · {progress.missing} {progressCopy.missing.toLowerCase()} · {progress.outdated} {progressCopy.outdatedCount}{progress.failed ? ` · ${progress.failed} ${progressCopy.failedCount}` : ''}</p></div> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{progressCopy.noSource}</p>; })()}{translationPage?.sections.map(section => {
          const key = sectionKey(section);
          const sectionProgress = translationProgress(section.fields);
          const counts = {
            missing: sectionProgress.missing,
            stale: sectionProgress.outdated,
            edited: section.fields.filter(field => field.status === 'owner-edited' && field.value.trim()).length,
          };
          const expanded = openTranslationSections.has(key);
          const summaryCounts = [translationCompletionLabel(uiLang, sectionProgress.completed, sectionProgress.total) + ` · ${sectionProgress.percent}%`, sectionProgress.originalPreserved && `${sectionProgress.originalPreserved} ${originalPreservedLabel(uiLang).toLowerCase()}`, counts.missing && languageFieldCount(uiLang, 'missing', counts.missing), counts.stale && `${counts.stale} ${progressCopy.outdatedCount}`, counts.edited && languageFieldCount(uiLang, 'edited', counts.edited), sectionProgress.translatedWords > 0 && `${sectionProgress.translatedWords} ${progressCopy.words}`].filter(Boolean).join(' · ');
          return <details key={key} open={expanded} aria-label={`Translation section: ${section.label}`} className="rounded-lg border border-slate-200 bg-white">
            <summary onClick={event => { event.preventDefault(); setOpenTranslationSections(previous => { const next = new Set(previous); if (expanded) next.delete(key); else next.add(key); return next; }); }} className="flex min-h-12 cursor-pointer flex-wrap items-center justify-between gap-2 p-3 font-black text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><span>{section.label}</span>{summaryCounts && <span className="text-xs font-semibold text-slate-600">{summaryCounts}</span>}</summary>
            <div className="space-y-3 border-t border-slate-100 p-3">
              {section.id === 'videos' && <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                <p className="text-sm text-slate-700">{titleProtectionCopy.help}</p>
                {section.fields.some(field => videoTranslationField(field.key)?.field === 'body' && field.status === 'missing') && <button type="button" disabled={dirty || busy || Boolean(edit) || selectedTranslationPending || !status?.generation_enabled || generationQuotaExhausted} onClick={() => {
                  const keys = section.fields.filter(field => videoTranslationField(field.key)?.field === 'body' && field.status === 'missing').map(field => field.key);
                  pendingGenerationFields.current = keys;
                  void mutate('generate_missing', selectedRow.language, undefined, keys);
                }} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{videoCopy.translateMissing}</button>}
              </div>}
              {section.fields.map(field => {
          const active = edit?.language === selectedRow.language && edit.key === field.key;
          const fieldQueued = field.queue_status === 'queued' || (pendingGenerationDisplay.language === selectedRow.language
            && pendingGenerationDisplay.fields.includes(field.key) && (busy || selectedTranslationPending && status?.status === 'pending'));
          const fieldGenerating = field.queue_status === 'generating' || (pendingGenerationDisplay.language === selectedRow.language
            && pendingGenerationDisplay.fields.includes(field.key) && selectedTranslationPending && status?.status === 'running');
          const displayStatus = fieldQueued ? queueCopy.queuedLabel : fieldGenerating ? progressCopy.generating : fieldStatusLabel(field);
          const videoField = videoTranslationField(field.key);
          const fieldLabel = section.id === 'videos' && videoField
            ? videoField.field === 'title' ? videoCopy.fieldTitle : videoCopy.fieldDescription
            : copy.translated;
          const canTranslateField = field.source.trim().length > 0 && ['missing', 'stale'].includes(field.status)
            && !(field.status === 'stale' && field.owner_edited);
          const canRetryField = field.status === 'failed' && field.source.trim().length > 0;
          const canRegenerateField = field.status === 'generated' && field.source.trim().length > 0;
          const generationAvailable = status?.generation_enabled === true;
          const generationEligible = canTranslateField || canRetryField || canRegenerateField;
          const disabledReasonId = `translation-generation-disabled-${field.fieldId.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
          return <div key={field.fieldId} className="rounded-lg border border-slate-200 bg-white p-3" aria-busy={fieldGenerating}><p className="flex items-center gap-2 text-xs font-bold text-slate-700">{fieldGenerating && <span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-700 border-r-transparent" />}{displayStatus}</p><p className="mt-1 text-xs text-slate-500">{progressCopy.originalWords.replace('{count}', String(translationWordCount(field.source)))} · {progressCopy.translationWords.replace('{count}', String(translationWordCount(field.value || '')))}</p><p className="mt-2 text-xs font-semibold text-slate-500">{section.id === 'videos' ? fieldLabel : ''}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700" lang={status?.source_language || undefined}><span className="font-bold">{copy.original}: </span>{field.source}</p>{section.id === 'videos' && videoField?.field === 'title' && <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" checked={field.keep_original !== false} disabled={dirty || busy || selectedTranslationPending || Boolean(edit)} onChange={event => void mutate('keep_original', selectedRow.language, undefined, undefined, { key: field.key, keep_original: event.target.checked })} />{titleProtectionCopy.keepOriginal}</label>}<label className="mt-3 block text-sm font-semibold text-slate-800">{fieldLabel} · {languageName(selectedRow.language)}<textarea aria-label={`${fieldLabel}: ${field.source.slice(0, 80)}`} className="mt-1 block min-h-24 w-full rounded-lg border border-slate-300 p-3 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" lang={selectedRow.language} maxLength={10000} disabled={dirty || busy || Boolean(edit && !active)} value={active ? edit.value : field.value || (field.status === 'original-preserved' ? field.source : '')} onChange={event => { setEdit({ language: selectedRow.language, key: field.fieldId, value: event.target.value, revision: active ? edit.revision : status?.revision || '' }); setOpenTranslationSections(previous => new Set(previous).add(key)); }} /></label>{active && <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={dirty || busy || edit.revision !== status?.revision} onClick={() => void mutate('edit')} className="min-h-10 rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{copy.save}</button><button type="button" disabled={busy} onClick={() => setEdit(null)} className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">{copy.cancel}</button></div>}{canRetryField && <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" checked={(selectedFailedFields[selectedRow.language] || []).includes(field.key)} disabled={busy || dirty || selectedTranslationPending} onChange={() => toggleFailedFieldSelection(selectedRow.language, field.key)} />{retryFailedTranslationLabel(uiLang)}</label>}{generationEligible && <div className="mt-2 flex flex-col items-start gap-1"><button type="button" disabled={!generationAvailable || dirty || busy || Boolean(edit) || selectedTranslationPending || generationQuotaExhausted} aria-describedby={!generationAvailable || generationQuotaExhausted ? disabledReasonId : undefined} onClick={() => { const action: TranslationAction = canRetryField ? status?.site_languages?.locked ? 'generate_missing' : 'retry' : canRegenerateField ? 'regenerate' : status?.site_languages?.locked ? 'generate_missing' : 'translate'; if (action === 'regenerate' ? window.confirm(progressCopy.confirmRegenerate) : canRetryField ? confirmFailedRetry([field]) : true) void mutate(action, selectedRow.language, undefined, [field.key]); }} className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-blue-700 px-3 py-2 text-left text-sm font-bold text-blue-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-500">{fieldQueued ? queueCopy.queuedLabel : fieldGenerating ? <><span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-700 border-r-transparent" />{progressCopy.generating}</> : canRetryField ? progressCopy.retry : canRegenerateField || field.status === 'stale' ? progressCopy.regenerate : progressCopy.generate}</button>{(!generationAvailable || generationQuotaExhausted) && <p id={disabledReasonId} className="max-w-prose text-xs leading-5 text-slate-600">{!generationAvailable ? progressCopy.generationDisabled : progressCopy.quotaExhausted}</p>}</div>}{canRetryField && generationAvailable && !generationQuotaExhausted && <p className="mt-2 max-w-prose text-xs leading-5 text-slate-600">{progressCopy.retryFailedExplanation}</p>}</div>;
        })}</div></details>;
        })}</div>}
      </details>
    </div>;
  }
  return <section className="space-y-3">
    {status?.site_languages?.locked
      ? <p className="text-sm font-semibold">{copy.source}: {languageName(status.site_languages.primary)}</p>
      : <label className="block text-sm font-semibold">{copy.source}
        <select className="ml-3 rounded border border-slate-300 bg-white p-2 text-slate-900" value={sourceLanguage || 'auto'} onChange={event => { const next = event.target.value; if (next !== (sourceLanguage || 'auto') && window.confirm(copy.confirm)) void Promise.resolve(onSourceChange(next, status?.revision || "")).then(() => setRefresh(value => value + 1)).catch(reason => setError(reason instanceof Error ? reason.message : copy.error)); }}>
          <option value="auto">{copy.automatic}</option>
          {V1_PUBLIC_LANGUAGES.map(language => <option key={language} value={language}>{languageName(language)}</option>)}
        </select>
      </label>}
    <p className="text-sm text-slate-600">{copy.helper}</p>
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900" aria-label="MicroSite and website languages">
      <p className="font-semibold">{languageCopy.title} · {enabled.length} / {status?.site_languages?.limit || 3}</p>
      <p className="mt-1 text-xs text-slate-600">{languageCopy.source}: {languageName(status?.site_languages?.primary || status?.source_language || 'en')}. {languageCopy.original}</p>
      <div className="mt-2 flex flex-wrap gap-2">{enabled.map(language => <span key={language} className="inline-flex items-center gap-2 rounded border border-slate-300 px-2 py-1">
        {languageName(language)}{language !== status?.site_languages?.primary && <><span className="text-xs text-slate-600">{attention(language) ? `${attention(language)} ${languageCopy.attention}` : languageCopy.complete}</span><button type="button" aria-label={languageCopy.disable.replace('{language}', languageName(language))} disabled={dirty || busy} onClick={() => void mutate('disable', language)} className="rounded px-1 font-bold hover:bg-slate-100 focus-visible:outline">×</button></>}
      </span>)}</div>
      {available.length > 0 && <label className="mt-3 block text-xs font-semibold">{languageCopy.add}
        <select className="mt-1 block w-full max-w-xs rounded border border-slate-300 bg-white p-2" defaultValue="" disabled={!sourceReady || dirty || busy || enabled.length >= (status?.site_languages?.limit || 3)} onChange={(event) => { if (event.target.value && window.confirm(languageCopy.confirm.replace('{language}', languageName(event.target.value)))) void mutate('enable', event.target.value); event.target.value = ''; }}>
          <option value="">{languageCopy.choose}</option>{available.map(language => <option key={language} value={language}>{languageName(language)}{language === status?.site_languages?.suggested_secondary ? ' (suggested)' : ''}</option>)}
        </select>
      </label>}
      {!sourceReady && <p className="mt-1 text-xs text-slate-600">{languageCopy.chooseSource}</p>}
      {queued && <div className="mt-2 flex flex-wrap items-center gap-3 text-amber-900" role="status"><span>{queuedStatusText}</span><button type="button" disabled={checkingStatus} onClick={() => void checkTranslationStatus()} className="font-bold underline disabled:opacity-50">{checkingStatus ? queueCopy.checkingStatus : queueCopy.checkStatus}</button></div>}
      {running && <p role="status" className="mt-2 text-blue-800">{queueCopy.processing}</p>}
      {statusUnavailable && <p role="status" className="mt-2 text-red-800">{queueCopy.temporarilyUnavailable}</p>}
    </div>
      {quota && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm"><div><p><strong>{quotaDisplay}</strong></p><p className="mt-1 text-slate-600">{renewText}</p>{credits && <p className="mt-1 text-xs text-slate-600">{queueCopy.initialUsage.replace('{credits}', String(credits.initial_used))} · {queueCopy.editingUsage.replace('{credits}', String(credits.incremental_used))}</p>}</div><button type="button" disabled={updateDisabled || dirty || Boolean(edit)} aria-describedby={updateDisabledReason ? 'translation-update-disabled' : undefined} onClick={() => { const failedFields = enabled.flatMap(language => status?.languages.find(row => row.language === language)?.fields || []).filter(field => field.status === 'failed'); if (confirmFailedRetry(failedFields)) void mutate(updateAction, updateLanguage); }} className="rounded bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50">{queued ? queueCopy.queuedLabel : busy || running ? languageCopy.translating : queueScopeMissing ? copy.retry : canRetry ? refreshLabels.retry : refreshLabels.update}</button>{updateDisabledReason && <p id="translation-update-disabled" className="basis-full text-xs leading-5 text-slate-600">{updateDisabledReason}</p>}</div>}
    {sourceConflictPanel}
    <details className="ge-translation-bar" aria-label={copy.translations}>
      <summary><strong>{copy.translations}</strong><span className="ge-translation-summary-state" role="status">{statusUnavailable ? queueCopy.temporarilyUnavailable : status ? overviewLabel : copy.loading}</span></summary>
      <div className="ge-translation-details" aria-busy={busy || running}>
        <p>{copy.source}: {status?.source_language ? languageName(status.source_language) : copy.unresolved}</p>
        {dirty && <p className="ge-translation-status">{copy.dirty}</p>}
        {error && <p role="alert">{error}</p>}
        {status?.error && <p role="alert">{providerError || (status.error === 'TranslationRetryRequired' ? `${copy.failed}. ${copy.retry}` : status.error === 'SourceChanged' ? copy.conflict : copy.error)}</p>}
        {message && <p role="status">{message}</p>}
        <div className="ge-translation-languages">{visibleRows.map(row => { const progress = translationProgress(row.fields); return <span key={row.language}>{languageName(row.language)} · {progress.completed}/{progress.total} · {progress.percent}% · {progress.originalPreserved} {originalPreservedLabel(uiLang).toLowerCase()} · {progress.missing} {progressCopy.missing.toLowerCase()} · {progress.outdated} {progressCopy.outdatedCount}</span>; })}</div>
        <div className="ge-translation-actions">
          <button type="button" disabled={busy} onClick={() => { setError(''); setRefresh(value => value + 1); }}>Reload translation status</button>
        </div>
        {!!visibleRows.length && <details className="mt-3">
          <summary>{copy.review}</summary>
          <label className="mt-3 block">{copy.target} <select className="rounded border bg-white p-2" value={selected?.language || ''} disabled={Boolean(edit)} onChange={event => setTarget(event.target.value)}>{visibleRows.map(row => <option key={row.language} value={row.language}>{languageName(row.language)}</option>)}</select></label>
          {selected?.fields.map(field => {
            const active = edit?.language === selected.language && edit.key === field.key;
            return <div className="mt-3 rounded border border-slate-300 bg-white p-3" key={field.key}>
              <p className="text-xs font-semibold">{fieldStatusLabel(field)}</p>
              <p className="text-xs text-slate-500">{progressCopy.originalWords.replace('{count}', String(translationWordCount(field.source)))} · {progressCopy.translationWords.replace('{count}', String(translationWordCount(field.value || '')))}</p>
              <p className="mt-1 whitespace-pre-wrap" lang={status?.source_language || undefined}><span className="font-semibold">{copy.original}: </span>{field.source}</p>
              <label className="mt-2 block">{copy.translated} · {languageName(selected.language)}
                <textarea className="mt-1 block w-full rounded border border-slate-300 p-2" lang={selected.language} rows={3} maxLength={10000} disabled={dirty || busy || Boolean(edit && !active)} value={active ? edit.value : field.value || ''} onChange={event => setEdit({ language: selected.language, key: field.key, value: event.target.value, revision: active ? edit.revision : status?.revision || '' })} />
              </label>
              {status?.generation_enabled && field.source.trim().length > 0 && ['missing', 'stale', 'failed'].includes(field.status) && <button type="button" disabled={dirty || busy || Boolean(edit) || generationQuotaExhausted} onClick={() => { if (field.status !== 'failed' || confirmFailedRetry([field])) void mutate(field.status === 'failed' ? 'retry' : field.status === 'missing' && status?.site_languages?.locked ? 'generate_missing' : 'translate', selected.language, undefined, [field.key]); }} className="mt-2 min-h-10 rounded-lg border border-blue-700 px-3 py-2 text-sm font-bold text-blue-800 disabled:opacity-50">{field.status === 'failed' ? progressCopy.retry : field.status === 'stale' ? progressCopy.regenerate : progressCopy.generate}</button>}
              {active && <div className="ge-translation-actions"><button type="button" disabled={dirty || busy || edit.revision !== status?.revision} onClick={() => void mutate('edit')}>{copy.save}</button><button type="button" aria-label={copy.cancel} disabled={busy} onClick={() => setEdit(null)}>×</button>{edit.revision !== status?.revision && <><p role="alert">{copy.conflict}</p><button type="button" disabled={busy} onClick={() => setEdit({ ...edit, revision: status?.revision || '' })}>{copy.review}</button></>}</div>}
            </div>;
          })}
        </details>}
      </div>
    </details>
  </section>;
}
