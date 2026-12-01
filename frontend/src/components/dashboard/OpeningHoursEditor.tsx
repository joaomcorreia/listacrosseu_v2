'use client';

import { useEffect, useMemo, useState } from 'react';
import { localizedWeekday } from '@/lib/localizedWeekday';
import { getEuropeanTimeZones, getOpeningHoursCopy, isValidBusinessTimeZone, OPEN_24_HOURS } from '@/lib/micrositeOpeningHours';

export type OpeningHoursRow = { day?: string; hours?: string; [key: string]: unknown };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
type Day = (typeof DAYS)[number];
type DayMode = 'not-set' | 'open' | 'closed' | 'all-day';
type Period = { open: string; close: string };
type DayValue = { mode: DayMode; periods: Period[] };
const EMPTY: DayValue = { mode: 'not-set', periods: [{ open: '', close: '' }] };
const RANGE_DASH = String.fromCharCode(0x2013);
const RANGE_DASH_CODES = new Set([0x2013, 0x2014, 0x2212, 0x2d]);
const canonicalDay = (value: string) => DAYS.find((day) => day.toLowerCase() === value.trim().toLowerCase());

function parseHours(text: string): DayValue {
  if (/^closed$/i.test(text.trim())) return { mode: 'closed', periods: [] };
  if (/^(?:open\s*)?(?:24\s*hours|24\/7)$/i.test(text.trim())) return { mode: 'all-day', periods: [] };
  if (!text.trim()) return { ...EMPTY, periods: [{ open: '', close: '' }] };
  const segments = text.trim().split(';').map((segment) => segment.trim());
  if (segments.length > 2) return { mode: 'open', periods: [{ open: '', close: '' }] };
  const periods: Period[] = [];
  for (const segment of segments) {
    const chars = Array.from(segment);
    const dashIndex = chars.findIndex((char) => RANGE_DASH_CODES.has(char.codePointAt(0) || 0));
    if (dashIndex < 0) return { mode: 'open', periods: [{ open: '', close: '' }] };
    periods.push({ open: chars.slice(0, dashIndex).join('').trim(), close: chars.slice(dashIndex + 1).join('').trim() });
  }
  return { mode: 'open', periods };
}

