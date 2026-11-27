'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from '@/components/NavigationLink';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { localizedAuthPath } from '@/lib/localized-routes';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { getTranslations } from '@/i18n/translations';
import { isStaffMfaRequiredResponse } from '@/lib/staff-mfa-routing';

function csrfToken() { return document.cookie.split(';').map((value) => value.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || ''; }

export default function AuthPageClient({ lang, mode }: { lang: string; mode: 'login' | 'signup' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = getTranslations(lang);
  const copy = t.forms.claimForm;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [csrf, setCsrf] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const requestedNext = searchParams.get('next');
  const nextPath = requestedNext && requestedNext.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : `/${lang}/dashboard`;

  useEffect(() => {
    try { const pending = JSON.parse(sessionStorage.getItem('listacrosseu-pending-listing') || '{}'); if (mode === 'signup' && pending.email) setEmail(pending.email); } catch { /* malformed continuation is ignored */ }
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store' }).then(async (response) => { const data = await response.json().catch(() => ({})); if (data.csrfToken) setCsrf(data.csrfToken); }).catch(() => undefined);
  }, [mode]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    let pendingToken = '';
    try { const claim = JSON.parse(sessionStorage.getItem('listacrosseu-pending-claim') || '{}'); pendingToken = claim.claimToken || ''; if (!pendingToken) pendingToken = JSON.parse(sessionStorage.getItem('listacrosseu-pending-listing') || '{}').pendingToken || ''; } catch { /* malformed continuation is ignored */ }
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { method: mode === 'signup' ? 'PUT' : 'POST', credentials: 'include', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf || csrfToken() }, body: JSON.stringify({ email: email.trim(), ...(mode === 'login' ? { password } : {}), ...(pendingToken ? { pending_token: pendingToken } : {}) }) });
      if (response.ok) { const data = await response.json().catch(() => ({})); if (mode === 'signup') { window.location.href = `/${lang}/check-email?email=${encodeURIComponent(email)}${nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''}`; return; } try { sessionStorage.removeItem('listacrosseu-pending-claim'); } catch { /* ignore storage failures */ } window.location.href = data.staff_mfa_required ? `/${lang}/staff-mfa` : nextPath; return; }
      const data = await response.json().catch(() => ({}));
      if (mode === 'login' && isStaffMfaRequiredResponse(response.status, data)) {
        router.replace(`/${lang}/staff-mfa`);
        return;
      }
      setError(data.detail || t.messages.error);
    } catch { setError(t.messages.error); }
    setLoading(false);
  }

  const title = mode === 'login' ? t.nav.login : copy.actions.createAccount;
  const subtitle = mode === 'login' ? copy.actions.openDashboard : copy.actions.claimAndManage;
  return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6"><section className="w-full max-w-md rounded-xl bg-white p-8 text-slate-900 shadow"><Link className="text-sm font-semibold text-blue-700 hover:text-blue-900" href={`/${lang}`}>← Back to ListAcrossEU</Link><p className="mt-5 text-xs font-bold uppercase tracking-[0.25em] text-blue-700">ListAcrossEU</p><h1 className="mt-2 text-3xl font-black text-slate-900">{title}</h1><p className="mt-2 text-slate-600">{subtitle}</p><form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-semibold text-slate-700">{copy.fields.email}<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white p-2 font-normal text-slate-900 placeholder:text-slate-500" /></label>{mode === 'login' ? <label className="block text-sm font-semibold text-slate-700">{copy.fields.password}<input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white p-2 font-normal text-slate-900 placeholder:text-slate-500" /></label> : <p className="text-sm text-slate-600">You will create your password after verifying your email.</p>}{error && <p className="text-sm text-red-700">{error}{error.toLowerCase().includes('verify') && <><br /><Link className="font-semibold text-blue-700" href={`${localizedAuthPath(lang, 'check-email')}?email=${encodeURIComponent(email)}`}>{copy.actions.resendVerification}</Link></>}</p>}<button disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-60">{loading && <Loader2 className="h-4 w-4" />}{mode === 'login' ? t.nav.login : copy.actions.createAccount}</button></form>{mode === 'login' && <Link className="mt-4 inline-block text-sm font-semibold text-blue-700" href={localizedAuthPath(lang, 'forgot-password')}>{copy.actions.forgotPassword}</Link>}<p className="mt-6 text-sm text-slate-600">{mode === 'login' ? <>{copy.actions.needAccount} <Link className="font-semibold text-blue-700" href={localizedAuthPath(lang, 'signup')}>{copy.actions.createAccount}</Link></> : <>{copy.actions.alreadyRegistered} <Link className="font-semibold text-blue-700" href={localizedAuthPath(lang, 'login')}>{t.nav.login}</Link></>}</p></section></main>;
}
