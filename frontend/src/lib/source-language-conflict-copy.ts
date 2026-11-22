const copy = {
  en: {
    warning: 'The selected MicroSite language ({selected}) conflicts with earlier saved language information ({recorded}). Your language selection and content are unchanged, and translation work is paused.',
    review: 'Review the original text below. Choose the language it is actually written in, then confirm. This updates language metadata only; it does not rewrite your content or manual translations.',
    confirm: 'Confirm source language',
    prompt: 'Use {language} as the source language? Your existing text and manual translations will be kept.',
  },
  nl: {
    warning: 'De geselecteerde MicroSite-taal ({selected}) wijkt af van eerder opgeslagen taalgegevens ({recorded}). Uw taalkeuze en inhoud zijn ongewijzigd en vertaalwerk is gepauzeerd.',
    review: 'Controleer hieronder de oorspronkelijke tekst. Kies de taal waarin deze echt is geschreven en bevestig. Alleen taalgegevens worden bijgewerkt; uw inhoud en handmatige vertalingen blijven ongewijzigd.',
    confirm: 'Brontaal bevestigen',
    prompt: 'De taal {language} als brontaal gebruiken? Uw bestaande tekst en handmatige vertalingen blijven behouden.',
  },
  pt: {
    warning: 'O idioma selecionado para o MicroSite ({selected}) diverge de informações de idioma guardadas anteriormente ({recorded}). A seleção e o conteúdo não foram alterados e as traduções estão em pausa.',
    review: 'Reveja abaixo o texto original. Escolha o idioma em que está realmente escrito e confirme. Só os dados de idioma serão atualizados; o conteúdo e as traduções manuais serão mantidos.',
    confirm: 'Confirmar idioma de origem',
    prompt: 'Usar {language} como idioma de origem? O texto existente e as traduções manuais serão mantidos.',
  },
  fr: {
    warning: 'La langue sélectionnée pour le MicroSite ({selected}) diffère des informations enregistrées précédemment ({recorded}). Votre choix et votre contenu sont inchangés; les traductions sont en pause.',
    review: 'Vérifiez le texte original ci-dessous. Choisissez la langue dans laquelle il est réellement écrit, puis confirmez. Seules les métadonnées linguistiques changent; le contenu et les traductions manuelles sont conservés.',
    confirm: 'Confirmer la langue source',
    prompt: 'Utiliser {language} comme langue source ? Le texte existant et les traductions manuelles seront conservés.',
  },
  es: {
    warning: 'El idioma seleccionado para el MicroSite ({selected}) no coincide con la información guardada anteriormente ({recorded}). La selección y el contenido no han cambiado; las traducciones están en pausa.',
    review: 'Revise el texto original. Elija el idioma en el que está escrito y confirme. Solo se actualizarán los datos de idioma; se conservarán el contenido y las traducciones manuales.',
    confirm: 'Confirmar idioma de origen',
    prompt: '¿Usar {language} como idioma de origen? Se conservarán el texto existente y las traducciones manuales.',
  },
  de: {
    warning: 'Die für die MicroSite ausgewählte Sprache ({selected}) widerspricht früher gespeicherten Sprachangaben ({recorded}). Auswahl und Inhalte bleiben unverändert; Übersetzungen sind pausiert.',
    review: 'Prüfen Sie den Originaltext unten. Wählen Sie die Sprache, in der er tatsächlich verfasst ist, und bestätigen Sie. Nur Sprachangaben werden geändert; Inhalte und manuelle Übersetzungen bleiben erhalten.',
    confirm: 'Ausgangssprache bestätigen',
    prompt: '{language} als Ausgangssprache verwenden? Vorhandener Text und manuelle Übersetzungen bleiben erhalten.',
  },
} as const;

export function sourceLanguageConflictCopy(language: string) {
  const locale = language.toLowerCase().split('-')[0] as keyof typeof copy;
  return copy[locale] || copy.en;
}
