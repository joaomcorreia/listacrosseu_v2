"use client";

import { useCallback, useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { djangoMutationFetch } from "@/lib/django-mutation";
import { OperationsNavigation } from "@/components/OperationsAreaClient";

type Settings = {
  manual_approval_required: boolean;
  notify_new_account: boolean;
  notify_business_submission: boolean;
  notify_suspicious_registration: boolean;
  admin_recipient: string;
};
type Review = {
  claim_id: number;
  business_id: number | null;
  business_name: string;
  claimant_name: string;
  claimant_email: string;
  status: string;
  claim_verified_at: string | null;
  requires_approval: boolean;
};
type Registration = { user_id: number; email: string; is_active: boolean; created_at: string; claim_ids: number[] };
type QueueResponse = { results?: Review[]; registration?: Registration; detail?: string };

const settingsUrl = `${PUBLIC_API_BASE_URL}/api/operations/business-publication-settings/`;
const queueUrl = `${PUBLIC_API_BASE_URL}/api/operations/business-approvals/`;
const emptySettings: Settings = {
  manual_approval_required: false,
  notify_new_account: false,
  notify_business_submission: false,
  notify_suspicious_registration: false,
  admin_recipient: "",
};

export default function OperationsBusinessApprovalsClient({ lang }: { lang: string }) {
  const [detailQuery, setDetailQuery] = useState("");
  const [queryReady, setQueryReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(emptySettings);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyClaim, setBusyClaim] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [settingsLoadError, setSettingsLoadError] = useState("");
  const [queueLoadError, setQueueLoadError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const userId = params.get("user_id");
    const claimId = params.get("claim");
    setDetailQuery(userId ? `?user_id=${encodeURIComponent(userId)}` : claimId ? `?claim=${encodeURIComponent(claimId)}` : "");
    setQueryReady(true);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setSettingsLoadError("");
    setQueueLoadError("");
    const readEndpoint = async (url: string) => {
      try {
        const response = await fetch(url, { credentials: "include", cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        return { response, body };
      } catch (reason) {
        return { error: reason instanceof Error ? reason.message : "Network request failed." };
      }
    };
    const [settingsResult, queueResult] = await Promise.all([
      readEndpoint(settingsUrl),
      readEndpoint(`${queueUrl}${detailQuery}`),
    ]);

    if ("error" in settingsResult) {
      setSettingsLoadError(`Settings request failed: ${settingsResult.error}`);
    } else if (!settingsResult.response.ok) {
      setSettingsLoadError(`Settings API returned HTTP ${settingsResult.response.status}: ${settingsResult.body.detail || "Unable to load settings."}`);
    } else {
      setSettings({ ...emptySettings, ...(settingsResult.body.settings || {}) });
    }

    if ("error" in queueResult) {
      setQueueLoadError(`Approvals queue request failed: ${queueResult.error}`);
    } else if (!queueResult.response.ok) {
      setQueueLoadError(`Approvals queue API returned HTTP ${queueResult.response.status}: ${queueResult.body.detail || "Unable to load approvals."}`);
    } else {
      const queueBody = queueResult.body as QueueResponse;
      setReviews(queueBody.results || []);
      setRegistration(queueBody.registration || null);
    }
    setLoading(false);
  }, [detailQuery]);

  useEffect(() => { if (queryReady) void load(); }, [load, queryReady]);

  async function saveSettings() {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await djangoMutationFetch(settingsUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Unable to save settings.");
      setSettings({ ...emptySettings, ...body.settings });
      setMessage("Business approval and notification settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function decide(claimId: number, action: "approve" | "reject") {
    setBusyClaim(claimId);
    setMessage("");
    setError("");
    try {
      const response = await djangoMutationFetch(queueUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claim_id: claimId, action }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || `Unable to ${action} this submission.`);
      setMessage(action === "approve" ? "Submission approved and published." : "Submission rejected and kept unpublished.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Unable to ${action} this submission.`);
    } finally {
      setBusyClaim(null);
    }
  }

  const toggle = (key: keyof Settings, value: boolean) => setSettings((current) => ({ ...current, [key]: value }));

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-900 sm:p-6"><div className="mx-auto max-w-[1600px]">
    <header className="mb-6"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">ListAcrossEU / Internal</p><h1 className="mt-1 text-3xl font-bold tracking-tight">Business approvals & notifications</h1><p className="mt-1 text-sm text-slate-600">Control publication of new listings and private Operations alerts.</p></header>
    <OperationsNavigation lang={lang} active="Business Approvals & Notifications" />
    {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {settingsLoadError && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{settingsLoadError} Settings cannot be saved until they load successfully. <button type="button" onClick={() => void load()} className="ml-2 font-bold underline">Retry settings and queue</button></p>}
    {queueLoadError && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{queueLoadError}</p>}
    {message && <p role="status" className="mb-4 rounded border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    {registration && <section className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-5"><h2 className="text-lg font-bold">Account registration record #{registration.user_id}</h2><p className="mt-2 text-sm">Email: {registration.email}</p><p className="text-sm">Created: {new Date(registration.created_at).toLocaleString()} · {registration.is_active ? "Active" : "Inactive"}</p><p className="text-sm">Linked claim IDs: {registration.claim_ids.length ? registration.claim_ids.join(", ") : "None"}</p></section>}

    <section aria-labelledby="publication-settings-title" className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 id="publication-settings-title" className="text-xl font-bold">Publication and email settings</h2><p className="mt-1 max-w-3xl text-sm text-slate-600">Approval requirements are captured when each new business is submitted. Turning approval off never publishes older pending submissions.</p></div><button type="button" onClick={() => void saveSettings()} disabled={saving || loading || Boolean(settingsLoadError)} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save settings"}</button></div>
      <label className="mt-5 flex max-w-4xl gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"><input type="checkbox" checked={settings.manual_approval_required} onChange={(event) => toggle("manual_approval_required", event.target.checked)} className="mt-1 h-4 w-4" /><span><strong>Require manual approval for new business listings</strong><span className="mt-1 block text-sm text-slate-700">When enabled, new listings remain unpublished until email verification, moderation checks and staff approval are complete.</span></span></label>
      <div className="mt-6 grid gap-4 lg:grid-cols-2"><label className="block text-sm font-semibold">Administrator recipient<input type="email" autoComplete="off" value={settings.admin_recipient} onChange={(event) => setSettings((current) => ({ ...current, admin_recipient: event.target.value }))} className="mt-1 block w-full rounded border border-slate-300 px-3 py-2" placeholder="admin@example.com" /><span className="mt-1 block text-xs font-normal text-slate-500">Stored in the private Operations settings record and sent only server-side.</span></label>
        <div className="grid gap-2 sm:grid-cols-2">{([["notify_new_account", "Notify on new account registration"], ["notify_business_submission", "Notify on new business submission"], ["notify_suspicious_registration", "Notify on registration requiring review"]] as const).map(([key, label]) => <label key={key} className="flex items-start gap-2 rounded border border-slate-200 p-3 text-sm"><input type="checkbox" checked={settings[key]} onChange={(event) => toggle(key, event.target.checked)} className="mt-0.5 h-4 w-4" /><span>{label}</span></label>)}</div>
      </div><p className="mt-3 text-xs text-slate-500">All notification switches default off. Review notifications currently fire for category suggestions that require staff moderation. Delivery is idempotent and failures do not undo registration.</p>
    </section>

    <section aria-labelledby="pending-approvals-title" className="rounded-xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 p-5"><h2 id="pending-approvals-title" className="text-xl font-bold">Pending approvals</h2><p className="mt-1 text-sm text-slate-600">Only verified new-business submissions awaiting staff approval are actionable here.</p></div>
      {loading ? <p className="p-6 text-sm text-slate-500">Loading approvals…</p> : queueLoadError ? <p className="p-6 text-sm text-red-800">Approval queue is unavailable.</p> : reviews.length ? <div className="divide-y divide-slate-200">{reviews.map((review) => <article key={review.claim_id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"><div><h3 className="font-bold">{review.business_name} <span className="font-normal text-slate-500">(business #{review.business_id}, claim #{review.claim_id})</span></h3><p className="mt-1 text-sm text-slate-700">{review.claimant_name} · {review.claimant_email}</p><p className="mt-1 text-xs text-slate-500">Verified {review.claim_verified_at ? new Date(review.claim_verified_at).toLocaleString() : ""}</p></div>{review.status === "pending" && review.requires_approval ? <div className="flex flex-wrap gap-2"><button type="button" disabled={busyClaim === review.claim_id} onClick={() => void decide(review.claim_id, "approve")} className="rounded bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busyClaim === review.claim_id ? "Working…" : "Approve & publish"}</button><button type="button" disabled={busyClaim === review.claim_id} onClick={() => void decide(review.claim_id, "reject")} className="rounded border border-red-300 px-4 py-2 text-sm font-bold text-red-800 disabled:opacity-50">Reject</button></div> : <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize">{review.status.replaceAll("_", " ")}</span>}</article>)}</div> : <p className="p-6 text-sm text-slate-600">No verified submissions are awaiting approval.</p>}
    </section>
  </div></main>;
}
