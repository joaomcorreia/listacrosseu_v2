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
  en: { current: 'Current', translatedState: 'Translated', generating: 'Generating', failedState: 'Failed', outdated: 'Outdated', generate: 'Generate Translation', regenerate: 'Regenerate', retry: 'Retry', confirmRegenerate: 'Replace this generated translation with a new result?', generationDisabled: 'Automatic translation generation is currently disabled. You can enter and save a translation manually.', manual: 'edited by you', manualBlank: 'manually cleared', translated: 'translated fields', progress: '{translated} of {total} fields translated', originalWords: 'Original: {count} words', translationWords: 'Translation: {count} words', words: 'words', missing: 'Missing', outdatedCount: 'outdated', failedCount: 'failed', noSource: 'No source text is available to translate.', batchLimit: 'Generate the next 100 missing fields at a time.' },
  nl: { current: 'Actueel', translatedState: 'Vertaald', generating: 'Wordt gegenereerd', failedState: 'Mislukt', outdated: 'Verouderd', generate: 'Vertaling genereren', regenerate: 'Opnieuw genereren', retry: 'Opnieuw proberen', confirmRegenerate: 'Deze gegenereerde vertaling vervangen door een nieuw resultaat?', generationDisabled: 'Automatische vertaling is momenteel uitgeschakeld. U kunt handmatig een vertaling invoeren en opslaan.', manual: 'door u bewerkt', manualBlank: 'handmatig leeggemaakt', translated: 'vertaalde velden', progress: '{translated} van {total} velden vertaald', originalWords: 'Origineel: {count} woorden', translationWords: 'Vertaling: {count} woorden', words: 'woorden', missing: 'Ontbreekt', outdatedCount: 'verouderd', failedCount: 'mislukt', noSource: 'Er is geen brontekst om te vertalen.', batchLimit: 'Genereer telkens de volgende 100 ontbrekende velden.' },
  pt: { current: 'Atualizada', translatedState: 'Traduzida', generating: 'A gerar', failedState: 'Falhou', outdated: 'Desatualizada', generate: 'Gerar tradução', regenerate: 'Regenerar', retry: 'Tentar novamente', confirmRegenerate: 'Substituir esta tradução gerada por um novo resultado?', generationDisabled: 'A geração automática de traduções está desativada. Pode introduzir e guardar uma tradução manualmente.', manual: 'editada por si', manualBlank: 'apagada manualmente', translated: 'campos traduzidos', progress: '{translated} de {total} campos traduzidos', originalWords: 'Original: {count} palavras', translationWords: 'Tradução: {count} palavras', words: 'palavras', missing: 'Em falta', outdatedCount: 'desatualizadas', failedCount: 'falhadas', noSource: 'Não existe texto de origem para traduzir.', batchLimit: 'Gere os próximos 100 campos em falta de cada vez.' },
  fr: { current: 'À jour', translatedState: 'Traduit', generating: 'Génération', failedState: 'Échec', outdated: 'Obsolète', generate: 'Générer la traduction', regenerate: 'Régénérer', retry: 'Réessayer', confirmRegenerate: 'Remplacer cette traduction générée par un nouveau résultat ?', generationDisabled: 'La génération automatique de traductions est désactivée. Vous pouvez saisir et enregistrer une traduction manuellement.', manual: 'modifié par vous', manualBlank: 'effacé manuellement', translated: 'champs traduits', progress: '{translated} sur {total} champs traduits', originalWords: 'Original : {count} mots', translationWords: 'Traduction : {count} mots', words: 'mots', missing: 'Manquant', outdatedCount: 'obsolètes', failedCount: 'échoués', noSource: 'Aucun texte source à traduire.', batchLimit: 'Générez les 100 prochains champs manquants à la fois.' },
  de: { current: 'Aktuell', translatedState: 'Übersetzt', generating: 'Wird generiert', failedState: 'Fehlgeschlagen', outdated: 'Veraltet', generate: 'Übersetzung generieren', regenerate: 'Neu generieren', retry: 'Erneut versuchen', confirmRegenerate: 'Diese generierte Übersetzung durch ein neues Ergebnis ersetzen?', generationDisabled: 'Die automatische Übersetzungserstellung ist deaktiviert. Sie können eine Übersetzung manuell eingeben und speichern.', manual: 'von Ihnen bearbeitet', manualBlank: 'manuell geleert', translated: 'übersetzte Felder', progress: '{translated} von {total} Feldern übersetzt', originalWords: 'Original: {count} Wörter', translationWords: 'Übersetzung: {count} Wörter', words: 'Wörter', missing: 'Fehlt', outdatedCount: 'veraltet', failedCount: 'fehlgeschlagen', noSource: 'Kein Ausgangstext zum Übersetzen vorhanden.', batchLimit: 'Generieren Sie jeweils die nächsten 100 fehlenden Felder.' },
  es: { current: 'Actualizada', translatedState: 'Traducida', generating: 'Generando', failedState: 'Falló', outdated: 'Desactualizada', generate: 'Generar traducción', regenerate: 'Regenerar', retry: 'Reintentar', confirmRegenerate: '¿Sustituir esta traducción generada por un resultado nuevo?', generationDisabled: 'La generación automática de traducciones está desactivada. Puede introducir y guardar una traducción manualmente.', manual: 'editado por usted', manualBlank: 'borrado manualmente', translated: 'campos traducidos', progress: '{translated} de {total} campos traducidos', originalWords: 'Original: {count} palabras', translationWords: 'Traducción: {count} palabras', words: 'palabras', missing: 'Falta', outdatedCount: 'desactualizadas', failedCount: 'fallidas', noSource: 'No hay texto de origen para traducir.', batchLimit: 'Genere los siguientes 100 campos pendientes cada vez.' },
} as const;

export type TranslationProgressLabels = { [Key in keyof (typeof labels)['en']]: string };
export function translationProgressLabels(language: string): TranslationProgressLabels {
  return labels[language as keyof typeof labels] || labels.en;
}

export function progressLabel(template: string, values: Record<string, number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? 0));
}
