'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';
import { staffMfaAdminReturnUrl } from '@/lib/staff-mfa-routing';

type SetupStatus = {
  enabled: boolean;
  devices: Array<{ id: number; name: string }>;
  pending_count: number;
  can_add_device: boolean;
  max_devices: number;
  management_verification_required: boolean;
};

type ChallengeStatus = {
  enabled: boolean;
  enforcement_enabled: boolean;
  challenge_required: boolean;
  enrollment_required: boolean;
  can_manage_devices: boolean;
  management_verification_required: boolean;
};

type Stage = 'loading' | 'challenge' | 'manage' | 'confirm' | 'recovery' | 'unauthorized' | 'error';

function csrfToken() {
  return document.cookie.split(';').map((part) => part.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || '';
}

function QrMatrix({ modules }: { modules: boolean[][] }) {
  const size = modules.length;
  return <svg role="img" aria-label="Authenticator setup QR code" viewBox={`0 0 ${size} ${size}`} className="mx-auto h-64 w-64 max-w-full bg-white p-2" shapeRendering="crispEdges">
    {modules.flatMap((row, y) => row.flatMap((filled, x) => filled ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#000" /> : []))}
  </svg>;
}

export default function StaffMFAClient({ lang }: { lang: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('loading');
  const [challenge, setChallenge] = useState<ChallengeStatus | null>(null);
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [deviceId, setDeviceId] = useState<number | null>(null);
  const [deviceName, setDeviceName] = useState('Authenticator 1');
  const [secret, setSecret] = useState('');
  const [qrModules, setQrModules] = useState<boolean[][]>([]);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/security/mfa/challenge/`, { credentials: 'include', cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401 || response.status === 403) { setStage('unauthorized'); return; }
      if (!response.ok) throw new Error(data.detail || 'Staff security status is unavailable. Please try again.');
      const challengeState = data as ChallengeStatus;
      setChallenge(challengeState);
      if (challengeState.challenge_required || challengeState.management_verification_required) { setStage('challenge'); return; }
      const statusResponse = await fetch(`${PUBLIC_API_BASE_URL}/api/security/mfa/enroll/`, { credentials: 'include', cache: 'no-store' });
      const setupState = await statusResponse.json().catch(() => ({}));
      if (!statusResponse.ok) throw new Error(setupState.detail || 'Authenticator settings are unavailable. Please try again.');
      setSetup(setupState as SetupStatus);
      setStage('manage');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff security status is unavailable. Please try again.');
      setStage('error');
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function postJson(path: string, body: Record<string, unknown>) {
    const response = await fetch(`${PUBLIC_API_BASE_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || 'The security request could not be completed. Please try again.');
    return data;
  }

  async function startEnrollment() {
    setBusy(true); setError(''); setMessage('');
    try {
      const data = await postJson('/api/security/mfa/enroll/', { action: 'start', device_name: deviceName });
      setDeviceId(data.device_id);
      setDeviceName(data.device_name || deviceName);
      setSecret(data.secret || '');
      setQrModules(Array.isArray(data.qr_matrix) ? data.qr_matrix : []);
      setCode('');
      setStage('confirm');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to start authenticator setup.'); }
    finally { setBusy(false); }
  }

  async function confirmEnrollment(event: FormEvent) {
    event.preventDefault();
    if (!deviceId) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const data = await postJson('/api/security/mfa/enroll/', { action: 'confirm', device_id: deviceId, code });
      setSecret(''); setQrModules([]); setCode(''); setDeviceId(null);
      if (Array.isArray(data.recovery_codes) && data.recovery_codes.length) {
        setRecoveryCodes(data.recovery_codes);
        setStage('recovery');
        return;
      }
      setMessage('Authenticator added. Keep your recovery codes somewhere safe.');
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The code could not be verified. Please try again.'); }
    finally { setBusy(false); }
  }

  async function cancelEnrollment() {
    setBusy(true); setError('');
    try {
      if (deviceId) await postJson('/api/security/mfa/enroll/', { action: 'cancel', device_id: deviceId });
      setSecret(''); setQrModules([]); setCode(''); setDeviceId(null); setStage('manage');
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to cancel the pending setup.'); }
    finally { setBusy(false); }
  }

  async function verifyChallenge(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      if (recoveryMode) await postJson('/api/security/mfa/recovery/verify/', { recovery_code: code });
      else await postJson('/api/security/mfa/challenge/', { code });
      if (challenge?.enforcement_enabled) {
        const returnPath = new URLSearchParams(window.location.search).get('next');
        const adminReturnUrl = staffMfaAdminReturnUrl(returnPath, window.location.origin);
        if (adminReturnUrl) {
          window.location.assign(adminReturnUrl);
          return;
        }
        router.push(`/${lang}/dashboard`);
      }
      else await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The code is invalid or expired. Check your authenticator and try again.'); }
    finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true); setError('');
    try {
      await postJson('/api/dashboard/logout/', {});
      router.push(`/${lang}/login`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign out. Please try again.');
      setBusy(false);
    }
  }

  async function removeDevice(id: number, name: string) {
    if (!window.confirm(`Remove ${name}? You must keep at least one authenticator.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await postJson('/api/security/mfa/enroll/', { action: 'remove_device', device_id: id });
      setMessage('Authenticator removed. Verify again before changing MFA settings.');
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to remove this authenticator.'); }
    finally { setBusy(false); }
  }

  async function regenerateRecoveryCodes() {
    setBusy(true); setError(''); setMessage('');
    try {
      const data = await postJson('/api/security/mfa/enroll/', { action: 'regenerate_recovery_codes' });
      setRecoveryCodes(Array.isArray(data.recovery_codes) ? data.recovery_codes : []);
      setStage('recovery');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to replace recovery codes.'); }
    finally { setBusy(false); }
  }

  function finishRecoveryCodes() {
    setRecoveryCodes([]);
    setMessage('Your recovery codes are saved. This list will not be shown again.');
    void refresh();
  }

  const title = stage === 'challenge' ? 'Verify your identity' : stage === 'recovery' ? 'Save your recovery codes' : 'Staff authenticator security';

  return <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
    <section className="mx-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <button type="button" onClick={() => void signOut()} disabled={busy} className="inline-flex min-h-11 items-center font-semibold text-blue-700 underline-offset-4 hover:underline disabled:opacity-60">Sign out</button>
      <p className="mt-5 text-xs font-bold uppercase tracking-[0.22em] text-blue-700">ListAcrossEU staff account</p>
      <h1 className="mt-2 text-2xl font-black sm:text-3xl">{title}</h1>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
      {message && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{message}</p>}
      {stage === 'loading' && <p className="mt-6" role="status">Checking your staff security status…</p>}
      {stage === 'error' && <button type="button" onClick={() => void refresh()} className="mt-5 min-h-11 rounded-lg border border-blue-700 px-4 py-2 font-bold text-blue-800 hover:bg-blue-50">Try again</button>}
      {stage === 'unauthorized' && <div className="mt-5 space-y-3"><p className="text-slate-700">Sign in with an authorized staff account to manage authenticator security.</p><Link href={`/${lang}/login?next=/${lang}/staff-mfa`} className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800">Staff sign in</Link></div>}

      {stage === 'manage' && <div className="mt-6 space-y-6">
        <section className="rounded-xl border border-slate-200 p-4 sm:p-5"><h2 className="text-lg font-bold">Registered authenticators</h2>
          {setup?.devices.length ? <ul className="mt-3 space-y-2">{setup.devices.map((device) => <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><span>{device.name}</span>{setup.devices.length > 1 && <button type="button" disabled={busy} onClick={() => void removeDevice(device.id, device.name)} className="min-h-10 rounded-md border border-red-300 px-3 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50">Remove</button>}</li>)}</ul> : <p className="mt-3 text-slate-700">No authenticator is enrolled yet.</p>}
          <p className="mt-3 text-sm text-slate-600">You can add another independent device, up to {setup?.max_devices || 5} total. Each device gets its own setup key.</p>
        </section>
        {setup?.enabled && <section className="space-y-3 rounded-xl border border-slate-200 p-4 sm:p-5"><h2 className="text-lg font-bold">Recovery codes</h2><p className="text-sm leading-6 text-slate-700">Replace the current set if you have lost or used codes. The new set is shown once; all prior codes stop working.</p><button type="button" disabled={busy} onClick={() => void regenerateRecoveryCodes()} className="min-h-11 rounded-lg border border-blue-700 px-4 py-2 font-bold text-blue-800 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50">Replace recovery codes</button></section>}
        <section className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5"><h2 className="text-lg font-bold">Add an authenticator</h2>
          <p className="text-sm leading-6 text-slate-700">Use Google Authenticator or Microsoft Authenticator. Add an account, scan the QR code, then enter the current six-digit code to confirm this device. If scanning is unavailable, enter the setup key manually.</p>
          <label className="block text-sm font-semibold">Device name<input value={deviceName} onChange={(event) => setDeviceName(event.target.value)} maxLength={80} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" autoComplete="off" /></label>
          <button type="button" disabled={busy || setup?.can_add_device === false} onClick={() => void startEnrollment()} className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50">{busy ? 'Preparing…' : setup?.devices.length ? 'Add another device' : 'Set up authenticator'}</button>
          {setup?.can_add_device === false && <p className="text-sm text-amber-800">The device limit has been reached.</p>}
        </section>
      </div>}

      {stage === 'confirm' && <div className="mt-6 space-y-5">
        <ol className="list-inside list-decimal space-y-2 text-sm leading-6 text-slate-700"><li>Open Google Authenticator or Microsoft Authenticator.</li><li>Add an account and scan this QR code. Use the manual setup key if you cannot scan.</li><li>Enter the six-digit code currently shown by the authenticator to verify the setup.</li></ol>
        {qrModules.length > 0 ? <div className="mx-auto w-fit rounded-lg border border-slate-300 bg-white p-2"><QrMatrix modules={qrModules} /></div> : <p role="alert" className="text-sm text-red-700">The QR code could not be displayed. Cancel setup and try again.</p>}
        <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm font-semibold">Manual setup key</p><code className="mt-2 block select-all break-all text-sm tracking-wider">{secret}</code><p className="mt-2 text-xs leading-5 text-slate-600">This private key is shown only during this setup. Do not share it or take a screenshot.</p></div>
        <form onSubmit={confirmEnrollment} className="space-y-4"><label className="block text-sm font-semibold">Six-digit authenticator code<input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg tracking-[0.3em]" /></label><div className="flex flex-wrap gap-3"><button type="submit" disabled={busy || code.length !== 6 || qrModules.length === 0} className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800 disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and enable'}</button><button type="button" disabled={busy} onClick={() => void cancelEnrollment()} className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">Cancel setup</button></div></form>
      </div>}

      {stage === 'challenge' && <form onSubmit={verifyChallenge} className="mt-6 space-y-5">
        <p className="leading-7 text-slate-700">Enter the current six-digit code from your authenticator. If you cannot access any enrolled device, use one unused recovery code.</p>
        <label className="block text-sm font-semibold">{recoveryMode ? 'Recovery code' : 'Authenticator code'}<input required autoFocus inputMode={recoveryMode ? 'text' : 'numeric'} autoComplete={recoveryMode ? 'off' : 'one-time-code'} value={code} onChange={(event) => setCode(recoveryMode ? event.target.value.slice(0, 64) : event.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-lg tracking-wider" /></label>
        <button type="submit" disabled={busy || (!recoveryMode && code.length !== 6)} className="min-h-11 w-full rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800 disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and continue'}</button>
        <button type="button" onClick={() => { setRecoveryMode((mode) => !mode); setCode(''); setError(''); }} className="min-h-11 rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-800 hover:bg-blue-50">{recoveryMode ? 'Use authenticator code' : 'Use a recovery code'}</button>
        <p className="text-sm leading-6 text-slate-600">Each recovery code works once. Replacing this set invalidates all codes from the previous set.</p>
      </form>}

      {stage === 'recovery' && <section className="mt-6 space-y-5">
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4"><h2 className="font-bold text-amber-950">Save these codes now</h2><p className="mt-2 text-sm leading-6 text-amber-900">Each code can be used once if you lose access to your authenticators. This list will not be shown again.</p></div>
        <ol aria-label="One-time recovery codes" className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-4 font-mono text-sm sm:grid-cols-2">{recoveryCodes.map((item) => <li key={item} className="rounded border border-slate-200 bg-white px-3 py-2">{item}</li>)}</ol>
        <button type="button" onClick={finishRecoveryCodes} className="min-h-11 w-full rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800">I saved my recovery codes</button>
      </section>}
    </section>
  </main>;
}
