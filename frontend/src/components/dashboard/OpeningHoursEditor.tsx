'use client';

import { useEffect, useMemo, useState } from 'react';
import { localizedWeekday } from '@/lib/localizedWeekday';

export type OpeningHoursRow = { day?: string; hours?: string; [key: string]: unknown };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
type Day = (typeof DAYS)[number];
type Period = { open: string; close: string };
type DayValue = { closed: boolean; periods: Period[] };
const EMPTY: DayValue = { closed: false, periods: [{ open: '', close: '' }] };
const RANGE_DASH = String.fromCharCode(0x2013);
const RANGE_DASH_CODES = new Set([0x2013, 0x2014, 0x2212, 0x2d]);
const canonicalDay = (value: string) => DAYS.find((day) => day.toLowerCase() === value.trim().toLowerCase());

function parseHours(text: string): DayValue {
  if (/^closed$/i.test(text.trim())) return { closed: true, periods: [] };
  const segments = text.trim().split(';').map((segment) => segment.trim());
  if (segments.length > 2) return { ...EMPTY, periods: [{ open: '', close: '' }] };
  const periods: Period[] = [];
  for (const segment of segments) {
    const chars = Array.from(segment);
    const dashIndex = chars.findIndex((char) => RANGE_DASH_CODES.has(char.codePointAt(0) || 0));
    if (dashIndex < 0) return { ...EMPTY, periods: [{ open: '', close: '' }] };
    periods.push({ open: chars.slice(0, dashIndex).join('').trim(), close: chars.slice(dashIndex + 1).join('').trim() });
  }
  return { closed: false, periods };
}

function validTime(value: string) { return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value); }
function encodeHours(value: DayValue): string {
  if (value.closed) return 'Closed';
  return value.periods.map((period) => `${period.open}${RANGE_DASH}${period.close}`).join('; ').slice(0, 100);
}

export function mergeCanonicalOpeningHours(existing: OpeningHoursRow[], values: Record<string, DayValue>, changedDays: readonly string[] = DAYS): OpeningHoursRow[] {
  const legacy = existing.filter((row) => !canonicalDay(String(row.day || '')));
  const byDay = new Map(existing.filter((row) => canonicalDay(String(row.day || ''))).map((row) => [canonicalDay(String(row.day))!, row]));
  const canonical = DAYS.flatMap((day) => {
    if (!changedDays.includes(day)) return existing.filter(row => canonicalDay(String(row.day || '')) === day);
    const value = values[day];
    if (!value || (!value.closed && value.periods.every((period) => !period.open && !period.close))) return [];
    const old = byDay.get(day);
    return [{ ...(old || {}), day, hours: encodeHours(value) }];
  });
  return [...canonical, ...legacy];
}

