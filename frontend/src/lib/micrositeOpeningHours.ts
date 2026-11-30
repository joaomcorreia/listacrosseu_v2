const SUPPORTED_LOCALES = ['en', 'pt', 'nl', 'fr', 'de', 'es'] as const;

function normalizeWeekday(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
}

const weekdayNumbers = new Map<string, number>();
for (const locale of SUPPORTED_LOCALES) {
  for (let weekday = 0; weekday < 7; weekday += 1) {
    // 1 January 2024 was a Monday. UTC keeps the weekday stable in every timezone.
    const date = new Date(Date.UTC(2024, 0, 1 + weekday));
    for (const width of ['long', 'short'] as const) {
      const alias = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(date);
      weekdayNumbers.set(normalizeWeekday(alias), weekday);
    }
  }
}

function localeFor(language: string): string {
  const locale = String(language || '').toLowerCase().split('-')[0];
  return SUPPORTED_LOCALES.includes(locale as (typeof SUPPORTED_LOCALES)[number]) ? locale : 'en';
}

export function localizeMicroSiteWeekday(value: string, language: string): string {
  const normalized = normalizeWeekday(value.trim());
  const weekday = weekdayNumbers.get(normalized);
  if (weekday === undefined) return value;

  const date = new Date(Date.UTC(2024, 0, 1 + weekday));
  return new Intl.DateTimeFormat(localeFor(language), { weekday: 'long', timeZone: 'UTC' }).format(date);
}

export function localizeMicroSiteHours(value: string, language: string): string {
  const locale = localeFor(language);
  const timeFormatter = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });

  return value.replace(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/gi, (match, rawHour: string, rawMinute: string | undefined, suffix: string) => {
    const hour = Number(rawHour);
    const minute = Number(rawMinute || '0');
    const isAfternoon = suffix.toLowerCase().startsWith('p');
    const hour24 = hour % 12 + (isAfternoon ? 12 : 0);
    return timeFormatter.format(new Date(Date.UTC(2024, 0, 1, hour24, minute)));
  });
}
