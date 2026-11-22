"use client";

import { useEffect, useState } from 'react';
import { OperationsNavigation } from '@/components/OperationsAreaClient';
import { djangoMutationFetch } from '@/lib/django-mutation';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

type Template = { key: string; display_name: string; subject: string; text_body: string; enabled: boolean; updated_at: string | null; variables: Record<string, string> };
type Preview = { subject: string; text_body: string; using_default: boolean };
const endpoint = `${PUBLIC_API_BASE_URL}/api/operations/email-templates/`;

export default function OperationsEmailTemplatesClient({ lang }: { lang: string }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [draft, setDraft] = useState<Template | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { credentials: 'include', cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error([401, 403].includes(response.status) ? 'Staff access required. Sign in with an administrator account.' : 'Unable to load email templates.');
      const rows: Template[] = await response.json(); setTemplates(rows); setDraft(rows[0] || null);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  const stored = templates.find((item) => item.key === draft?.key);
  const dirty = !!draft && !!stored && (draft.subject !== stored.subject || draft.text_body !== stored.text_body || draft.enabled !== stored.enabled);
  function update(values: Partial<Template>) { setDraft((current) => current ? { ...current, ...values } : null); setPreview(null); setMessage(''); }
  function select(key: string) {
    if (dirty && !window.confirm('Discard unsaved template changes?')) return;
    setDraft(templates.find((item) => item.key === key) || null); setPreview(null); setError(''); setMessage('');
  }
  async function action(name: 'preview' | 'save' | 'reset' | 'test') {
    if (!draft || busy) return;
    if (name === 'reset' && !window.confirm('Replace this saved customization with the original default?')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const body = name === 'reset' ? {} : { subject: draft.subject, text_body: draft.text_body, enabled: draft.enabled, ...(name === 'test' ? { recipient } : {}) };
      const response = await djangoMutationFetch(`${endpoint}${draft.key}/${name}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || Object.values(result).flat().join(' ') || 'The action failed.');
      if (name === 'preview') setPreview(result);
      else if (name === 'save' || name === 'reset') {
        setTemplates((rows) => rows.map((item) => item.key === result.key ? result : item)); setDraft(result); setPreview(null);
        setMessage(name === 'save' ? 'Template saved.' : 'Default template restored and saved.');
      } else setMessage(result.detail);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The action failed.'); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6">
    <header className="mb-6"><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">ListAcross EU / Operations</p><h1 className="mt-1 text-3xl font-bold">Email Templates</h1><p className="mt-2 text-sm text-slate-600">Manage transactional plain-text email content. Verification resend uses the account verification template. Sender and delivery settings stay unchanged.</p></header>
    <OperationsNavigation lang={lang} active="Email Templates" />
    {loading && <p role="status">Loading email templates...</p>}
    {error && <p role="alert" className="my-4 rounded border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
    {message && <p role="status" className="my-4 text-green-800">{message}</p>}
    {draft && <div className="space-y-5 rounded-lg border bg-white p-4 sm:p-6">
      <fieldset disabled={busy}>
        <legend className="font-semibold">Templates ({templates.length})</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((item) => <label key={item.key} className={`flex cursor-pointer items-center gap-2 rounded border p-3 text-sm ${draft.key === item.key ? 'border-blue-700 bg-blue-50 font-semibold' : 'border-slate-200'}`}>
            <input type="radio" name="email-template" value={item.key} checked={draft.key === item.key} onChange={() => select(item.key)} />
            {item.display_name}
          </label>)}
        </div>
      </fieldset>
      <p className="break-all text-sm text-slate-600">Key: <code>{draft.key}</code> | Last updated: {draft.updated_at || 'Code default (not customized)'}{dirty ? ' | Unsaved changes' : ''}</p>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block font-semibold">Subject<input aria-label="Subject" className="mt-2 block w-full rounded border p-2 font-normal" value={draft.subject} maxLength={255} onChange={(event) => update({ subject: event.target.value })} /></label>
        <label className="block font-semibold">Plain-text body<textarea aria-label="Plain-text body" className="mt-2 block w-full rounded border p-3 font-mono text-sm font-normal" rows={12} maxLength={20000} value={draft.text_body} onChange={(event) => update({ text_body: event.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={(event) => update({ enabled: event.target.checked })} />Use this customization</label>
        <p className="text-sm text-slate-600">When unchecked, emails still send using the original code default. Preview and test use that fallback too.</p>
        <details open><summary className="font-semibold">Available variables</summary><ul className="mt-2 space-y-2 text-sm">{Object.entries(draft.variables).map(([name, description]) => <li key={name}><code className="rounded bg-slate-100 px-2 py-1">{'{{' + name + '}}'}</code> - {description}</li>)}</ul><p className="mt-3 text-sm text-slate-600">Plain text only. No template code, conditions, filters or expressions. Preview uses sample data, not real account tokens.</p></details>
        <div className="flex flex-wrap gap-3"><button onClick={() => void action('preview')} className="rounded border px-4 py-2">Preview</button><button onClick={() => void action('save')} className="rounded bg-blue-700 px-4 py-2 font-semibold text-white">Save</button><button onClick={() => void action('reset')} className="rounded border px-4 py-2">Reset to default</button></div>
        <div className="flex flex-wrap items-end gap-3 border-t pt-4"><label className="flex-1 text-sm font-semibold">Test recipient<input type="email" value={recipient} onChange={(event) => setRecipient(event.target.value)} className="mt-2 block w-full rounded border p-2 font-normal" placeholder="An inbox you control" /></label><button disabled={!recipient} onClick={() => void action('test')} className="rounded border px-4 py-2 disabled:opacity-40">Send test email</button></div>
        <p className="text-sm text-slate-600">Test emails are marked [TEST], use safe sample links, and do not save your edits. Limited to 10 tests per hour per staff account.</p>
      </fieldset>
      {preview && <section aria-label="Email preview" className="rounded border bg-slate-50 p-4"><h2 className="font-semibold">Preview{preview.using_default ? ' - code default' : ''}</h2><p className="mt-3 break-words font-semibold">{preview.subject}</p><pre className="mt-3 whitespace-pre-wrap break-words font-sans">{preview.text_body}</pre></section>}
    </div>}
  </main>;
}
