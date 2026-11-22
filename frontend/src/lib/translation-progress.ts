export type TranslationProgressField = {
  source: string;
  value: string;
  status: string;
};

export type TranslationProgress = {
  total: number;
  translated: number;
  missing: number;
  outdated: number;
  failed: number;
  translatedWords: number;
  percent: number;
};

export function translationWordCount(text: string): number {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu)].length;
}

export function translationProgress(fields: TranslationProgressField[]): TranslationProgress {
  const eligible = fields.filter((field) => typeof field.source === 'string' && field.source.trim().length > 0);
  const translated = eligible.filter((field) =>
    ['generated', 'owner-edited'].includes(field.status) && field.value.trim().length > 0,
  );
  const missing = eligible.filter((field) =>
    ['missing', 'failed'].includes(field.status) || !field.value.trim(),
  );
  const outdated = eligible.filter((field) => field.status === 'stale' && field.value.trim().length > 0);
  const failed = eligible.filter((field) => field.status === 'failed').length;
  const translatedWords = translated.reduce((count, field) => count + translationWordCount(field.value || ''), 0);
  return {
    total: eligible.length,
    translated: translated.length,
    missing: missing.length,
    outdated: outdated.length,
    failed,
    translatedWords,
    percent: eligible.length ? Math.round((translated.length / eligible.length) * 100) : 0,
  };
}

const labels = {
  en: { current: 'Current', outdated: 'Outdated', generate: 'Generate', regenerate: 'Regenerate', retry: 'Retry', manual: 'edited by you', manualBlank: 'manually cleared', translated: 'translated fields', progress: '{translated} of {total} fields translated', originalWords: 'Original: {count} words', translationWords: 'Translation: {count} words', words: 'words', missing: 'Missing', outdatedCount: 'outdated', failedCount: 'failed', noSource: 'No source text is available to translate.', batchLimit: 'Generate the next 100 missing fields at a time.' },
  nl: { current: 'Actueel', outdated: 'Verouderd', generate: 'Genereren', regenerate: 'Opnieuw genereren', retry: 'Opnieuw proberen', manual: 'door u bewerkt', manualBlank: 'handmatig leeggemaakt', translated: 'vertaalde velden', progress: '{translated} van {total} velden vertaald', originalWords: 'Origineel: {count} woorden', translationWords: 'Vertaling: {count} woorden', words: 'woorden', missing: 'Ontbreekt', outdatedCount: 'verouderd', failedCount: 'mislukt', noSource: 'Er is geen brontekst om te vertalen.', batchLimit: 'Genereer telkens de volgende 100 ontbrekende velden.' },
  pt: { current: 'Atualizada', outdated: 'Desatualizada', generate: 'Gerar', regenerate: 'Regenerar', retry: 'Tentar novamente', manual: 'editada por si', manualBlank: 'apagada manualmente', translated: 'campos traduzidos', progress: '{translated} de {total} campos traduzidos', originalWords: 'Original: {count} palavras', translationWords: 'Tradução: {count} palavras', words: 'palavras', missing: 'Em falta', outdatedCount: 'desatualizadas', failedCount: 'falhadas', noSource: 'Não existe texto de origem para traduzir.', batchLimit: 'Gere os próximos 100 campos em falta de cada vez.' },
  fr: { current: 'À jour', outdated: 'Obsolète', generate: 'Générer', regenerate: 'Régénérer', retry: 'Réessayer', manual: 'modifié par vous', manualBlank: 'effacé manuellement', translated: 'champs traduits', progress: '{translated} sur {total} champs traduits', originalWords: 'Original : {count} mots', translationWords: 'Traduction : {count} mots', words: 'mots', missing: 'Manquant', outdatedCount: 'obsolètes', failedCount: 'échoués', noSource: 'Aucun texte source à traduire.', batchLimit: 'Générez les 100 prochains champs manquants à la fois.' },
  de: { current: 'Aktuell', outdated: 'Veraltet', generate: 'Generieren', regenerate: 'Neu generieren', retry: 'Erneut versuchen', manual: 'von Ihnen bearbeitet', manualBlank: 'manuell geleert', translated: 'übersetzte Felder', progress: '{translated} von {total} Feldern übersetzt', originalWords: 'Original: {count} Wörter', translationWords: 'Übersetzung: {count} Wörter', words: 'Wörter', missing: 'Fehlt', outdatedCount: 'veraltet', failedCount: 'fehlgeschlagen', noSource: 'Kein Ausgangstext zum Übersetzen vorhanden.', batchLimit: 'Generieren Sie jeweils die nächsten 100 fehlenden Felder.' },
  es: { current: 'Actualizada', outdated: 'Desactualizada', generate: 'Generar', regenerate: 'Regenerar', retry: 'Reintentar', manual: 'editado por usted', manualBlank: 'borrado manualmente', translated: 'campos traducidos', progress: '{translated} de {total} campos traducidos', originalWords: 'Original: {count} palabras', translationWords: 'Traducción: {count} palabras', words: 'palabras', missing: 'Falta', outdatedCount: 'desactualizadas', failedCount: 'fallidas', noSource: 'No hay texto de origen para traducir.', batchLimit: 'Genere los siguientes 100 campos pendientes cada vez.' },
} as const;

export type TranslationProgressLabels = { [Key in keyof (typeof labels)['en']]: string };
export function translationProgressLabels(language: string): TranslationProgressLabels {
  return labels[language as keyof typeof labels] || labels.en;
}

export function progressLabel(template: string, values: Record<string, number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? 0));
}
