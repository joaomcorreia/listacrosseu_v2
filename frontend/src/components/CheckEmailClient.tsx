'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { djangoMutationFetch } from '@/lib/django-mutation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { getTranslations } from '@/i18n/translations';

export default function CheckEmailClient({ lang }: { lang: string }) {
  const params = useSearchParams();
  const t = getTranslations(lang);
  const copy = t.forms.claimForm;
  const email = params.get('email') || '';
  const next = params.get('next');
  const verification = params.get('verification');
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState(60);
  useEffect(() => {
    const interval = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(interval);
  }, []);

  async function resend() {
    if (sending || remaining > 0) return;
    setSending(true);
    setMessage('');
    setMessageError(false);
    try {
      const response = await djangoMutationFetch(`${PUBLIC_API_BASE_URL}/api/account/resend-verification/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      const data = await response.json().catch(() => ({}));
      if (response.ok || response.status === 429 || response.status === 503) setRemaining(Math.max(1, Number(data.retry_after || response.headers.get('Retry-After')) || 60));
      setMessageError(!response.ok);
      setMessage(data.detail || (response.ok ? 'Verification requested. Check your inbox and spam folder.' : t.messages.error));
    } catch {
      setMessageError(true);
      setMessage(t.messages.error);
    } finally {
      setSending(false);
    }
  }

  return <main className="mx-auto max-w-xl px-6 py-16"><section className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm"><h1 className="text-3xl font-black">Check your email</h1><p className="mt-4 leading-7 text-slate-700">Your verification link is for <strong className="break-all">{email || copy.fields.email}</strong>. Check your inbox and spam folder. You do not need to register again.</p>{verification === 'verification_resent' && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-800">A new verification email was sent to this address.</p>}<button type="button" onClick={resend} disabled={!email || sending || remaining > 0} className="mt-6 rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">{sending ? 'Sending…' : remaining > 0 ? `Resend in ${remaining}s` : copy.actions.resendVerification}</button>{message && <p className={`mt-3 text-sm ${messageError ? 'text-red-700' : 'text-emerald-700'}`} role="status">{message}</p>}<div className="mt-6 flex flex-wrap gap-4 text-sm"><Link className="font-semibold text-blue-700" href={`/${lang}/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>{t.nav.login}</Link></div></section></main>;
}
