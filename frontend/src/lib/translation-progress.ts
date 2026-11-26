export type TranslationProgressField = {
  source: string;
  value: string;
  status: string;
};

export type TranslationActionField = TranslationProgressField & {
  key: string;
  retryable?: boolean;
  owner_edited?: boolean;
};

export function translationActionState(
  fields: TranslationActionField[],
  selectedFailedKeys: string[],
  generationEnabled: boolean,
  quotaRemaining: number | null,
) {
  const incompleteKeys = fields.filter((field) =>
    field.source.trim() && ['missing', 'stale'].includes(field.status)
    && !(field.status === 'stale' && field.owner_edited),
  ).map((field) => field.key);
  const failedKeys = fields.filter((field) => field.status === 'failed' && field.source.trim()).map((field) => field.key);
  const selectedFailures = selectedFailedKeys.filter((key) => failedKeys.includes(key));
  const combinedKeys = [...new Set([...incompleteKeys, ...selectedFailures])];
  const reason = !generationEnabled ? 'generationDisabled'
    : quotaRemaining !== null && quotaRemaining <= 0 ? 'quotaExhausted' : null;
  return {
    incompleteKeys,
    failedKeys,
    selectedFailures,
    batchKeys: combinedKeys.slice(0, 100),
    batchTotal: combinedKeys.length,
    batchDisabledReason: reason || (!combinedKeys.length ? 'noIncompleteFields' : null),
    retryDisabledReason: reason || (!failedKeys.length ? 'noFailedFields' : null),
    fieldDisabledReason: reason,
  };
}

export type TranslationProgress = {
  total: number;
  translated: number;
  completed: number;
  originalPreserved: number;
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
  const originalPreserved = eligible.filter((field) => field.status === 'original-preserved').length;
  const completed = translated.length + originalPreserved;
  const missing = eligible.filter((field) =>
    ['missing', 'failed'].includes(field.status)
    || field.status !== 'original-preserved' && !field.value.trim(),
  );
  const outdated = eligible.filter((field) => field.status === 'stale' && field.value.trim().length > 0);
  const failed = eligible.filter((field) => field.status === 'failed').length;
  const translatedWords = translated.reduce((count, field) => count + translationWordCount(field.value || ''), 0);
  return {
    total: eligible.length,
    translated: translated.length,
    completed,
    originalPreserved,
    missing: missing.length,
    outdated: outdated.length,
    failed,
    translatedWords,
    percent: eligible.length ? Math.round((completed / eligible.length) * 100) : 0,
  };
}

const originalPreservedLabels: Record<string, string> = {
  en: 'Original text kept', nl: 'Originele tekst behouden', pt: 'Texto original mantido',
  fr: 'Texte original conservé', es: 'Texto original conservado', de: 'Originaltext beibehalten',
};

const completionLabels: Record<string, string> = {
  en: '{completed} of {total} fields complete', nl: '{completed} van {total} velden voltooid',
  pt: '{completed} de {total} campos concluídos', fr: '{completed} champs sur {total} terminés',
  es: '{completed} de {total} campos completados', de: '{completed} von {total} Feldern abgeschlossen',
};

export function originalPreservedLabel(language: string): string {
  return originalPreservedLabels[language] || originalPreservedLabels.en;
}

export function translationCompletionLabel(language: string, completed: number, total: number): string {
  return (completionLabels[language] || completionLabels.en)
    .replace('{completed}', String(completed)).replace('{total}', String(total));
}