function validTime(value: string) { return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
function encodeHours(value: DayValue): string {
  if (value.mode === 'closed') return 'Closed';
  if (value.mode === 'all-day') return OPEN_24_HOURS;
  if (value.mode === 'not-set') return '';
  return value.periods.map((period) => `${period.open}${RANGE_DASH}${period.close}`).join('; ').slice(0, 100);
}

export function mergeCanonicalOpeningHours(existing: OpeningHoursRow[], values: Record<string, DayValue>, changedDays: readonly string[] = DAYS): OpeningHoursRow[] {
  const legacy = existing.filter((row) => !canonicalDay(String(row.day || '')));
  const canonical = DAYS.flatMap((day) => {
    if (!changedDays.includes(day)) return existing.filter(row => canonicalDay(String(row.day || '')) === day);
    const value = values[day];
    if (!value || value.mode === 'not-set' || (value.mode === 'open' && value.periods.every((period) => !period.open && !period.close))) return [];
    const old = existing.find(row => canonicalDay(String(row.day || '')) === day);
    return [{ ...(old || {}), day, hours: encodeHours(value) }];
  });
  return [...canonical, ...legacy];
}

export default function OpeningHoursEditor({ value, lang, disabled, timezone = '', onChange, onTimezoneChange, onValidityChange }: {
  value: OpeningHoursRow[]; lang: string; disabled?: boolean; timezone?: string; onChange: (rows: OpeningHoursRow[]) => void;
  onTimezoneChange: (timezone: string) => void; onValidityChange?: (valid: boolean) => void;
}) {
  const copy = getOpeningHoursCopy(lang);
  const zones = useMemo(() => getEuropeanTimeZones(), []);
  const legacy = useMemo(() => value.filter((row) => !canonicalDay(String(row.day || ''))), [value]);
  const parsedDays = useMemo(() => Object.fromEntries(DAYS.map((day) => {
    const row = value.find((item) => canonicalDay(String(item.day || '')) === day);
    return [day, row ? parseHours(String(row.hours || '')) : { ...EMPTY, periods: [{ open: '', close: '' }] }];
  })) as Record<(typeof DAYS)[number], DayValue>, [value]);
  const days = parsedDays;
  const [message, setMessage] = useState('');

  function update(day: Day, next: DayValue) { const updated = { ...days, [day]: next }; onChange(mergeCanonicalOpeningHours(value, updated, [day])); setMessage(''); }
  function setEveryDayOpen() {
    const updated = Object.fromEntries(DAYS.map((day) => [day, { mode: 'all-day' as const, periods: [] }])) as unknown as Record<Day, DayValue>;
    onChange(mergeCanonicalOpeningHours(value, updated));
    setMessage('');
  }
  function copyTo(source: Day, targetDays: readonly Day[]) {
    const sourceValue = days[source];
    if (!sourceValue || sourceValue.mode === 'not-set' || (sourceValue.mode === 'open' && sourceValue.periods.every((period) => !period.open && !period.close))) { setMessage(copy.sourceRequired); return; }
    const occupied = targetDays.filter((day) => day !== source && days[day].mode !== 'not-set');
    if (occupied.length && !window.confirm(`Replace saved hours for ${occupied.map((day) => localizedWeekday(day, lang)).join(', ')}?`)) return;
    const next = { ...days };
    targetDays.forEach((day) => { next[day] = { ...sourceValue, periods: sourceValue.periods.map((period) => ({ ...period })) }; });
    onChange(mergeCanonicalOpeningHours(value, next, targetDays)); setMessage(copy.copiedMessage);
  }
  function validate() {
    if (timezone && !isValidBusinessTimeZone(timezone)) return copy.timezoneError;
    for (const day of DAYS) {
      const item = days[day];
      if (item.mode !== 'open') continue;
      if (item.periods.length > 2) return copy.twoPeriodsError.replace('{day}', localizedWeekday(day, lang));
      if (item.periods[1] && (item.periods[1].open || item.periods[1].close) && (!item.periods[0].open || !item.periods[0].close)) return copy.firstPeriodError.replace('{day}', localizedWeekday(day, lang));
      for (const period of item.periods) {
        if (!period.open && !period.close) continue;
        if (!validTime(period.open) || !validTime(period.close)) return copy.timeError.replace('{day}', localizedWeekday(day, lang));
      }
    }
    return '';
  }
  const error = validate();
  useEffect(() => onValidityChange?.(!error), [error, onValidityChange]);
  return <div className="space-y-4" data-testid="microsite-opening-hours-editor">
    <p className="text-sm text-slate-600">{copy.intro} {copy.overnightHelp}</p>
    <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-end">
      <label className="block text-sm font-semibold">{copy.setTimezone}<input list="microsite-business-time-zones" value={timezone} disabled={disabled} onChange={(event) => onTimezoneChange(event.target.value)} placeholder="Europe/Brussels" aria-invalid={Boolean(timezone && !isValidBusinessTimeZone(timezone))} className="mt-1 min-h-11 w-full rounded border border-slate-300 bg-white px-3" /><datalist id="microsite-business-time-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist></label>
      <p className="text-sm text-slate-600">{copy.timezoneHelp}</p>
      <button type="button" disabled={disabled} onClick={setEveryDayOpen} className="min-h-11 rounded border border-blue-700 px-4 font-bold text-blue-900 sm:col-span-2 sm:justify-self-start">{copy.open247}</button>
    </div>
    {legacy.length > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-bold">Legacy opening hours need review</p>
      <p>These entries are kept as saved. Remove them from this draft only when you are ready to replace or clear them.</p>
      <ul className="mt-2 space-y-2">{legacy.map((row, index) => {
        const originalIndex = value.indexOf(row);
        return <li key={`${row.day}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white p-2">
          <span>{String(row.day || 'Unknown day')}: {String(row.hours || '')}</span>
          <button type="button" disabled={disabled} aria-label={`Remove legacy opening-hours entry ${index + 1}`} onClick={() => {
            if (window.confirm(`Remove legacy hours “${String(row.day || 'Unknown day')}: ${String(row.hours || '')}” from this draft? It will not publish until you select Save changes.`)) onChange(value.filter((_, itemIndex) => itemIndex !== originalIndex));
          }} className="min-h-10 rounded border border-amber-700 px-3 py-1 font-semibold">Remove this entry</button>
        </li>;
      })}</ul>
      <button type="button" disabled={disabled} onClick={() => {
        if (window.confirm(`Clear all ${legacy.length} legacy opening-hours entries from this draft? They will not publish until you select Save changes.`)) onChange(value.filter((row) => Boolean(canonicalDay(String(row.day || '')))));
      }} className="mt-3 min-h-10 rounded border border-amber-800 px-3 py-2 font-bold">Clear all legacy entries</button>
    </div>}
    <div className="space-y-3">{DAYS.map((day) => { const item = days[day]; return <fieldset key={day} className="rounded-xl border border-slate-200 p-4"><legend className="px-1 font-bold">{localizedWeekday(day, lang)}</legend>
      <div className="grid gap-3 sm:grid-cols-[minmax(10rem,0.7fr)_minmax(0,1.3fr)] sm:items-end">
        <label className="text-sm font-semibold">{localizedWeekday(day, lang)}
          <select aria-label={`${localizedWeekday(day, lang)} status`} value={item.mode} disabled={disabled} onChange={(event) => {
            const mode = event.target.value as DayMode;
            update(day, { mode, periods: mode === 'open' ? item.periods.length ? item.periods : [{ open: '', close: '' }] : [] });
          }} className="mt-1 min-h-11 w-full rounded border border-slate-300 bg-white px-3">
            <option value="not-set">{copy.notSet}</option><option value="open">{copy.open}</option><option value="closed">{copy.closed}</option><option value="all-day">{copy.allDay}</option>
          </select>
        </label>
        {item.mode === 'open' && <div className="grid gap-2 sm:grid-cols-2">{item.periods.map((period, index) => <div key={index} className="grid grid-cols-2 gap-2"><label className="text-sm">{index ? copy.secondOpen : copy.opens}<input type="time" aria-label={`${localizedWeekday(day, lang)} · ${index ? copy.secondOpen : copy.opens}`} value={period.open} disabled={disabled} onChange={(event) => { const periods = item.periods.map((entry, rowIndex) => rowIndex === index ? { ...entry, open: event.target.value } : entry); update(day, { ...item, periods }); }} className="mt-1 min-h-11 w-full rounded border px-3" /></label><label className="text-sm">{index ? copy.secondClose : copy.closes}<input type="time" aria-label={`${localizedWeekday(day, lang)} · ${index ? copy.secondClose : copy.closes}`} value={period.close} disabled={disabled} onChange={(event) => { const periods = item.periods.map((entry, rowIndex) => rowIndex === index ? { ...entry, close: event.target.value } : entry); update(day, { ...item, periods }); }} className="mt-1 min-h-11 w-full rounded border px-3" /></label></div>)}</div>}
      </div>
      {item.mode === 'open' && <div className="mt-3 flex flex-wrap gap-2">
        {item.periods.length === 1 && <button type="button" disabled={disabled} onClick={() => update(day, { ...item, periods: [...item.periods, { open: '', close: '' }] })} className="min-h-11 rounded border px-3 text-sm font-semibold">{copy.addPeriod}</button>}
        {item.periods.length === 2 && <button type="button" disabled={disabled} onClick={() => update(day, { ...item, periods: [item.periods[0]] })} className="min-h-11 rounded border px-3 text-sm font-semibold">{copy.removePeriod}</button>}
      </div>}
      {item.mode !== 'not-set' && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={disabled} onClick={() => copyTo(day, [DAYS[(DAYS.indexOf(day) + 1) % 7]])} className="min-h-10 rounded border px-3 text-xs font-semibold">{copy.copyNext}</button><button type="button" disabled={disabled} onClick={() => copyTo(day, DAYS.slice(0, 5))} className="min-h-10 rounded border px-3 text-xs font-semibold">{copy.copyWeekdays}</button><button type="button" disabled={disabled} onClick={() => copyTo(day, DAYS)} className="min-h-10 rounded border px-3 text-xs font-semibold">{copy.copyAll}</button></div>}
    </fieldset>; })}</div>
    {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}{message && <p role="status" className="text-sm text-slate-700">{message}</p>}
  </div>;
}
