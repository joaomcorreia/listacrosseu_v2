'use client';

import { useEffect, useState } from 'react';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

type Announcement = {
  enabled: boolean;
  id: number;
  revision: number;
  support_email: string;
  content: { title: string; intro: string; listing: string; email_notice: string; support: string; thanks: string; signature: string };
};

const dismissLabels: Record<string, string> = {
  en: 'Dismiss announcement', nl: 'Melding sluiten', pt: 'Fechar aviso',
  fr: 'Fermer l’annonce', es: 'Cerrar aviso', de: 'Hinweis schließen',
};

export default function CustomerDashboardAnnouncement({ lang }: { lang: string }) {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const language = lang.toLowerCase().split('-')[0];
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/announcement/?lang=${encodeURIComponent(language)}`, {
      credentials: 'include', cache: 'no-store', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return null;
      return await response.json() as Announcement;
    }).then(value => {
      if (controller.signal.aborted || !value?.enabled) return;
      setAnnouncement(value);
      const key = `listacrosseu-dashboard-announcement:${value.id}:${value.revision}`;
      try {
        setVisible(window.localStorage.getItem(key) !== 'dismissed');
      } catch {
        setVisible(true);
      }
    }).catch(() => undefined);
    return () => controller.abort();
  }, [lang]);

  if (!announcement?.enabled || !visible) return null;
  const copy = announcement.content;
  const dismiss = dismissLabels[lang.toLowerCase().split('-')[0]] || dismissLabels.en;
  const dismissalKey = `listacrosseu-dashboard-announcement:${announcement.id}:${announcement.revision}`;

  return <aside aria-labelledby="platform-announcement-title" role="status" className="relative mx-4 mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 pr-14 text-slate-900 shadow-sm sm:mx-6 sm:mt-6 sm:p-6 sm:pr-16">
    <button type="button" aria-label={dismiss} title={dismiss} onClick={() => {
      try { window.localStorage.setItem(dismissalKey, 'dismissed'); } catch { /* Dismiss for this view if storage is unavailable. */ }
      setVisible(false);
    }} className="absolute right-3 top-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-2xl font-semibold text-slate-700 hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 sm:right-4 sm:top-4">×</button>
    <h2 id="platform-announcement-title" className="text-lg font-bold sm:text-xl">{copy.title}</h2>
    <div className="mt-3 space-y-3 text-sm leading-6 sm:text-base">
      <p>{copy.intro}</p>
      <p>{copy.listing}</p>
      <p>{copy.email_notice}</p>
      <p>{copy.support} <a className="font-semibold text-blue-800 underline" href={`mailto:${announcement.support_email}`}>{announcement.support_email}</a>.</p>
      <p>{copy.thanks}</p>
    </div>
    <p className="mt-4 font-semibold">{copy.signature}</p>
  </aside>;
}
