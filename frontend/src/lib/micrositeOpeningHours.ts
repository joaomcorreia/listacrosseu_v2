export const OPEN_24_HOURS = 'Open 24 hours';

const SUPPORTED_LOCALES = ['en', 'pt', 'nl', 'fr', 'de', 'es'] as const;
type Locale = (typeof SUPPORTED_LOCALES)[number];
export type OpeningStatus = 'open' | 'closed' | 'missing' | 'unknown';
export type OpeningHoursRow = { day?: string; hours?: string };

function normalizeWeekday(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
}

const weekdayNumbers = new Map<string, number>();
for (const locale of SUPPORTED_LOCALES) {
  for (let weekday = 0; weekday < 7; weekday += 1) {
    const date = new Date(Date.UTC(2024, 0, 1 + weekday));
    for (const width of ['long', 'short'] as const) {
      const alias = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(date);
      weekdayNumbers.set(normalizeWeekday(alias), weekday);
    }
  }
}

function localeFor(language: string): Locale {
  const locale = String(language || '').toLowerCase().split('-')[0];
  return SUPPORTED_LOCALES.includes(locale as Locale) ? locale as Locale : 'en';
}

export function localizeMicroSiteWeekday(value: string, language: string): string {
  const weekday = weekdayNumbers.get(normalizeWeekday(value.trim()));
  if (weekday === undefined) return value;
  return new Intl.DateTimeFormat(localeFor(language), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + weekday)));
}

export function localizeMicroSiteHours(value: string, language: string): string {
  const locale = localeFor(language);
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
  const stateCopy: Record<Locale, { closed: string; allDay: string }> = {
    en: { closed: 'Closed', allDay: 'Open 24 hours' },
    pt: { closed: 'Fechado', allDay: 'Aberto 24 horas' },
    nl: { closed: 'Gesloten', allDay: '24 uur geopend' },
    fr: { closed: 'Fermé', allDay: 'Ouvert 24 heures' },
    de: { closed: 'Geschlossen', allDay: '24 Stunden geöffnet' },
    es: { closed: 'Cerrado', allDay: 'Abierto 24 horas' },
  };
  if (normalized === 'closed') return stateCopy[locale].closed;
  if (['open 24 hours', '24 hours', '24/7', 'open 24/7'].includes(normalized)) return stateCopy[locale].allDay;

  const timeFormatter = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  return value.replace(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/gi, (match, rawHour: string, rawMinute: string | undefined, suffix: string) => {
    const hour = Number(rawHour);
    const minute = Number(rawMinute || '0');
    const isAfternoon = suffix.toLowerCase().startsWith('p');
    const hour24 = hour % 12 + (isAfternoon ? 12 : 0);
    return timeFormatter.format(new Date(Date.UTC(2024, 0, 1, hour24, minute)));
  });
}

