const titleProtectionCopy = {
  en: { help: 'Video titles keep their original text by default. Turn this off to enter or generate a localized title.', keepOriginal: 'Keep original text' },
  nl: { help: 'Videotitels behouden standaard hun oorspronkelijke tekst. Schakel dit uit om een vertaalde titel in te voeren of te genereren.', keepOriginal: 'Originele tekst behouden' },
  pt: { help: 'Os títulos mantêm o texto original por predefinição. Desative esta opção para escrever ou gerar um título localizado.', keepOriginal: 'Manter o texto original' },
  fr: { help: 'Les titres conservent leur texte original par défaut. Désactivez cette option pour saisir ou générer un titre localisé.', keepOriginal: 'Conserver le texte original' },
  de: { help: 'Videotitel behalten standardmäßig ihren Originaltext. Deaktivieren Sie diese Option, um einen lokalisierten Titel einzugeben oder zu erzeugen.', keepOriginal: 'Originaltext beibehalten' },
  es: { help: 'Los títulos conservan el texto original de forma predeterminada. Desactive esta opción para escribir o generar un título localizado.', keepOriginal: 'Conservar el texto original' },
} as const;

export function translationTitleProtectionCopy(language: string) {
  return titleProtectionCopy[language as keyof typeof titleProtectionCopy] || titleProtectionCopy.en;
}
