'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { getTranslations } from '@/i18n/translations';

export default function AccountVerificationClient({ lang }: { lang: string }) {
  const params = useSearchParams();
  const t = getTranslations(lang);
  const copy = t.messages.verify;
  const token = params.get('token');
  const [state, setState] = useState<'loading' | 'success' | 'error'>('loading');
  const [email, setEmail] = useState('');
  const [businessId, setBusinessId] = useState<number | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordSetupRequired, setPasswordSetupRequired] = useState(false);
  const [staffMfaRequired, setStaffMfaRequired] = useState(false);
  const [message, setMessage] = useState('');

  const verificationRequest = useRef<{ token: string; result: Promise<Response> } | null>(null);

  useEffect(() => {
    if (!token) { setState('error'); setMessage(copy.missingToken); return; }
    let cancelled = false;
    if (verificationRequest.current?.token !== token) {
      verificationRequest.current = { token, result: fetch(`${PUBLIC_API_BASE_URL}/api/account/verify/?token=${encodeURIComponent(token)}`, { credentials: 'include' }) };
    }
    verificationRequest.current.result
      .then((response) => response.clone())
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || copy.failed);
        if (cancelled) return;
        setEmail(data.email || ''); setBusinessId(data.business_id || null); setAuthenticated(Boolean(data.authenticated)); setPasswordSetupRequired(Boolean(data.password_setup_required)); setStaffMfaRequired(Boolean(data.staff_mfa_required)); setState('success');
      })
      .catch((error) => { if (cancelled) return; setState('error'); setMessage(error instanceof Error ? error.message : copy.failed); });
    return () => { cancelled = true; };
  }, [token, copy.failed, copy.missingToken]);

  const next = businessId ? `/${lang}/dashboard?business=${businessId}${passwordSetupRequired ? '&setup=password' : ''}` : `/${lang}/dashboard${passwordSetupRequired ? '?setup=password' : ''}`;
  const continuation = authenticated ? staffMfaRequired ? `/${lang}/staff-mfa` : next : `/${lang}/login?next=${encodeURIComponent(next)}`;
  const continuationLabel = authenticated && staffMfaRequired ? 'Continue to staff MFA' : authenticated && passwordSetupRequired ? t.forms.claimForm.actions.createPassword : authenticated ? t.nav.dashboard : t.nav.login;
  const successMessage = businessId ? copy.success : 'Your email address is verified.';
  const title = state === 'success' ? successMessage : state === 'loading' ? copy.loading : copy.failed;

  return <main className="mx-auto max-w-xl px-6 py-16"><section className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm"><h1 className="text-3xl font-black">{title}</h1>{state === 'loading' && <p className="mt-4 text-slate-600">{copy.subtitle}</p>}{state === 'error' && <p className="mt-4 text-red-700">{message}</p>}{state === 'success' && <><p className="mt-4 leading-7 text-slate-700">{successMessage}{email ? ` (${email})` : ''}</p><Link href={continuation} className="mt-6 inline-flex rounded-lg bg-blue-700 px-5 py-3 font-bold text-white">{continuationLabel}</Link></>}</section></main>;
}