const labels = {
  en: { current: 'Current', translatedState: 'Translated', generating: 'Generating', failedState: 'Failed', outdated: 'Outdated', generate: 'Generate Translation', regenerate: 'Regenerate', retry: 'Retry', confirmRegenerate: 'Replace this generated translation with a new result?', confirmFailedRetry: 'Retry these failed fields only after resolving the issue that caused the previous failure. Continue?', generationDisabled: 'Automatic translation generation is currently disabled. You can enter and save a translation manually.', quotaExhausted: 'No translation requests remain in this allowance. You can still edit and save translations manually.', retryFailedExplanation: 'A previous request failed. Resolve the reported issue, then choose Retry to submit a new owner-requested attempt.', noIncompleteFields: 'There are no missing or outdated fields to generate. Use Retry for failed fields.', noFailedFields: 'There are no failed fields to retry.', noUpdateWork: 'There are no missing, outdated or failed translations to update.', manual: 'edited by you', manualBlank: 'manually cleared', translated: 'translated fields', progress: '{translated} of {total} fields translated', originalWords: 'Original: {count} words', translationWords: 'Translation: {count} words', words: 'words', missing: 'Missing', outdatedCount: 'outdated', failedCount: 'failed', noSource: 'No source text is available to translate.', batchLimit: 'Generate the next 100 missing fields at a time.' },
  nl: { current: 'Actueel', translatedState: 'Vertaald', generating: 'Wordt gegenereerd', failedState: 'Mislukt', outdated: 'Verouderd', generate: 'Vertaling genereren', regenerate: 'Opnieuw genereren', retry: 'Opnieuw proberen', confirmRegenerate: 'Deze gegenereerde vertaling vervangen door een nieuw resultaat?', confirmFailedRetry: 'Probeer deze mislukte velden alleen opnieuw nadat u het probleem hebt opgelost. Doorgaan?', generationDisabled: 'Automatische vertaling is momenteel uitgeschakeld. U kunt handmatig een vertaling invoeren en opslaan.', quotaExhausted: 'Er zijn geen vertaalverzoeken meer beschikbaar. U kunt vertalingen nog steeds handmatig bewerken en opslaan.', retryFailedExplanation: 'Een eerder verzoek is mislukt. Los het gemelde probleem op en kies daarna Opnieuw proberen om een nieuwe poging te starten.', noIncompleteFields: 'Er ontbreken geen velden en er zijn geen verouderde velden om te genereren. Gebruik Opnieuw proberen voor mislukte velden.', noFailedFields: 'Er zijn geen mislukte velden om opnieuw te proberen.', noUpdateWork: 'Er zijn geen ontbrekende, verouderde of mislukte vertalingen om bij te werken.', manual: 'door u bewerkt', manualBlank: 'handmatig leeggemaakt', translated: 'vertaalde velden', progress: '{translated} van {total} velden vertaald', originalWords: 'Origineel: {count} woorden', translationWords: 'Vertaling: {count} woorden', words: 'woorden', missing: 'Ontbreekt', outdatedCount: 'verouderd', failedCount: 'mislukt', noSource: 'Er is geen brontekst om te vertalen.', batchLimit: 'Genereer telkens de volgende 100 ontbrekende velden.' },
  pt: { current: 'Atualizada', translatedState: 'Traduzida', generating: 'A gerar', failedState: 'Falhou', outdated: 'Desatualizada', generate: 'Gerar tradução', regenerate: 'Regenerar', retry: 'Tentar novamente', confirmRegenerate: 'Substituir esta tradução gerada por um novo resultado?', confirmFailedRetry: 'Tente novamente estes campos apenas depois de resolver o problema anterior. Continuar?', generationDisabled: 'A geração automática de traduções está desativada. Pode introduzir e guardar uma tradução manualmente.', quotaExhausted: 'Não restam pedidos de tradução nesta quota. Ainda pode editar e guardar traduções manualmente.', retryFailedExplanation: 'Um pedido anterior falhou. Resolva o problema indicado e escolha Tentar novamente para enviar uma nova tentativa iniciada pelo proprietário.', noIncompleteFields: 'Não há campos em falta ou desatualizados para gerar. Use Tentar novamente para campos falhados.', noFailedFields: 'Não existem campos falhados para tentar novamente.', noUpdateWork: 'Não existem traduções em falta, desatualizadas ou falhadas para atualizar.', manual: 'editada por si', manualBlank: 'apagada manualmente', translated: 'campos traduzidos', progress: '{translated} de {total} campos traduzidos', originalWords: 'Original: {count} palavras', translationWords: 'Tradução: {count} palavras', words: 'palavras', missing: 'Em falta', outdatedCount: 'desatualizadas', failedCount: 'falhadas', noSource: 'Não existe texto de origem para traduzir.', batchLimit: 'Gere os próximos 100 campos em falta de cada vez.' },
  fr: { current: 'À jour', translatedState: 'Traduit', generating: 'Génération', failedState: 'Échec', outdated: 'Obsolète', generate: 'Générer la traduction', regenerate: 'Régénérer', retry: 'Réessayer', confirmRegenerate: 'Remplacer cette traduction générée par un nouveau résultat ?', confirmFailedRetry: 'Réessayez ces champs uniquement après avoir résolu le problème précédent. Continuer ?', generationDisabled: 'La génération automatique de traductions est désactivée. Vous pouvez saisir et enregistrer une traduction manuellement.', quotaExhausted: 'Il ne reste aucune demande de traduction dans ce quota. Vous pouvez toujours modifier et enregistrer les traductions manuellement.', retryFailedExplanation: 'Une demande précédente a échoué. Résolvez le problème signalé, puis choisissez Réessayer pour lancer une nouvelle tentative à votre demande.', noIncompleteFields: 'Aucun champ manquant ou obsolète à générer. Utilisez Réessayer pour les champs en échec.', noFailedFields: 'Aucun champ en échec à réessayer.', noUpdateWork: 'Aucune traduction manquante, obsolète ou en échec à mettre à jour.', manual: 'modifié par vous', manualBlank: 'effacé manuellement', translated: 'champs traduits', progress: '{translated} sur {total} champs traduits', originalWords: 'Original : {count} mots', translationWords: 'Traduction : {count} mots', words: 'mots', missing: 'Manquant', outdatedCount: 'obsolètes', failedCount: 'échoués', noSource: 'Aucun texte source à traduire.', batchLimit: 'Générez les 100 prochains champs manquants à la fois.' },
  de: { current: 'Aktuell', translatedState: 'Übersetzt', generating: 'Wird generiert', failedState: 'Fehlgeschlagen', outdated: 'Veraltet', generate: 'Übersetzung generieren', regenerate: 'Neu generieren', retry: 'Erneut versuchen', confirmRegenerate: 'Diese generierte Übersetzung durch ein neues Ergebnis ersetzen?', confirmFailedRetry: 'Versuchen Sie diese fehlgeschlagenen Felder erst nach Behebung des Problems erneut. Fortfahren?', generationDisabled: 'Die automatische Übersetzungserstellung ist deaktiviert. Sie können eine Übersetzung manuell eingeben und speichern.', quotaExhausted: 'Für dieses Kontingent sind keine Übersetzungsanfragen mehr verfügbar. Sie können Übersetzungen weiterhin manuell bearbeiten und speichern.', retryFailedExplanation: 'Eine frühere Anfrage ist fehlgeschlagen. Beheben Sie das gemeldete Problem und wählen Sie dann Erneut versuchen für einen neuen, von Ihnen ausgelösten Versuch.', noIncompleteFields: 'Es gibt keine fehlenden oder veralteten Felder zu generieren. Verwenden Sie Erneut versuchen für fehlgeschlagene Felder.', noFailedFields: 'Es gibt keine fehlgeschlagenen Felder zum erneuten Versuch.', noUpdateWork: 'Es gibt keine fehlenden, veralteten oder fehlgeschlagenen Übersetzungen zum Aktualisieren.', manual: 'von Ihnen bearbeitet', manualBlank: 'manuell geleert', translated: 'übersetzte Felder', progress: '{translated} von {total} Feldern übersetzt', originalWords: 'Original: {count} Wörter', translationWords: 'Übersetzung: {count} Wörter', words: 'Wörter', missing: 'Fehlt', outdatedCount: 'veraltet', failedCount: 'fehlgeschlagen', noSource: 'Kein Ausgangstext zum Übersetzen vorhanden.', batchLimit: 'Generieren Sie jeweils die nächsten 100 fehlenden Felder.' },
  es: { current: 'Actualizada', translatedState: 'Traducida', generating: 'Generando', failedState: 'Falló', outdated: 'Desactualizada', generate: 'Generar traducción', regenerate: 'Regenerar', retry: 'Reintentar', confirmRegenerate: '¿Sustituir esta traducción generada por un resultado nuevo?', confirmFailedRetry: 'Reintente estos campos solo después de resolver el problema anterior. ¿Continuar?', generationDisabled: 'La generación automática de traducciones está desactivada. Puede introducir y guardar una traducción manualmente.', quotaExhausted: 'No quedan solicitudes de traducción en esta asignación. Aún puede editar y guardar traducciones manualmente.', retryFailedExplanation: 'Una solicitud anterior falló. Resuelva el problema indicado y después elija Reintentar para iniciar un nuevo intento como propietario.', noIncompleteFields: 'No hay campos pendientes o desactualizados que generar. Use Reintentar para los campos fallidos.', noFailedFields: 'No hay campos fallidos que reintentar.', noUpdateWork: 'No hay traducciones pendientes, desactualizadas o fallidas que actualizar.', manual: 'editado por usted', manualBlank: 'borrado manualmente', translated: 'campos traducidos', progress: '{translated} de {total} campos traducidos', originalWords: 'Original: {count} palabras', translationWords: 'Traducción: {count} palabras', words: 'palabras', missing: 'Falta', outdatedCount: 'desactualizadas', failedCount: 'fallidas', noSource: 'No hay texto de origen para traducir.', batchLimit: 'Genere los siguientes 100 campos pendientes cada vez.' },
} as const;

export type TranslationProgressLabels = { [Key in keyof (typeof labels)['en']]: string };
export function translationProgressLabels(language: string): TranslationProgressLabels {
  return labels[language as keyof typeof labels] || labels.en;
}

export function progressLabel(template: string, values: Record<string, number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? 0));
}
