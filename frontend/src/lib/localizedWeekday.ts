import { normalizeLang } from './lang';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const closedLabels: Record<string, string> = {
  en: 'Closed', pt: 'Fechado', nl: 'Gesloten', fr: 'Fermé', de: 'Geschlossen', es: 'Cerrado',
};

/** Localize only canonical day labels; keep owner-written labels untouched. */
export function localizedWeekday(day: string, lang: string): string {
  const index = weekdays.indexOf(day);
  if (index < 0) return day;
  return new Intl.DateTimeFormat(normalizeLang(lang), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + index)));
}

/** Localize the canonical closed sentinel, never arbitrary owner-entered hours. */
export function localizedOpeningHours(hours: string, lang: string): string {
  return hours.trim().toLowerCase() === 'closed' ? (closedLabels[normalizeLang(lang)] || closedLabels.en) : hours;
}