export default function OpeningHoursEditor({ value, lang, disabled, onChange, onValidityChange }: {
  value: OpeningHoursRow[]; lang: string; disabled?: boolean; onChange: (rows: OpeningHoursRow[]) => void; onValidityChange?: (valid: boolean) => void;
}) {
  const legacy = useMemo(() => value.filter((row) => !canonicalDay(String(row.day || ''))), [value]);
  const parsedDays = useMemo(() => Object.fromEntries(DAYS.map((day) => {
    const row = value.find((item) => canonicalDay(String(item.day || '')) === day);
    return [day, row ? parseHours(String(row.hours || '')) : { ...EMPTY, periods: [{ open: '', close: '' }] }];
  })) as Record<(typeof DAYS)[number], DayValue>, [value]);
  // The serialized owner draft is authoritative. Deriving this state from
  // props avoids a second, stale local schedule when copy actions run.
  const days = parsedDays;
  const [message, setMessage] = useState('');

  function update(day: Day, next: DayValue) { const updated = { ...days, [day]: next }; onChange(mergeCanonicalOpeningHours(value, updated, [day])); setMessage(''); }
  function copyTo(source: Day, targetDays: readonly Day[]) {
    const sourceValue = days[source];
    if (!sourceValue || (!sourceValue.closed && sourceValue.periods.every((period) => !period.open && !period.close))) { setMessage('Choose complete hours for the source day first.'); return; }
    const occupied = targetDays.filter((day) => day !== source && (days[day].closed || days[day].periods.some((period) => period.open || period.close)));
    if (occupied.length && !window.confirm(`Replace saved hours for ${occupied.map((day) => localizedWeekday(day, lang)).join(', ')}?`)) return;
    const next = { ...days };
    targetDays.forEach((day) => { next[day] = { ...sourceValue, periods: sourceValue.periods.map((period) => ({ ...period })) }; });
    onChange(mergeCanonicalOpeningHours(value, next, targetDays)); setMessage('Hours copied. Save the draft, then publish when ready.');
  }
  function validate() {
    for (const day of DAYS) {
      const item = days[day];
      if (item.closed) continue;
      if (item.periods.length > 2) return `${localizedWeekday(day, lang)} can have at most two opening periods.`;
      if (item.periods[1] && (item.periods[1].open || item.periods[1].close) && (!item.periods[0].open || !item.periods[0].close)) return `Complete the first opening period for ${localizedWeekday(day, lang)} before adding a second.`;
      for (const period of item.periods) {
        if (!period.open && !period.close) continue;
        if (!validTime(period.open) || !validTime(period.close)) return `Enter valid opening and closing times for ${localizedWeekday(day, lang)}.`;
      }
    }
    return '';
  }
  const error = validate();
  useEffect(() => onValidityChange?.(!error), [error, onValidityChange]);
  return <div className="space-y-4" data-testid="microsite-opening-hours-editor">
    <p className="text-sm text-slate-600">Set each day independently. A closing time earlier than the opening time means the period continues overnight.</p>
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
    <div className="space-y-3">{DAYS.map((day) => { const item = days[day]; return <fieldset key={day} className="rounded-xl border border-slate-200 p-4"><legend className="px-1 font-bold">{localizedWeekday(day, lang)}</legend><div className="flex flex-wrap items-center gap-3"><label className="inline-flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" checked={item.closed} disabled={disabled} onChange={(event) => update(day, { closed: event.target.checked, periods: event.target.checked ? [] : [{ open: '', close: '' }] })} />Closed</label>{!item.closed && <div className="grid flex-1 gap-2 sm:grid-cols-2">{item.periods.map((period, index) => <div key={index} className="grid grid-cols-2 gap-2"><label className="text-sm">{index ? 'Second opening' : 'Opens'}<input type="time" aria-label={`${localizedWeekday(day, lang)} period ${index + 1} opens`} value={period.open} disabled={disabled} onChange={(event) => { const periods = item.periods.map((entry, rowIndex) => rowIndex === index ? { ...entry, open: event.target.value } : entry); update(day, { ...item, periods }); }} className="mt-1 min-h-11 w-full rounded border px-3" /></label><label className="text-sm">{index ? 'Second closing' : 'Closes'}<input type="time" aria-label={`${localizedWeekday(day, lang)} period ${index + 1} closes`} value={period.close} disabled={disabled} onChange={(event) => { const periods = item.periods.map((entry, rowIndex) => rowIndex === index ? { ...entry, close: event.target.value } : entry); update(day, { ...item, periods }); }} className="mt-1 min-h-11 w-full rounded border px-3" /></label></div>)}</div>}{!item.closed && item.periods.length === 1 && <button type="button" disabled={disabled} onClick={() => update(day, { ...item, periods: [...item.periods, { open: '', close: '' }] })} className="min-h-11 rounded border px-3 text-sm font-semibold">Add second period</button>}{!item.closed && item.periods.length === 2 && <button type="button" disabled={disabled} onClick={() => update(day, { ...item, periods: [item.periods[0]] })} className="min-h-11 rounded border px-3 text-sm font-semibold">Remove second period</button>}</div><div className="mt-3 flex flex-wrap gap-2">{[['next', 'Copy to next day', [DAYS[(DAYS.indexOf(day) + 1) % 7]]], ['weekdays', 'Copy to weekdays', DAYS.slice(0, 5)], ['all', 'Copy to all days', DAYS]] .map(([id, label, targets]) => <button key={String(id)} type="button" disabled={disabled} onClick={() => copyTo(day, targets as readonly Day[])} className="min-h-10 rounded border px-3 text-xs font-semibold">{String(label)}</button>)}</div></fieldset>; })}</div>
    {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}{message && <p role="status" className="text-sm text-slate-700">{message}</p>}
  </div>;
}
