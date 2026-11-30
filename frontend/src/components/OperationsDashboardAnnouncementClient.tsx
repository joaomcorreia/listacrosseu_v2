'use client';

import { useEffect, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { djangoMutationFetch } from '@/lib/django-mutation';
import { OperationsNavigation } from '@/components/OperationsAreaClient';

const locales = [
  ['en', 'English'], ['nl', 'Dutch'], ['pt', 'Portuguese'],
  ['fr', 'French'], ['es', 'Spanish'], ['de', 'German'],
] as const;
const fields = [
  ['title', 'Heading'], ['intro', 'Update details'], ['listing', 'Published listing'],
  ['email_notice', 'Email notice'], ['support', 'Support introduction'],
  ['thanks', 'Thank you'], ['signature', 'Signature'],
] as const;
type LocaleCopy = Record<(typeof fields)[number][0], string>;
type Announcement = { enabled: boolean; revision: number; support_email: string; translations: Record<string, LocaleCopy> };

export default function OperationsDashboardAnnouncementClient({ lang }: { lang: string }) {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`${PUBLIC_API_BASE_URL}/api/operations/dashboard-announcement/`, { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
          if (!cancelled) setAuthorized(false);
          return null;
        }
        if (!response.ok) throw new Error(body.detail || 'Unable to load the announcement.');
        if (!cancelled) { setAuthorized(true); setAnnouncement(body as Announcement); }
        return body;
      })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Unable to load the announcement.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  function updateLocale(language: string, field: keyof LocaleCopy, value: string) {
    setAnnouncement(current => current ? {
      ...current,
      translations: { ...current.translations, [language]: { ...current.translations[language], [field]: value } },
    } : current);
  }

  async function save() {
    if (!announcement || saving) return;
    setSaving(true); setMessage(''); setError('');
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/operations/dashboard-announcement/`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: announcement.enabled, support_email: announcement.support_email, translations: announcement.translations }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || 'Unable to save the announcement.');
      setAnnouncement(body as Announcement);
      setMessage('Announcement saved. A new revision will be shown again to customers who dismissed the previous one.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the announcement.');
    } finally { setSaving(false); }
  }

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px]">
    <header className="mb-6"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Customer dashboard announcement</h1><p className="mt-1 text-sm text-slate-600">Edit the temporary notice shown inside authenticated customer dashboards. No email is sent.</p></header>
    <OperationsNavigation lang={lang} active="Dashboard Announcement" />
    {authorized === false ? <section className="rounded-lg border border-red-200 bg-white p-8 text-center"><h2 className="font-bold">Operations access required</h2><p className="mt-2 text-sm text-slate-600">This control is available to staff accounts only.</p></section> : loading ? <p>Loading announcement…</p> : announcement && <>
      <section className="mb-5 flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" checked={announcement.enabled} onChange={event => setAnnouncement(current => current ? { ...current, enabled: event.target.checked } : current)} className="h-5 w-5" />Show announcement to customers</label>
        <label className="w-full text-sm font-semibold sm:max-w-sm">Support email<input type="email" value={announcement.support_email} onChange={event => setAnnouncement(current => current ? { ...current, support_email: event.target.value } : current)} className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3" /></label>
      </section>
      <div className="grid gap-4 xl:grid-cols-2">{locales.map(([code, name]) => <section key={code} className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-lg font-bold">{name}</h2>
        {fields.map(([field, label]) => <label key={field} className="block text-sm font-semibold">{label}
          {field === 'title' || field === 'signature' ? <input value={announcement.translations[code]?.[field] || ''} onChange={event => updateLocale(code, field, event.target.value)} className="mt-1 block min-h-10 w-full rounded border border-slate-300 px-3 font-normal" /> : <textarea value={announcement.translations[code]?.[field] || ''} onChange={event => updateLocale(code, field, event.target.value)} rows={field === 'intro' || field === 'email_notice' ? 3 : 2} className="mt-1 block w-full rounded border border-slate-300 p-3 font-normal leading-6" />}
        </label>)}
      </section>)}</div>
      {message && <p role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
      {error && <p role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      <button type="button" onClick={() => void save()} disabled={saving} className="mt-5 min-h-11 rounded bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 disabled:opacity-50">{saving ? 'Saving…' : 'Save announcement'}</button>
    </>}
  </div></main>;
}