const HOURS_COPY: Record<Locale, {
  open: string; closed: string; notSet: string; allDay: string; copyNext: string; copyWeekdays: string;
  copyAll: string; copyLabel: string; setTimezone: string; timezoneHelp: string; open247: string;
  openNow: string; closedNow: string; hoursMissing: string; intro: string; overnightHelp: string;
  opens: string; closes: string; secondOpen: string; secondClose: string; addPeriod: string; removePeriod: string; timezoneError: string;
  twoPeriodsError: string; firstPeriodError: string; timeError: string; sourceRequired: string; copiedMessage: string;
}> = {
  en: { open: 'Open', closed: 'Closed', notSet: 'Not set', allDay: 'Open 24 hours', copyNext: 'Copy to next day', copyWeekdays: 'Copy to weekdays', copyAll: 'Copy to all days', copyLabel: 'Copy schedule', setTimezone: 'Business time zone', timezoneHelp: 'Choose the business time zone for an accurate open or closed status.', open247: 'Set Open 24/7', openNow: 'Open now', closedNow: 'Closed now', hoursMissing: 'Hours not provided', intro: 'Set each day independently.', overnightHelp: 'A closing time earlier than the opening time means the period continues overnight.', opens: 'Opens', closes: 'Closes', secondOpen: 'Second opening', secondClose: 'Second closing', addPeriod: 'Add second period', removePeriod: 'Remove second period', timezoneError: 'Enter a valid IANA time zone.', twoPeriodsError: '{day} can have at most two opening periods.', firstPeriodError: 'Complete the first opening period for {day} before adding a second.', timeError: 'Enter valid opening and closing times for {day}.', sourceRequired: 'Choose complete hours for the source day first.', copiedMessage: 'Hours copied. Save the draft, then publish when ready.' },
  pt: { open: 'Aberto', closed: 'Fechado', notSet: 'Não definido', allDay: 'Aberto 24 horas', copyNext: 'Copiar para o dia seguinte', copyWeekdays: 'Copiar para dias úteis', copyAll: 'Copiar para todos os dias', copyLabel: 'Copiar horário', setTimezone: 'Fuso horário da empresa', timezoneHelp: 'Escolha o fuso horário da empresa para mostrar o estado correto.', open247: 'Definir aberto 24/7', openNow: 'Aberto agora', closedNow: 'Fechado agora', hoursMissing: 'Horário não indicado', intro: 'Defina o horário de cada dia separadamente.', overnightHelp: 'Uma hora de fecho anterior à abertura indica que o período continua durante a noite.', opens: 'Abre', closes: 'Fecha', secondOpen: 'Segunda abertura', secondClose: 'Segundo fecho', addPeriod: 'Adicionar segundo período', removePeriod: 'Remover segundo período', timezoneError: 'Indique um fuso horário IANA válido.', twoPeriodsError: '{day} pode ter no máximo dois períodos de abertura.', firstPeriodError: 'Complete o primeiro período de {day} antes de adicionar outro.', timeError: 'Indique horas de abertura e fecho válidas para {day}.', sourceRequired: 'Defina primeiro um horário completo para o dia de origem.', copiedMessage: 'Horário copiado. Guarde o rascunho e publique quando estiver pronto.' },
  nl: { open: 'Open', closed: 'Gesloten', notSet: 'Niet ingesteld', allDay: '24 uur geopend', copyNext: 'Kopieer naar volgende dag', copyWeekdays: 'Kopieer naar werkdagen', copyAll: 'Kopieer naar alle dagen', copyLabel: 'Rooster kopiëren', setTimezone: 'Tijdzone van het bedrijf', timezoneHelp: 'Kies de bedrijfstijdzone voor een juiste open- of geslotenstatus.', open247: 'Stel 24/7 open in', openNow: 'Nu open', closedNow: 'Nu gesloten', hoursMissing: 'Openingstijden niet opgegeven', intro: 'Stel elke dag afzonderlijk in.', overnightHelp: 'Een sluitingstijd vóór de openingstijd betekent dat de opening doorloopt tot de volgende dag.', opens: 'Opent', closes: 'Sluit', secondOpen: 'Tweede opening', secondClose: 'Tweede sluiting', addPeriod: 'Tweede periode toevoegen', removePeriod: 'Tweede periode verwijderen', timezoneError: 'Voer een geldige IANA-tijdzone in.', twoPeriodsError: '{day} kan maximaal twee openingsperioden hebben.', firstPeriodError: 'Vul de eerste periode voor {day} in voordat u een tweede toevoegt.', timeError: 'Voer geldige openings- en sluitingstijden in voor {day}.', sourceRequired: 'Stel eerst de volledige openingstijden voor de brondag in.', copiedMessage: 'Openingstijden gekopieerd. Sla het concept op en publiceer wanneer u klaar bent.' },
  fr: { open: 'Ouvert', closed: 'Fermé', notSet: 'Non défini', allDay: 'Ouvert 24 heures', copyNext: 'Copier au jour suivant', copyWeekdays: 'Copier aux jours ouvrés', copyAll: 'Copier tous les jours', copyLabel: 'Copier les horaires', setTimezone: 'Fuseau horaire de l’entreprise', timezoneHelp: 'Choisissez le fuseau horaire de l’entreprise pour afficher un statut exact.', open247: 'Définir ouvert 24 h/24 et 7 j/7', openNow: 'Ouvert maintenant', closedNow: 'Fermé maintenant', hoursMissing: 'Horaires non renseignés', intro: 'Définissez chaque journée séparément.', overnightHelp: 'Une fermeture avant l’ouverture signifie que la plage se poursuit pendant la nuit.', opens: 'Ouvre', closes: 'Ferme', secondOpen: 'Deuxième ouverture', secondClose: 'Deuxième fermeture', addPeriod: 'Ajouter une deuxième plage', removePeriod: 'Supprimer la deuxième plage', timezoneError: 'Saisissez un fuseau horaire IANA valide.', twoPeriodsError: '{day} peut comporter au maximum deux plages.', firstPeriodError: 'Complétez la première plage de {day} avant d’en ajouter une seconde.', timeError: 'Saisissez des heures d’ouverture et de fermeture valides pour {day}.', sourceRequired: 'Définissez d’abord les horaires complets du jour source.', copiedMessage: 'Horaires copiés. Enregistrez le brouillon puis publiez quand vous êtes prêt.' },
  de: { open: 'Geöffnet', closed: 'Geschlossen', notSet: 'Nicht festgelegt', allDay: '24 Stunden geöffnet', copyNext: 'Auf nächsten Tag kopieren', copyWeekdays: 'Auf Werktage kopieren', copyAll: 'Auf alle Tage kopieren', copyLabel: 'Öffnungszeiten kopieren', setTimezone: 'Zeitzone des Unternehmens', timezoneHelp: 'Wählen Sie die Unternehmenszeitzone für einen korrekten Status.', open247: '24/7 geöffnet festlegen', openNow: 'Jetzt geöffnet', closedNow: 'Jetzt geschlossen', hoursMissing: 'Keine Öffnungszeiten angegeben', intro: 'Legen Sie jeden Tag einzeln fest.', overnightHelp: 'Eine frühere Schließzeit bedeutet, dass die Öffnungszeit über Nacht andauert.', opens: 'Öffnet', closes: 'Schließt', secondOpen: 'Zweite Öffnung', secondClose: 'Zweite Schließung', addPeriod: 'Zweite Zeitspanne hinzufügen', removePeriod: 'Zweite Zeitspanne entfernen', timezoneError: 'Geben Sie eine gültige IANA-Zeitzone ein.', twoPeriodsError: '{day} kann höchstens zwei Öffnungszeiten haben.', firstPeriodError: 'Vervollständigen Sie die erste Öffnungszeit für {day}, bevor Sie eine zweite hinzufügen.', timeError: 'Geben Sie gültige Öffnungs- und Schließzeiten für {day} ein.', sourceRequired: 'Legen Sie zuerst vollständige Öffnungszeiten für den Ausgangstag fest.', copiedMessage: 'Öffnungszeiten kopiert. Speichern Sie den Entwurf und veröffentlichen Sie ihn, wenn Sie bereit sind.' },
  es: { open: 'Abierto', closed: 'Cerrado', notSet: 'Sin definir', allDay: 'Abierto 24 horas', copyNext: 'Copiar al día siguiente', copyWeekdays: 'Copiar a días laborables', copyAll: 'Copiar a todos los días', copyLabel: 'Copiar horario', setTimezone: 'Zona horaria del negocio', timezoneHelp: 'Elija la zona horaria del negocio para mostrar el estado correcto.', open247: 'Establecer abierto 24/7', openNow: 'Abierto ahora', closedNow: 'Cerrado ahora', hoursMissing: 'Horario no indicado', intro: 'Configure cada día por separado.', overnightHelp: 'Una hora de cierre anterior a la apertura indica que el horario continúa durante la noche.', opens: 'Abre', closes: 'Cierra', secondOpen: 'Segunda apertura', secondClose: 'Segundo cierre', addPeriod: 'Añadir segundo horario', removePeriod: 'Eliminar segundo horario', timezoneError: 'Introduzca una zona horaria IANA válida.', twoPeriodsError: '{day} puede tener como máximo dos periodos de apertura.', firstPeriodError: 'Complete el primer periodo de {day} antes de añadir otro.', timeError: 'Introduzca horas de apertura y cierre válidas para {day}.', sourceRequired: 'Defina primero el horario completo del día de origen.', copiedMessage: 'Horario copiado. Guarde el borrador y publíquelo cuando esté listo.' },
};

