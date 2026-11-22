const copy = {
  en: { remaining: 'of {limit} free refreshes remaining', renews: 'Refreshes renew {date}.', update: 'Update translations', retry: 'Retry translation update' },
  nl: { remaining: 'van {limit} gratis vernieuwingen resterend', renews: 'Vernieuwingen worden verlengd op {date}.', update: 'Vertalingen bijwerken', retry: 'Vertaalupdate opnieuw proberen' },
  pt: { remaining: 'de {limit} atualizações gratuitas restantes', renews: 'As atualizações renovam em {date}.', update: 'Atualizar traduções', retry: 'Tentar novamente a atualização' },
  fr: { remaining: 'sur {limit} actualisations gratuites restantes', renews: 'Les actualisations sont renouvelées le {date}.', update: 'Mettre à jour les traductions', retry: 'Réessayer la mise à jour' },
  de: { remaining: 'von {limit} kostenlosen Aktualisierungen übrig', renews: 'Aktualisierungen erneuern sich am {date}.', update: 'Übersetzungen aktualisieren', retry: 'Übersetzungsupdate erneut versuchen' },
  es: { remaining: 'de {limit} actualizaciones gratuitas restantes', renews: 'Las actualizaciones se renuevan el {date}.', update: 'Actualizar traducciones', retry: 'Reintentar la actualización' },
} as const;

export function translationRefreshCopy(language: string) {
  const locale = language.toLowerCase().split('-')[0] as keyof typeof copy;
  return copy[locale] || copy.en;
}
