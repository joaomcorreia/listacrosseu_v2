export type OwnerTranslationState =
  | 'primary'
  | 'failed'
  | 'queued'
  | 'updating'
  | 'needsUpdating'
  | 'complete'
  | 'creditsExhausted'
  | 'temporarilyUnavailable'
  | 'sourceLanguageConflict';

export function ownerContentTranslationStatus(
  language: string,
  primaryLanguage: string,
  fields: { status: string; retryable?: boolean }[],
  jobStatus: string,
  statusAvailable = true,
): OwnerTranslationState {
  if (language === primaryLanguage) return 'primary';
  if (jobStatus === 'source_language_conflict') return 'sourceLanguageConflict';
  const needsWork = fields.some(field => field.status === 'missing' || field.status === 'stale');
  const hasFailure = fields.some(field => field.status === 'failed');
  if ((needsWork || hasFailure) && jobStatus === 'credits_exhausted') return 'creditsExhausted';
  if ((needsWork || hasFailure) && jobStatus === 'temporarily_unavailable') return 'temporarilyUnavailable';
  if (!statusAvailable && (needsWork || hasFailure)) return 'temporarilyUnavailable';
  if ((needsWork || hasFailure) && jobStatus === 'pending') return 'queued';
  if ((needsWork || hasFailure) && jobStatus === 'running') return 'updating';
  if (fields.some(field => field.status === 'failed' && field.retryable)) return 'temporarilyUnavailable';
  if (fields.some(field => field.status === 'failed')) return 'failed';
  if (!needsWork) return 'complete';
  return 'needsUpdating';
}