export function getOpeningHoursCopy(language: string) {
  return HOURS_COPY[localeFor(language)];
}

export function isValidBusinessTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getEuropeanTimeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] };
  const supported = intl.supportedValuesOf?.('timeZone') || [];
  const european = supported.filter((zone) => zone.startsWith('Europe/') || ['Atlantic/Azores', 'Atlantic/Canary'].includes(zone));
  return european.length ? european : ['Atlantic/Azores', 'Atlantic/Canary', 'Europe/Amsterdam', 'Europe/Brussels', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/London', 'Europe/Madrid', 'Europe/Paris', 'Europe/Rome', 'Europe/Warsaw'];
}

function parseTime(value: string): number | undefined {
  const match = value.trim().match(/^(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)?$/i);
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const suffix = match[3]?.toLowerCase();
  if (hour > 23 || (suffix && (hour < 1 || hour > 12))) return undefined;
  if (suffix) hour = hour % 12 + (suffix.startsWith('p') ? 12 : 0);
  return hour * 60 + minute;
}

function normalizedHoursState(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const CLOSED_HOURS_VALUES = new Set(Object.values(HOURS_COPY).map((copy) => normalizedHoursState(copy.closed)));
const ALL_DAY_HOURS_VALUES = new Set(Object.values(HOURS_COPY).map((copy) => normalizedHoursState(copy.allDay)));

function parsePeriods(hours: string): { fullDay: boolean; closed: boolean; periods: Array<[number, number]> } | undefined {
  const value = hours.trim();
  const normalized = normalizedHoursState(value);
  if (CLOSED_HOURS_VALUES.has(normalized)) return { fullDay: false, closed: true, periods: [] };
  if (ALL_DAY_HOURS_VALUES.has(normalized) || ['24 hours', '24/7', 'open 24/7'].includes(normalized)) return { fullDay: true, closed: false, periods: [] };
  const segments = value.split(';').map((part) => part.trim()).filter(Boolean);
  if (!segments.length) return undefined;
  const periods: Array<[number, number]> = [];
  for (const segment of segments) {
    const match = segment.match(/^(.+?)\s*[–—−-]\s*(.+)$/);
    if (!match) return undefined;
    const open = parseTime(match[1]);
    const close = parseTime(match[2]);
    if (open === undefined || close === undefined || open === close) return undefined;
    periods.push([open, close]);
  }
  return { fullDay: false, closed: false, periods };
}

function rowForDay(rows: OpeningHoursRow[], weekday: number) {
  const row = rows.find((item) => weekdayNumbers.get(normalizeWeekday(String(item.day || ''))) === weekday);
  if (!row) return undefined;
  const parsed = parsePeriods(String(row.hours || ''));
  return parsed ? { row, parsed } : undefined;
}

export function resolveMicroSiteOpeningStatus(rows: OpeningHoursRow[], timeZone: string, now = new Date()): OpeningStatus {
  if (!isValidBusinessTimeZone(timeZone)) return 'unknown';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const weekdayName = parts.find((part) => part.type === 'weekday')?.value || '';
  const weekday = weekdayNumbers.get(normalizeWeekday(weekdayName));
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  if (weekday === undefined || !Number.isFinite(hour) || !Number.isFinite(minute)) return 'unknown';
  const minuteOfDay = hour * 60 + minute;
  const today = rowForDay(rows, weekday);
  const previous = rowForDay(rows, (weekday + 6) % 7);
  const isOpenAt = (intervals: Array<[number, number]>, time: number, previousDay = false) => intervals.some(([open, close]) => previousDay ? open > close && time < close : open < close ? time >= open && time < close : time >= open);
  if (previous && isOpenAt(previous.parsed.periods, minuteOfDay, true)) return 'open';
  if (!today) return 'missing';
  if (today.parsed.fullDay) return 'open';
  if (isOpenAt(today.parsed.periods, minuteOfDay)) return 'open';
  if (today.parsed.closed) return 'closed';
  if (!previous) return 'closed';
  return 'closed';
}
