'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Eye, EyeOff, Loader2, Save } from 'lucide-react';
import { CUSTOMER_GENERATED_WEBSITES_ENABLED, PUBLIC_API_BASE_URL } from '@/lib/env.public';
import ClaimedListingRenderer from '@/components/business/ClaimedListingRenderer';
import SpokenLanguagePicker from '@/components/business/SpokenLanguagePicker';
import CountrySelectWithAdd, { type SelectableCountry } from '@/components/business/CountrySelectWithAdd';
import SinglePageMicroSiteEditor, { type EditorSaveStatus } from '@/components/dashboard/SinglePageMicroSiteEditor';
import OwnerDashboardSidebar, { type OwnerMicroSiteSection } from '@/components/dashboard/OwnerDashboardSidebar';
import DashboardMicroSiteEditor from '@/components/dashboard/DashboardMicroSiteEditor';
import ClaimedBusinessCard from '@/components/ClaimedBusinessCard';
import DashboardFooter from '@/components/dashboard/DashboardFooter';
import CustomerDashboardAnnouncement from '@/components/dashboard/CustomerDashboardAnnouncement';
import EditMicrositePage from './EditMicrositePage';
import { resolveOwnerMicroSiteSection } from '@/lib/owner-microsite-navigation';
import OwnerLanguagesPage from './OwnerLanguagesPage';
import GeneratedWebsiteRenderer from '@/components/premium/GeneratedWebsiteRenderer';
import GeneratedWebsiteCreationExperience from '@/components/premium/GeneratedWebsiteCreationExperience';
import FreeBusinessOnboardingForm from '@/components/FreeBusinessOnboardingForm';
import type { GeneratedWebsite } from '@/components/premium/generated-page-schema';
import { GENERATED_PAGE_TEMPLATES, resolveGeneratedTemplateId } from '@/components/premium/generated-page-registry';
import { getBusinessCanonicalPath } from '@/lib/businessUrls';
import { getDashboardUiCopy, getGeneratedWebsiteUiCopy } from '@/i18n/translations';
import { resolveBackgroundUploadUrl } from '@/lib/microsite-background';
import { getRegistrationFormCopy } from '@/i18n/registration-form-copy';

type Option = { id: number; name: string; localized_name?: string; code?: string; slug?: string; country?: { id: number } };
type DashboardPanel = 'edit-microsite' | 'overview' | 'languages' | 'claimed-listing' | 'list-business' | 'generated-website' | 'settings' | 'domain-new' | 'domain-connect';
type BusinessLimit = { count: number; limit: number | null; allowed: boolean; exempt?: boolean; unlimited?: boolean; error?: string };

export type DashboardBusiness = import('@/lib/micrositeVideos').MicroSiteExtras & {
  generated_draft_editor_url?: string;
  id: number;
  name: string;
  slug: string;
  tier: string;
  is_published: boolean;
  phone: string;
  email: string;
  contact_email?: string;
  whatsapp_number?: string;
  languages?: string[];
  source_content_language?: string;
  website: string;
  description: string;
  section_1_title?: string;
  description_2?: string;
  section_2_title?: string;
  description_3?: string;
  section_3_title?: string;
  microsite_section_titles?: Record<string, string>;
  microsite_menu_labels?: Record<string, string>;
  why_choose_reasons?: string[];
  owner_name: string;
  region: string;
  business_type: string;
  logo_url: string;
  image_url: string;
  background_image?: string;
  gallery_images?: string[];
  about_image?: string;
  about_image_disabled?: boolean;
  overlay_color?: string;
  overlay_opacity?: number;
  card_background_color?: string;
  card_text_color?: string;
  card_secondary_text_color?: string;
  address: string;
  address_line1: string;
  postal_code: string;
  canonical_path: string;
  category_id?: number;
  additional_category_ids?: Array<number | string>;
  category_suggestion?: string;
  city_id?: number | null;
  city_name?: string;
  country_id?: number;
  country: { id: number; name: string; slug: string; code?: string; localized_name?: string } | null;
  city: { id: number; name: string; slug: string } | null;
  category: { id: number; name: string; slug: string } | null;
  additional_categories?: Array<{ id?: number; name: string; localized_name?: string }>;
  visibility: Record<string, boolean>;
  claim_status: 'pending' | 'verified' | 'expired';
  password_setup_required?: boolean;
  claimed_listing_status?: 'draft' | 'published';
  pending_category_suggestion?: string;
  category_is_public?: boolean;
  claimed_listing_published?: boolean;
  claimed_listing_draft?: Record<string, unknown>;
  accent_color?: string;
  generated_website?: {
    status: string;
    page_title: string;
    target_location: string;
    trial: { status?: string; started_at?: string | null; ends_at?: string | null };
    public_url?: string;
    template_id?: string;
    template_variant?: string;
    website?: GeneratedWebsite['website'];
  };
  microsite_backgrounds?: Record<string, string>;
  microsite_appearance?: Record<string, { background_image?: string; background_color?: string; overlay_color?: string; overlay_opacity?: number; border_color?: string }>;
  microsite_defaults?: Record<string, import('@/lib/micrositeAppearance').PublishedMicrositeAppearance>;
  services?: Array<{ name?: string; description?: string }>;
  products?: Array<{ id?: string; name?: string; description?: string }>;
  microsite_services?: Array<{ id?: string; name?: string; description?: string }>;
  opening_hours?: Array<{ day?: string; hours?: string }>;
  microsite_timezone?: string;
  faq_items?: Array<{ id?: string; question?: string; answer?: string }>;
  section_enabled?: Record<string, boolean>;
  microsite_page_order?: import('@/lib/microsite-page-order').MicrositePageId[] | null;
  microsite_page_order_default?: import('@/lib/microsite-page-order').MicrositePageId[];
  microsite_contact_map_enabled?: boolean;
  microsite_contact_qr_enabled?: boolean;
  physical_locations?: Array<{ id: number; country_id: number; city_id: number; country: { name: string }; city: { name: string }; label?: string; address?: string; postal_code?: string }>;
  service_areas?: Array<{ id: number; country_id?: number | null; city_id?: number | null; country?: { name: string } | null; city?: { name: string } | null; label?: string }>;
};

function EmptyDashboardState({ lang }: { lang: string }) {
  return <section className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
    <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">{d(lang, 'overview')}</p>
    <h1 className="mt-2 text-3xl font-black text-slate-900">Dashboard</h1>
    <p className="mt-4 text-lg font-semibold text-slate-800">You don’t have any businesses linked to your account.</p>
    <div className="mt-6"><a href={`/${lang}/dashboard?section=list-business`} className="rounded bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800">List a business</a></div>
  </section>;
}

function CreateBusinessDashboardPanel({ lang, canAdd }: { lang: string; canAdd: boolean }) {
  if (!canAdd) return <section className="max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm"><h1 className="text-2xl font-black text-slate-900">Business limit reached</h1><p className="mt-3 text-slate-700">You can manage up to 3 businesses with one ListAcrossEU account. Remove an existing business before adding another one.</p></section>;
  return <section className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">Dashboard</p><h1 className="mt-2 text-3xl font-black text-slate-900">List a business</h1><p className="mt-3 max-w-2xl text-slate-600">Create another business listing using your signed-in account.</p></header><FreeBusinessOnboardingForm lang={lang} dashboardMode /></section>;
}

function DeleteAccountDialog({ onDelete, onKeep, deleting }: { onDelete: () => void; onKeep: () => void; deleting: boolean }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
    <section role="dialog" aria-modal="true" aria-labelledby="delete-account-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
      <h2 id="delete-account-title" className="text-xl font-black text-slate-900">Cancel your ListAcrossEU account?</h2>
      <p className="mt-3 text-slate-600">This permanently deletes your account and cannot be undone.</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onKeep} disabled={deleting} className="rounded border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">Keep my account</button>
        <button type="button" onClick={onDelete} disabled={deleting} className="rounded bg-red-700 px-4 py-2 font-bold text-white hover:bg-red-800 disabled:opacity-60">{deleting ? 'Deleting…' : 'Delete my account'}</button>
      </div>
    </section>
  </div>;
}

const defaultVisibility = { owner_name: false, email: false, phone: true, website: true, city: true, region: true, country: true };
function canonicalDashboardBusiness(value: DashboardBusiness): DashboardBusiness {
  return { ...value, visibility: { ...defaultVisibility, ...value.visibility } };
}
const passwordSetupRequired = false;
function hasGeneratedWebsiteAccess(business: DashboardBusiness | null) {
  return CUSTOMER_GENERATED_WEBSITES_ENABLED && Boolean(business);
}
function d(lang: string | undefined, key: string) { return getDashboardUiCopy(lang || 'en')[key] || key; }

function GeneratedWebsiteComingSoon({ needsPasswordSetup = false, lang = 'en' }: { needsPasswordSetup?: boolean; lang?: string }) {
  const copy = getGeneratedWebsiteUiCopy(lang);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">{copy.product}</p>
      <h2 className="mt-1 text-2xl font-black text-slate-900">{copy.website}</h2>
      <p className="mt-3 text-sm leading-6 text-slate-600">{copy.comingSoon}</p>
      {needsPasswordSetup && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="font-bold">Create your password</span> to keep access to your account after this session.{' '}
          <a href="?section=password" className="font-bold text-amber-800 underline">Set it now</a>
        </p>
      )}
    </section>
  );
}
function hasPublishedClaimedListing(business: DashboardBusiness | null) {
  // A directory listing can be public while its claimed presentation is
  // still a draft. Prefer the serializer's claimed-public flag and retain
  // the claimed container status for older dashboard payloads.
  return Boolean(business?.claimed_listing_published === true || business?.claimed_listing_status === 'published');
}
function csrfToken() {
  return document.cookie.split(';').map((value) => value.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || '';
}

function Building2Placeholder() {
  return <span className="text-xs font-bold text-slate-400">Logo</span>;
}

function VisibilityToggle({ field, value, onChange }: { field: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-slate-500">
      <input type="checkbox" className="sr-only" checked={value} onChange={(event) => onChange(event.target.checked)} />
      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full border ${value ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-300 bg-slate-50 text-slate-400'}`} aria-hidden="true">
        {value ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
      </span>
      <span className="sr-only">Show {field} on listing</span>
    </label>
  );
}

function Field({ label, value, onChange, visibilityField, visibility, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; visibilityField?: string; visibility: Record<string, boolean>; type?: string }) {
  return <label className="block text-xs font-semibold text-slate-700"><span className="mb-1 flex items-center justify-between gap-2">{label}{visibilityField && <VisibilityToggle field={label} value={visibility[visibilityField] !== false} onChange={(next) => onChange(`__visibility:${visibilityField}:${next}`)} />}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600" /></label>;
}

function SelectField({ label, value, options, onChange, visibilityField, visibility, onVisibilityChange }: { label: string; value: number | ''; options: Option[]; onChange: (value: number) => void; visibilityField?: string; visibility?: Record<string, boolean>; onVisibilityChange?: (value: boolean) => void }) {
  return <label className="block text-xs font-semibold text-slate-700"><span className="mb-1 flex items-center justify-between gap-2">{label}{visibilityField && visibility && onVisibilityChange && <VisibilityToggle field={label} value={visibility[visibilityField] !== false} onChange={onVisibilityChange} />}</span><select value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"><option value="">Select {label.toLowerCase()}</option>{options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
}

function StatusBadge({ children, tone = 'green' }: { children: React.ReactNode; tone?: 'green' | 'slate' }) {
  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ${tone === 'green' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
      <Check className="h-4 w-4" />
      {children}
    </span>
  );
}

function MarketplaceGroup({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="rounded-xl border border-slate-300 bg-slate-50 p-4 sm:p-6">
      <h3 className="mb-4 text-lg font-black uppercase tracking-wide text-slate-800">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item} className="flex min-h-24 items-end rounded-lg border-2 border-slate-300 bg-white p-3 text-sm font-bold text-slate-700">{item}</div>
        ))}
      </div>
    </section>
  );
}

function Benefit({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="font-black text-slate-900">{title}</h3>
      <p className="mt-1 text-sm leading-5 text-slate-600">{children}</p>
    </div>
  );
}

function Comparison({ title, subtitle, items }: { title: string; subtitle: string; items: string[] }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <h3 className="font-black text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
      <ul className="mt-3 space-y-1 text-sm text-slate-700">
        {items.map((item) => <li key={item}>• {item}</li>)}
      </ul>
    </div>
  );
}

function GeneratedWebsiteUpgradePanel({ startTrial, trialStarting }: { startTrial: () => void; trialStarting: boolean }) {
  return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Product 2</p><h2 className="mt-2 text-2xl font-black text-slate-900">Create your Generated Website</h2><p className="mt-2 text-lg font-bold text-slate-700">Edit and preview before payment and publishing.</p><p className="mt-2 text-sm leading-6 text-slate-600">Use the information already in your listing and expand it into a website built around your services, locations and customers.</p></div><div className="mt-6 grid gap-3 sm:grid-cols-2"><Benefit title="Dedicated service pages">Give important services their own content instead of squeezing everything into one listing.</Benefit><Benefit title="Target different locations">Create content for cities, regions or countries where you actually provide services, without implying a physical location.</Benefit><Benefit title="More room for your business">Add more images, services, contact information and richer content beyond the postcard.</Benefit><Benefit title="Built for visibility">Use proper page titles, descriptions and structured SEO for more opportunities to be discovered, without promising rankings.</Benefit></div><div className="mt-6 grid gap-3 md:grid-cols-2"><Comparison title="Claimed Listing" subtitle="Your business postcard inside ListAcrossEU" items={['Business identity', 'Contact information', 'Short description', 'Languages', 'Visual postcard presentation']} /><Comparison title="Generated Website" subtitle="A fuller online presence with more room to grow" items={['Services', 'Richer content', 'Images', 'Location-focused content', 'Multiple sections/pages as supported']} /></div><div className="mt-6 flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-black text-slate-900">Create a private website preview</p><p className="mt-1 text-sm text-slate-600">We will use the information already in your listing. Choose a template and edit the preview before payment and publishing.</p></div><button type="button" onClick={startTrial} disabled={trialStarting} className="shrink-0 rounded bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-60">{trialStarting ? 'Creating preview...' : 'Create my website preview'}</button></div></section>;
}

function GeneratedWebsitePreviewSection(_props: { business: DashboardBusiness; lang?: string; createPreview: () => void; startTrial: () => void; creating: boolean }) {
  return null;
}

// Dashboard-side website preview section. Generated Website rendering remains delegated to GeneratedWebsiteRenderer.
function LegacyWebsitePreviewPanel({ business, lang = 'en', createPreview, startTrial, creating, templateOverride }: { business: DashboardBusiness; lang?: string; createPreview: () => void; startTrial: () => void; creating: boolean; templateOverride?: 'classic-business' | 'service-pro' }) {
  const website = business.generated_website?.website;
  const currentTemplate = resolveGeneratedTemplateId(business.generated_website?.template_id);
  const [selectedTemplate, setSelectedTemplate] = useState<'classic-business' | 'service-pro'>(currentTemplate === 'service-pro' ? 'service-pro' : 'classic-business');
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateMessage, setTemplateMessage] = useState('');
  useEffect(() => { setSelectedTemplate(currentTemplate === 'service-pro' ? 'service-pro' : 'classic-business'); }, [business.id, currentTemplate]);
  async function changeTemplate(next: 'classic-business' | 'service-pro') {
    if (next === selectedTemplate || templateSaving) return;
    setSelectedTemplate(next);
    setTemplateSaving(true);
    setTemplateMessage('');
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${business.id}/website/`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() }, body: JSON.stringify({ template_id: next }) });
    if (!response.ok) { setSelectedTemplate(currentTemplate === 'service-pro' ? 'service-pro' : 'classic-business'); setTemplateMessage('Unable to save the template selection.'); } else setTemplateMessage('Template saved.');
    setTemplateSaving(false);
  }
  const initial: GeneratedWebsite | null = website ? { business_id: business.id, business_slug: business.slug, business_name: business.name, template_id: templateOverride || selectedTemplate, template_variant: typeof website.template_variant === 'string' ? website.template_variant : 'variant-1', website } : null;
  return <><section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Product 2</p>{initial ? <><h2 className="mt-2 text-2xl font-black text-slate-900">Generated Website</h2><p className="mt-2 text-sm leading-6 text-slate-600">Edit your preview, switch between Classic Business and Service Pro, then proceed to payment and publishing.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Website 1 Language</p><p className="mt-1 text-lg font-black text-slate-900">€9.95 <span className="text-sm font-semibold">+ VAT / month</span></p></div><div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Website 4 Languages</p><p className="mt-1 text-lg font-black text-slate-900">€14.95 <span className="text-sm font-semibold">+ VAT / month</span></p></div></div><button type="button" onClick={startTrial} disabled={creating} className="mt-4 rounded bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-60">Proceed to Payment and Publish</button></> : <><h2 className="mt-2 text-2xl font-black text-slate-900">Upgrade to a full website</h2><p className="mt-2 text-lg font-bold text-slate-700">Turn your listing into a complete business website.</p><p className="mt-2 text-sm leading-6 text-slate-600">Use the information already in your listing and expand it into a website built around your services, locations and customers.</p></>}</div>{!initial && <div className="mt-6 flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-black text-slate-900">Create a private website preview</p><p className="mt-1 text-sm text-slate-600">We will use the information already in your listing. The preview remains editable until payment and publishing.</p></div><button type="button" onClick={createPreview} disabled={creating} className="shrink-0 rounded bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-60">{creating ? 'Creating preview...' : 'Create my website preview'}</button></div>}</section>{initial && <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><GeneratedWebsiteRenderer initial={initial} businessId={String(business.id)} lang={lang} privatePreview /></section>}</>;
}

export default function DashboardPageClient({ lang, initialBusinessId, initialPanel = 'overview', initialMicroSiteSection = 'business', passwordSetupRequired = false, generatedEngineEnabled = false }: { lang: string; initialBusinessId?: number; initialPanel?: DashboardPanel; initialMicroSiteSection?: OwnerMicroSiteSection; passwordSetupRequired?: boolean; generatedEngineEnabled?: boolean }) {
  const router = useRouter();
  const [businesses, setBusinesses] = useState<DashboardBusiness[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<DashboardBusiness | null>(null);
  const [categoryOptions, setCategoryOptions] = useState<Option[]>([]);
  const [countryOptions, setCountryOptions] = useState<Option[]>([]);
  const [cityOptions, setCityOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [trialStarting, setTrialStarting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [micrositeSection, setMicrositeSection] = useState<OwnerMicroSiteSection>(initialMicroSiteSection);
  const [panel, setPanel] = useState<DashboardPanel>(initialPanel);
  const [setupRequired, setSetupRequired] = useState(passwordSetupRequired);
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [logoUploading, setLogoUploading] = useState(false);
  const [csrfValue, setCsrfValue] = useState('');
  const [authenticatedEmail, setAuthenticatedEmail] = useState('');
  const [emptyAccount, setEmptyAccount] = useState(false);
  const [confirmAccountDeletion, setConfirmAccountDeletion] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [businessLimit, setBusinessLimit] = useState<BusinessLimit | null>(null);

  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => { const data = await response.json().catch(() => ({})); const authenticated = data?.authenticated === true; const accountEmail = authenticated && typeof data.user?.email === 'string' ? data.user.email.trim() : ''; if (data.csrfToken) setCsrfValue(data.csrfToken); setAuthenticatedEmail(accountEmail); setIsStaff(authenticated && Boolean(data.user?.is_staff || data.user?.is_superuser)); if (data.password_setup_required) { setSetupRequired(true); setPanel('settings'); } return fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/`, { credentials: 'include', cache: 'no-store' }); })
      .then(async (response) => { if (response.status === 401 || response.status === 403) throw new Error('AUTH_REQUIRED'); if (!response.ok) throw new Error('LOAD_FAILED'); return response.json(); })
      .then((data) => {
        const items = data.results || [];
        setBusinessLimit(data.business_limit || { count: items.length, limit: 3, allowed: items.length < 3 });
        if (!items.length) { setBusinesses([]); setSelectedId(null); setForm(null); setEmptyAccount(true); return; }
        setEmptyAccount(false);
        setBusinesses(items);
        const initial = items.find((item: DashboardBusiness) => item.id === initialBusinessId)
          ?? (initialBusinessId !== undefined ? null : items[0]);
        setSelectedId(initial?.id ?? null);
        setForm(initial ? canonicalDashboardBusiness(initial) : null);
      })
      .catch((reason) => { setAuthenticatedEmail(''); setIsStaff(false); if (reason.message === 'AUTH_REQUIRED') { window.location.href = `/${lang}/login?next=/${lang}/dashboard`; return; } setError(d(lang, 'dashboardLoadError')); })
      .finally(() => setLoading(false));
  }, [lang, initialBusinessId, initialPanel]);

  useEffect(() => {
    Promise.all([fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-categories/`, { cache: 'no-store' }).then((response) => response.json()), fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-cities/`).then((response) => response.json()), fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-countries/`, { cache: 'no-store' }).then((response) => response.json())]).then(([categories, cities, countries]) => { setCategoryOptions(Array.isArray(categories) ? categories : categories.value || categories.results || []); setCityOptions(Array.isArray(cities) ? cities : cities.value || cities.results || []); setCountryOptions(Array.isArray(countries) ? countries : countries.value || countries.results || []); }).catch(() => undefined);
  }, []);

  const selected = useMemo(() => businesses.find((item) => item.id === selectedId) || null, [businesses, selectedId]);


  useEffect(() => {
    if (form?.category && !categoryOptions.some((option) => option.id === form.category?.id)) {
      setCategoryOptions((items) => [...items, { id: form.category!.id, name: `${form.category!.name} (currently unpublished)` }]);
    }
  }, [form, categoryOptions]);

  const updateField = (field: keyof DashboardBusiness, value: string) => {
    if (!form) return;
    if (value.startsWith('__visibility:')) { const [, key, next] = value.split(':'); setForm({ ...form, visibility: { ...form.visibility, [key]: next === 'true' } }); return; }
    setForm({ ...form, [field]: value });
  };
  const updateVisibility = (field: string, value: boolean) => { if (form) setForm({ ...form, visibility: { ...form.visibility, [field]: value } }); };

  async function saveChanges(): Promise<void> {
    if (!form || saving) return;
    const wasPublished = hasPublishedClaimedListing(form);
    setSaving(true); setMessage(''); setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/draft/`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfValue || csrfToken() }, body: JSON.stringify({ name: form.name, category_id: form.category_id, country_id: form.country_id || form.country?.id, additional_category_ids: form.additional_category_ids || [], category_suggestion: form.category_suggestion || '', city_id: form.city_id ?? null, city_name: form.city_name || '', business_type: form.business_type, phone: form.phone, contact_email: form.contact_email, whatsapp_number: form.whatsapp_number, languages: form.languages || [], description: form.description, about_rich: form.about_rich, why_choose_items: form.why_choose_items, microsite_videos: form.microsite_videos, microsite_featured_video_id: form.microsite_featured_video_id, youtube_channel_url: form.youtube_channel_url, videos_section_title: form.videos_section_title, section_1_title: form.section_1_title || '', description_2: form.description_2 || '', section_2_title: form.section_2_title || '', description_3: form.description_3 || '', section_3_title: form.section_3_title || '', microsite_section_titles: form.microsite_section_titles || {}, microsite_menu_labels: form.microsite_menu_labels || {}, why_choose_reasons: form.why_choose_reasons || [], owner_name: form.owner_name, email: form.email, website: form.website, logo_url: form.logo_url, image_url: form.image_url, background_image: form.background_image, gallery_images: form.gallery_images || [], about_image: form.about_image || '', about_image_disabled: Boolean(form.about_image_disabled), microsite_contact_map_enabled: form.microsite_contact_map_enabled, microsite_contact_qr_enabled: form.microsite_contact_qr_enabled, services: form.services || [], products: form.products || [], microsite_services: form.microsite_services || [], opening_hours: form.opening_hours || [], microsite_timezone: form.microsite_timezone || "", faq_items: form.faq_items || [], section_enabled: form.section_enabled || {}, microsite_page_order: form.microsite_page_order, microsite_backgrounds: form.microsite_backgrounds || {}, microsite_appearance: form.microsite_appearance || {}, overlay_color: form.overlay_color, overlay_opacity: form.overlay_opacity, accent_color: form.accent_color, card_background_color: form.card_background_color, card_text_color: form.card_text_color, card_secondary_text_color: form.card_secondary_text_color, region: form.region, address: form.address, address_line1: form.address_line1, postal_code: form.postal_code, source_content_language: form.source_content_language || "auto", visibility: form.visibility }) });
      if (response.ok) { const updated = canonicalDashboardBusiness(await response.json()); setForm(updated); setBusinesses((items) => items.map((item) => item.id === updated.id ? updated : item)); setMessage(wasPublished ? d(lang, 'draftSavedPublish') : d(lang, 'draftSaved')); } else { await response.json().catch(() => ({})); setError(d(lang, 'saveFailed')); throw new Error('DRAFT_SAVE_FAILED'); }
    } finally {
      setSaving(false);
    }
  }
  async function resetMicrositeAppearance(section: string): Promise<void> {
    if (!form || saving) throw new Error('DRAFT_SAVE_IN_PROGRESS');
    setSaving(true); setMessage(''); setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/draft/`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfValue || csrfToken() }, body: JSON.stringify({ reset_appearance_section: section }) });
      if (!response.ok) throw new Error('APPEARANCE_RESET_FAILED');
      setMessage('Section appearance reset to the current Operations defaults.');
    } catch {
      setError('Could not reset this section. Please try again.');
      throw new Error('APPEARANCE_RESET_FAILED');
    } finally { setSaving(false); }
  }
  async function publishClaimedListing(unpublish = false): Promise<void> {
    if (!form || saving) return;
    const wasPublished = hasPublishedClaimedListing(form);
    setSaving(true); setMessage(''); setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/${unpublish ? 'unpublish' : 'publish'}/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data && typeof data === 'object' && 'detail' in data ? data.detail : null;
        const detailText = typeof detail === 'string'
          ? detail.trim()
          : Array.isArray(detail)
            ? detail.map(String).join(' ')
            : detail && typeof detail === 'object'
              ? Object.entries(detail).flatMap(([field, messages]) => Array.isArray(messages)
                ? messages.map((message) => String(field) + ': ' + String(message))
                : typeof messages === 'string' ? [String(field) + ': ' + messages] : []).join(' ')
              : '';
        const categoryUnavailable = detailText.toLowerCase().includes('published canonical category');
        setError(categoryUnavailable ? d(lang, 'publishCategoryUnavailable') : detailText || d(lang, 'publishFailed'));
        return;
      }
      const updated = canonicalDashboardBusiness(data);
      setForm(updated); setBusinesses((items) => items.map((item) => item.id === updated.id ? updated : item)); setMessage(unpublish ? 'MicroSite unpublished.' : wasPublished ? d(lang, 'changesPublished') : d(lang, 'listingPublished'));
    } catch {
      setError(d(lang, 'publishFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!form || !file) return;
    setLogoUploading(true); setError(''); const body = new FormData(); body.append('logo', file);
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/logo/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() }, body });
    const data = await response.json().catch(() => ({})); if (response.ok) { setForm((current) => current ? { ...current, logo_url: data.logo_url || '' } : current); setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, logo_url: data.logo_url || '' } : item)); } else setError(d(lang, 'uploadFailed')); setLogoUploading(false);
  }
  async function removeLogo() {
    if (!form) return;
    setLogoUploading(true); setError(''); const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/logo/`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrfToken() } });
    await response.json().catch(() => ({})); if (response.ok) { setForm((current) => current ? { ...current, logo_url: '' } : current); setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, logo_url: '' } : item)); } else setError(d(lang, 'removePhotoFailed')); setLogoUploading(false);
  }
  async function uploadBackground(file: File | undefined, section = 'business') {
    if (!form || !file) return;
    setLogoUploading(true); setError('');
    const body = new FormData();
    body.append('background', file);
    body.append('section', section);
    try {
      // Keep uploads same-origin so the Next development proxy forwards the
      // multipart request and browser session/CSRF cookies consistently.
      const response = await fetch(`/api/dashboard/businesses/${form.id}/claimed-listing/background/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() }, body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = typeof data.detail === 'string' ? data.detail.trim().slice(0, 240) : '';
        setError(detail || `${d(lang, 'backgroundUploadFailed')} (HTTP ${response.status})`);
        return;
      }
      const backgroundImage = resolveBackgroundUploadUrl(data, section);
      if (!backgroundImage) {
        setError(d(lang, 'backgroundUploadNoUrl'));
        return;
      }
      // Apply only the uploaded background. Other unsaved editor changes must
      // remain in memory when the upload response arrives.
      setForm((current) => current ? { ...current, ...(section === 'business' ? { background_image: backgroundImage } : { microsite_backgrounds: { ...(current.microsite_backgrounds || {}), [section]: backgroundImage }, microsite_appearance: { ...(current.microsite_appearance || {}), [section]: { ...(current.microsite_appearance?.[section] || {}), background_image: backgroundImage, background_mode: 'image' } } }) } : current);
      setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, ...(section === 'business' ? { background_image: backgroundImage } : { microsite_backgrounds: { ...(item.microsite_backgrounds || {}), [section]: backgroundImage }, microsite_appearance: { ...(item.microsite_appearance || {}), [section]: { ...(item.microsite_appearance?.[section] || {}), background_image: backgroundImage, background_mode: 'image' } } }) } : item));
    } catch {
      setError(d(lang, 'backgroundUploadFailed'));
    } finally {
      setLogoUploading(false);
    }
  }
  async function removeBackground(section = 'business') {
    if (!form) return;
    setLogoUploading(true); setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/background/?section=${encodeURIComponent(section)}`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() } });
      if (!response.ok) { setError(d(lang, 'removePhotoFailed')); return; }
      const clearSection = (current: DashboardBusiness): DashboardBusiness => {
        if (section === 'business') return { ...current, background_image: '' };
        const backgrounds = { ...(current.microsite_backgrounds || {}) }; delete backgrounds[section];
        const appearances = { ...(current.microsite_appearance || {}) };
        if (appearances[section]) { const appearance = { ...appearances[section] }; delete appearance.background_image; if (Object.keys(appearance).length) appearances[section] = appearance; else delete appearances[section]; }
        return { ...current, microsite_backgrounds: backgrounds, microsite_appearance: appearances };
      };
      setForm((current) => current ? clearSection(current) : current);
      setBusinesses((items) => items.map((item) => item.id === form.id ? clearSection(item) : item));
    } catch { setError(d(lang, 'removePhotoFailed')); } finally { setLogoUploading(false); }
  }
  async function uploadGallery(slot: number, file: File | undefined) {
    if (!form || !file) return;
    setLogoUploading(true); setError('');
    const body = new FormData(); body.append('slot', String(slot)); body.append('image', file);
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/gallery/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() }, body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(d(lang, 'uploadFailed')); return; }
      const galleryImages = Array.isArray(data.gallery_images) ? data.gallery_images : [];
      setForm((current) => current ? { ...current, gallery_images: galleryImages } : current);
      setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, gallery_images: galleryImages } : item));
    } catch { setError(d(lang, 'uploadFailed')); } finally { setLogoUploading(false); }
  }
  async function uploadAboutImage(file: File | undefined) {
    if (!form || !file) return;
    setLogoUploading(true); setError('');
    const body = new FormData(); body.append('image', file);
    try {
      const response = await fetch(`/api/dashboard/businesses/${form.id}/claimed-listing/about-image/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() }, body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(d(lang, 'uploadFailed')); return; }
      const aboutImage = data.about_image || data.claimed_listing_draft?.about_image || '';
      setForm((current) => current ? { ...current, about_image: aboutImage, about_image_disabled: false } : current);
      setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, about_image: aboutImage, about_image_disabled: false } : item));
    } catch { setError(d(lang, 'uploadFailed')); } finally { setLogoUploading(false); }
  }
  async function removeAboutImage() {
    if (!form) return;
    setLogoUploading(true); setError('');
    try {
      const response = await fetch(`/api/dashboard/businesses/${form.id}/claimed-listing/about-image/`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() } });
      if (!response.ok) { setError(d(lang, 'removePhotoFailed')); return; }
      setForm((current) => current ? { ...current, about_image_disabled: true } : current);
      setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, about_image_disabled: true } : item));
    } catch { setError(d(lang, 'removePhotoFailed')); } finally { setLogoUploading(false); }
  }
  async function removeGallery(slot: number) {
    if (!form) return;
    setLogoUploading(true); setError('');
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/claimed-listing/gallery/?slot=${slot}`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() } });
    const data = await response.json().catch(() => ({}));
    if (response.ok) { const galleryImages = Array.isArray(data.gallery_images) ? data.gallery_images : []; setForm((current) => current ? { ...current, gallery_images: galleryImages } : current); setBusinesses((items) => items.map((item) => item.id === form.id ? { ...item, gallery_images: galleryImages } : item)); } else setError(d(lang, 'removePhotoFailed'));
    setLogoUploading(false);
  }
  async function logout() {
    try {
      // Refresh the token immediately before the state-changing request. The
      // verification/password setup flow can rotate the session and CSRF
      // cookie while this dashboard remains mounted.
      const authResponse = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store' });
      const authData = await authResponse.json().catch(() => ({}));
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/logout/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': authData.csrfToken || csrfValue || csrfToken() } });
      if (response.ok) {
        window.location.href = `/${lang}`;
        return;
      }
      setError(d(lang, 'logoutFailed'));
    } catch {
      setError(d(lang, 'logoutFailed'));
    }
  }
  async function deleteAccount() {
    if (deletingAccount) return;
    setDeletingAccount(true);
    setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/account/`, { method: 'DELETE', credentials: 'include', headers: { 'X-CSRFToken': csrfValue || csrfToken() } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof data.detail === 'string' ? data.detail : 'Unable to delete your account. Please try again.');
        setDeletingAccount(false);
        return;
      }
      window.location.href = `/${lang}?account_deleted=1`;
    } catch {
      setError('Unable to delete your account. Please try again.');
      setDeletingAccount(false);
    }
  }
  async function changePassword(event: React.FormEvent) { event.preventDefault(); setMessage(''); setError(''); try { const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/password/`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfValue || csrfToken() }, body: JSON.stringify(passwords) }); const data = await response.json().catch(() => ({})); if (!response.ok) { setError(typeof data.detail === 'string' ? data.detail : d(lang, 'passwordChangeFailed')); return; } setPasswords({ current_password: '', new_password: '', confirm_password: '' }); if (setupRequired && selectedId) { setSetupRequired(false); setPanel('claimed-listing'); router.replace(`/${lang}/dashboard?business=${selectedId}&section=claimed-listing`); return; } setMessage(d(lang, 'passwordChanged')); } catch { setError(d(lang, 'passwordChangeFailed')); } }

  function selectPanel(next: DashboardPanel) {
    const url = new URL(window.location.href);
    url.searchParams.set('section', next);
    if (selectedId) url.searchParams.set('business', String(selectedId));
    window.location.assign(url);
  }
  function selectMicroSection(section: OwnerMicroSiteSection) {
    const url = new URL(window.location.href);
    url.searchParams.set('section', 'edit-microsite');
    if (selectedId) url.searchParams.set('business', String(selectedId));
    url.searchParams.set('micrositeSection', section);
    window.history.pushState(null, '', url);
    setMicrositeSection(section);
  }
  useEffect(() => {
    const restore = () => setMicrositeSection(resolveOwnerMicroSiteSection(new URLSearchParams(location.search).get('micrositeSection')));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  async function createWebsitePreview() {
    if (!form || trialStarting) return;
    const firstCreation = !form.generated_website?.website;
    if (firstCreation && typeof window !== 'undefined') window.sessionStorage.setItem(`generated-website-creation:${form.id}`, 'pending');
    setTrialStarting(true); setError('');
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${form.id}/website/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfToken() } });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const updated = { ...form, generated_website: { status: data.website?.status || 'draft', page_title: data.website?.page_title || form.name, target_location: data.website?.target_location || '', trial: data.website?.trial || { status: 'not_started', started_at: null, ends_at: null }, website: data.website } };
      setForm(updated);
      setBusinesses((items) => items.map((item) => item.id === updated.id ? updated : item));
    } else {
      if (firstCreation && typeof window !== 'undefined') window.sessionStorage.removeItem(`generated-website-creation:${form.id}`);
      setError(d(lang, 'websitePreviewCreateFailed'));
    }
    setTrialStarting(false);
  }

  function proceedToPayment() {
    setMessage(d(lang, 'paymentNext'));
  }

  if (loading) return <div className="flex min-h-screen items-center justify-center bg-slate-100 text-slate-700"><Loader2 className="mr-2 h-5 w-5 animate-spin" />{d(lang, 'dashboardLoading')}</div>;
  if (error && !form) return <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6"><div className="max-w-md rounded-xl bg-white p-8 text-center shadow"><h1 className="text-2xl font-bold text-slate-900">{d(lang, 'dashboardTitle')}</h1><p className="mt-3 text-slate-600">{error}</p>{error.includes('sign in') && <a className="mt-6 inline-flex rounded bg-blue-700 px-4 py-2 font-semibold text-white" href={`/${lang}/login`}>{d(lang, 'signIn')}</a>}<a className="ml-2 mt-6 inline-flex rounded border border-slate-300 px-4 py-2 font-semibold text-slate-700" href={`/${lang}`}>{d(lang, 'returnHome')}</a></div></div>;

  const generatedAccess = hasGeneratedWebsiteAccess(form);
  const openListing = () => { if (form && form.is_published) window.open(getBusinessCanonicalPath(form, lang), '_blank', 'noopener,noreferrer'); else if (form) setError(d(lang, 'notPublishedPublic')); };
  return <div className="dashboard-shell flex min-h-screen bg-slate-100 text-slate-900"><OwnerDashboardSidebar lang={lang} businesses={businesses} selectedBusinessId={selectedId} panel={panel} isStaff={isStaff} microSiteSection={micrositeSection} onLogout={() => { void logout(); }} /><main className={`min-h-screen min-w-0 flex-1 px-4 pb-8 pt-16 lg:px-10 lg:pt-8 ${panel === 'generated-website' ? 'dashboard-website-main' : ''}`}><CustomerDashboardAnnouncement lang={lang} /><div className={panel === 'edit-microsite' ? 'max-w-none' : 'mx-auto max-w-6xl'}>{businessLimit && !businessLimit.exempt && <p className="mb-4 text-sm font-semibold text-slate-600">Businesses: {businessLimit.count} of {businessLimit.limit}</p>}{emptyAccount && panel !== 'settings' && panel !== 'list-business' ? <EmptyDashboardState lang={lang} /> : panel === 'settings' ? <SettingsPanel email={authenticatedEmail} onEmailChanged={setAuthenticatedEmail} passwords={passwords} setPasswords={setPasswords} changePassword={changePassword} setup={setupRequired} lang={lang} message={message} error={error} onCancelAccount={() => setConfirmAccountDeletion(true)} isStaff={isStaff} /> : panel === 'list-business' ? <CreateBusinessDashboardPanel lang={lang} canAdd={businessLimit?.allowed !== false} /> : panel === 'languages' ? (selected ? <OwnerLanguagesPage key={selected.id} business={selected} lang={lang} csrfToken={csrfValueOrCookie} onSourceSaved={(language) => setBusinesses(items => items.map(item => item.id === selected.id ? { ...item, source_content_language: language } : item))} /> : <p role="alert">Business unavailable. Select one of your businesses.</p>) : panel === 'edit-microsite' ? (form ? <EditMicrositePage key={form.id} business={form} lang={lang} saving={saving} uploading={logoUploading} save={saveChanges} publish={()=>publishClaimedListing()} unpublish={()=>publishClaimedListing(true)} notice={message} published={hasPublishedClaimedListing(form)} publicHref={getBusinessCanonicalPath(form, lang)} publishError={error} setBusiness={update=>setForm(current=>current ? update(current) : current)} uploadBackground={uploadBackground} removeBackground={removeBackground} resetAppearance={resetMicrositeAppearance} activeSection={micrositeSection} onSectionChange={selectMicroSection} /> : <p role="alert">Business unavailable.</p>) : panel === 'claimed-listing' ? <ClaimedListingPanelFields key={form?.id} lang={lang} form={form} categoryOptions={categoryOptions} countryOptions={countryOptions} cityOptions={cityOptions} onCountryCreated={(country) => setCountryOptions((items) => items.some((item) => item.id === country.id) ? items : [...items, country])} updateField={updateField} updateVisibility={updateVisibility} setForm={setForm} saveChanges={saveChanges} saving={saving} message={message} error={error} logoUploading={logoUploading} uploadLogo={uploadLogo} removeLogo={removeLogo} uploadBackground={uploadBackground} openListing={openListing} /> : panel === 'generated-website' ? <GeneratedWebsiteComingSoon lang={lang} needsPasswordSetup={setupRequired} /> : panel === 'domain-new' ? <DomainComingSoonPanel lang={lang} connect={false} /> : panel === 'domain-connect' ? <DomainComingSoonPanel lang={lang} connect /> : <OverviewPanel lang={lang} form={form} generatedAccess={generatedAccess} setPanel={selectPanel} openListing={openListing} createPreview={createWebsitePreview} startTrial={proceedToPayment} trialStarting={trialStarting} />}</div><DashboardFooter lang={lang} /></main>{confirmAccountDeletion && <DeleteAccountDialog onDelete={deleteAccount} onKeep={() => setConfirmAccountDeletion(false)} deleting={deletingAccount} />}</div>;
}

function AccountSettingsPanel({ email, onEmailChanged, passwords, setPasswords, changePassword, setup, lang = 'en', message, error }: { email: string; onEmailChanged: (email: string) => void; passwords: { current_password: string; new_password: string; confirm_password: string }; setPasswords: (value: { current_password: string; new_password: string; confirm_password: string }) => void; changePassword: (event: React.FormEvent) => void; setup?: boolean; lang?: string; message?: string; error?: string }) {
  const [editingEmail, setEditingEmail] = useState(false);
  const [nextEmail, setNextEmail] = useState(email);
  const [emailPassword, setEmailPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  async function saveEmail(event: React.FormEvent) {
    event.preventDefault(); setEmailError(''); setEmailMessage(''); setSavingEmail(true);
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/email/`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken() }, body: JSON.stringify({ email: nextEmail, current_password: emailPassword }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setEmailError(typeof data.detail === 'string' ? data.detail : 'Unable to change account email.'); return; }
      const saved = String(data.email || nextEmail).trim(); onEmailChanged(saved); setNextEmail(saved); setEmailPassword(''); setEditingEmail(false); setEmailMessage('Account email changed.');
    } catch { setEmailError('Unable to change account email. Please try again.'); } finally { setSavingEmail(false); }
  }
  return <section className="max-w-2xl space-y-6"><header><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">Settings</p><h1 className="mt-2 text-3xl font-black text-slate-900">Settings</h1></header><section className="rounded-xl bg-white p-6 shadow"><h2 className="text-xl font-black text-slate-900">Account</h2><p className="mt-4 text-sm font-semibold text-slate-600">Email</p><p data-testid="authenticated-account-email" className="mt-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-900">{email || '—'}</p>{!editingEmail ? <button type="button" onClick={() => { setNextEmail(email); setEmailMessage(''); setEditingEmail(true); }} className="mt-3 cursor-pointer rounded border border-blue-700 px-3 py-2 text-sm font-bold text-blue-700">Change email</button> : <form onSubmit={saveEmail} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"><label className="block text-sm font-semibold text-slate-700">New account email<input type="email" required value={nextEmail} onChange={(event) => setNextEmail(event.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 font-normal" autoComplete="email" /></label><label className="block text-sm font-semibold text-slate-700">Current password<input type="password" required value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 font-normal" autoComplete="current-password" /></label>{emailError && <p role="alert" className="text-sm font-semibold text-red-700">{emailError}</p>}<div className="flex flex-wrap gap-2"><button type="submit" disabled={savingEmail} className="cursor-pointer rounded bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">{savingEmail ? 'Saving...' : 'Save email'}</button><button type="button" onClick={() => { setEditingEmail(false); setEmailError(''); }} className="cursor-pointer rounded border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700">Cancel</button></div></form>}{emailMessage && <p aria-live="polite" className="mt-3 text-sm font-semibold text-emerald-700">{emailMessage}</p>}</section><section className="rounded-xl bg-white p-6 shadow"><h2 className="text-xl font-black text-slate-900">Security</h2><h3 className="mt-4 text-base font-bold text-slate-800">{setup ? d(lang, 'createPassword') : 'Change password'}</h3>{error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}{message && <p aria-live="polite" className="mt-3 text-sm font-semibold text-emerald-700">{message}</p>}<PasswordForm passwords={passwords} setPasswords={setPasswords} changePassword={changePassword} setup={setup} lang={lang} /></section></section>;
}

function DangerZone({ onCancelAccount }: { onCancelAccount: () => void }) {
  return <section className="max-w-2xl rounded-xl border border-red-200 bg-red-50 p-6"><h2 className="text-xl font-black text-red-900">Delete account</h2><p className="mt-2 text-sm text-red-800">Permanently delete your ListAcrossEU account. This action cannot be undone.</p><button type="button" onClick={onCancelAccount} className="mt-4 rounded border border-red-300 px-4 py-2 font-bold text-red-700 hover:bg-red-100">Delete account</button></section>;
}

function SettingsPanel(props: { email: string; onEmailChanged: (email: string) => void; passwords: { current_password: string; new_password: string; confirm_password: string }; setPasswords: (value: { current_password: string; new_password: string; confirm_password: string }) => void; changePassword: (event: React.FormEvent) => void; setup?: boolean; lang?: string; message?: string; error?: string; onCancelAccount: () => void; isStaff: boolean }) {
  return <div className="space-y-6"><AccountSettingsPanel {...props} />{!props.isStaff && <DangerZone onCancelAccount={props.onCancelAccount} />}</div>;
}

function PasswordPanel({ passwords, setPasswords, changePassword, setup, lang = 'en' }: { passwords: { current_password: string; new_password: string; confirm_password: string }; setPasswords: (value: { current_password: string; new_password: string; confirm_password: string }) => void; changePassword: (event: React.FormEvent) => void; setup?: boolean; lang?: string }) {
  return <section className="max-w-xl rounded-xl bg-white p-6 shadow"><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">{d(lang, 'account')}</p><h1 className="mt-2 text-3xl font-black">{setup ? d(lang, 'createPassword') : d(lang, 'changePassword')}</h1>{setup && <p className="mt-2 text-slate-600">{d(lang, 'passwordHelp')}</p>}<PasswordForm passwords={passwords} setPasswords={setPasswords} changePassword={changePassword} setup={setup} lang={lang} /></section>;
}

function PasswordForm({ passwords, setPasswords, changePassword, setup, lang = 'en' }: { passwords: { current_password: string; new_password: string; confirm_password: string }; setPasswords: (value: { current_password: string; new_password: string; confirm_password: string }) => void; changePassword: (event: React.FormEvent) => void; setup?: boolean; lang?: string }) {
  return <form onSubmit={changePassword} className="mt-6 space-y-4">{!setup && <PasswordField label={d(lang, 'currentPassword')} value={passwords.current_password} autoComplete="current-password" onChange={(value) => setPasswords({ ...passwords, current_password: value })} />}<PasswordField label={setup ? d(lang, 'password') : d(lang, 'newPassword')} value={passwords.new_password} autoComplete="new-password" onChange={(value) => setPasswords({ ...passwords, new_password: value })} /><PasswordField label={d(lang, 'confirmPassword')} value={passwords.confirm_password} autoComplete="new-password" onChange={(value) => setPasswords({ ...passwords, confirm_password: value })} /><button className="rounded bg-blue-700 px-4 py-2 font-semibold text-white">{setup ? d(lang, 'createPasswordAction') : d(lang, 'savePassword')}</button></form>;
}

function PasswordField({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (value: string) => void; autoComplete: 'current-password' | 'new-password' }) {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? 'Hide password' : 'Show password';
  return <label className="block text-xs font-semibold text-slate-700"><span className="mb-1 block">{label}</span><span className="relative block"><input type={visible ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 pr-10 text-sm font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600" /><button type="button" aria-label={toggleLabel} aria-pressed={visible} onClick={() => setVisible((current) => !current)} className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-slate-500 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600">{visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}</button></span></label>;
}

function ComingSoonCard({ title, copy, example, benefits, prominent = false, price, normalPrice }: { title: string; copy: string; example?: string; benefits: string[]; prominent?: boolean; price?: string; normalPrice?: string }) {
  return <article className={'rounded-2xl border bg-white p-6 shadow-sm ' + (prominent ? 'border-violet-300 ring-2 ring-violet-100' : 'border-slate-200')}><div className="flex items-center justify-between gap-3"><span className="inline-flex rounded-full bg-violet-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-violet-800">Coming soon</span>{prominent && <span className="text-xs font-bold text-violet-700">Launch price · Best value</span>}</div><h3 className="mt-3 text-2xl font-black text-slate-900">{title}</h3>{price && <div className="mt-3"><p className="text-xl font-black text-slate-900">{price}</p>{normalPrice && <p className="mt-1 text-xs text-slate-500 line-through">Normal price {normalPrice}</p>}</div>}<p className="mt-2 text-sm leading-6 text-slate-600">{copy}</p>{example && !price && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 font-mono text-sm font-semibold text-slate-700">{example}</p>}<ul className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">{benefits.map((benefit) => <li key={benefit} className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />{benefit}</li>)}</ul></article>;
}

function DashboardAddOnCard({ title, copy, price, promo, prominent = false, availability }: { title: string; copy: string; price?: string; promo?: string; prominent?: boolean; availability?: string }) {
  return <article className={`rounded-2xl border bg-white p-6 shadow-sm ${prominent ? 'border-violet-300 bg-violet-50/40 ring-2 ring-violet-100' : 'border-slate-200'}`}><div className="flex flex-wrap items-center justify-between gap-2"><span className="inline-flex rounded-full bg-violet-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-violet-800">Coming soon</span>{promo && <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-800">{promo}</span>}</div><h3 className="mt-3 text-2xl font-black text-slate-900">{title}</h3>{price && <p className="mt-3 text-xl font-black text-slate-900">{price}</p>}<p className="mt-2 text-sm leading-6 text-slate-600">{copy}</p>{availability && <p className="mt-4 text-xs font-bold uppercase tracking-wider text-violet-700">{availability}</p>}</article>;
}

function FreeProductOverview({ lang, form, setPanel, openListing }: { lang: string; form: DashboardBusiness; setPanel: (panel: DashboardPanel) => void; openListing: () => void }) {
  return <><header className="mb-8"><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">Owner overview</p><h1 className="mt-2 text-3xl font-black">Welcome to your dashboard</h1></header><section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Your free product</p><h2 className="mt-1 text-2xl font-black">Claimed Listing</h2><p className="mt-5 text-lg font-bold text-slate-900">{form.name}</p><p className="mt-1 text-sm text-slate-600">{form.is_published ? 'Published in the public directory.' : 'Not currently published in the public directory.'}</p></div><StatusBadge tone={form.claim_status === 'verified' ? 'green' : 'slate'}>{form.claim_status === 'verified' ? d(lang, 'verifiedOwner') : d(lang, 'verificationPending')}</StatusBadge></div><div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => setPanel('claimed-listing')} className="rounded bg-blue-700 px-4 py-2 font-bold text-white">Edit claimed listing</button>{hasPublishedClaimedListing(form) && <button type="button" onClick={openListing} className="rounded border border-emerald-700 px-4 py-2 font-bold text-emerald-800">View live listing</button>}</div></section>{CUSTOMER_GENERATED_WEBSITES_ENABLED && <section className="mt-10"><div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-500">Add-ons</p><h2 className="mt-2 text-3xl font-black text-slate-900">More services for your business</h2><p className="mt-3 text-slate-600">Business websites, domains and professional email services are coming soon.</p></div><div className="mt-6 grid gap-5 lg:grid-cols-2"><DashboardAddOnCard prominent availability="Available to current ListAcrossEU users only" title="Business Website · 1 Language" copy="A complete business website connected to your ListAcrossEU presence." price="From €9.95 + VAT / month" /><DashboardAddOnCard prominent availability="Available to current ListAcrossEU users only" title="Business Website · Up to 4 Languages" copy="Reach customers across Europe with a multilingual business website." price="Promo from €14.95 + VAT / month" promo="Launch promo" /></div><div className="mt-5 grid gap-5 lg:grid-cols-3"><DashboardAddOnCard title="Buy a new domain" copy="Register a domain for your business." /><DashboardAddOnCard title="Use a domain you already own" copy="Connect your existing domain to your ListAcrossEU presence." /><DashboardAddOnCard title="Professional Email" copy="Use a professional email address for your business." /></div><div className="mt-7 rounded-2xl border border-blue-100 bg-blue-50 p-5 text-blue-950"><h3 className="text-lg font-black">Need one of these services now?</h3><p className="mt-1 text-sm leading-6">We may already be able to arrange it for you manually. Contact us and we’ll help.</p><a href="mailto:info@listacross.eu" className="mt-4 inline-flex cursor-pointer rounded bg-blue-700 px-4 py-2 font-bold text-white">Contact us</a></div></section>}</>;
}

/* Legacy generated-website Overview renderer removed from the v2 dashboard.
function LegacyFreeProductOverview({ form, setPanel, openListing }: { form: DashboardBusiness; setPanel: (panel: DashboardPanel) => void; openListing: () => void }) {
  return <><header className="mb-8"><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">Owner overview</p><h1 className="mt-2 text-3xl font-black">Welcome to your dashboard</h1></header><section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Your free product</p><h2 className="mt-1 text-2xl font-black">Claimed Listing</h2><p className="mt-5 text-lg font-bold text-slate-900">{form.name}</p><p className="mt-1 text-sm text-slate-600">{form.is_published ? 'Published in the public directory.' : 'Not currently published in the public directory.'}</p></div><StatusBadge tone={form.claim_status === 'verified' ? 'green' : 'slate'}>{form.claim_status === 'verified' ? d(lang, 'verifiedOwner') : d(lang, 'verificationPending')}</StatusBadge></div><div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => setPanel('claimed-listing')} className="rounded bg-blue-700 px-4 py-2 font-bold text-white">Edit claimed listing</button>{hasPublishedClaimedListing(form) && <button type="button" onClick={openListing} className="rounded border border-emerald-700 px-4 py-2 font-bold text-emerald-800">View live listing</button>}</div></section><section className="mt-10"><div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-500">Future products</p><h2 className="mt-2 text-3xl font-black text-slate-900">More ways to grow your business online</h2><p className="mt-3 text-slate-600">Your free ListAcrossEU listing is only the beginning. Soon you&apos;ll be able to turn your business information into a complete website, use your own domain and create professional business email addresses.</p></div><div className="mt-6 grid gap-5 lg:grid-cols-2"><ComingSoonCard title="Website • 1 Language" copy="A complete multi-page website for businesses that only need one language." price="€9.95 / month + VAT" benefits={['Multi-page website', 'Multiple professional designs', 'Edit your content anytime', 'Services, gallery, contact form and map', 'AI writing suggestions', 'Hosting included']} /><ComingSoonCard prominent title="Website • Up to 4 Languages" copy="A complete multilingual website for businesses serving customers across Europe." price="€14.95 / month + VAT" normalPrice="€19.95 / month + VAT" benefits={['Everything in the 1-language website', 'Up to 4 website languages', 'Multilingual navigation and content', 'Multiple professional designs', 'AI writing suggestions', 'Hosting included']} /><ComingSoonCard title="Custom Domain" copy="Use your own professional web address with your ListAcrossEU website." example="www.yourbusiness.com" benefits={['Connect a domain you already own', 'Register a new domain through ListAcrossEU', 'Use it with your Generated Website']} /><ComingSoonCard title="Professional Email" copy="Use a professional email address that matches your business." example="info@yourbusiness.com" benefits={['Professional business identity', 'One or more email accounts', 'Works with your domain and Generated Website']} /></div><p className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-950">Keep your free listing up to date. Your existing business information will make setting up these new services much faster when they become available.</p></section></>;
}

*/
function OverviewPanel(props: { lang: string; form: DashboardBusiness | null; generatedAccess: boolean; setPanel: (panel: DashboardPanel) => void; openListing: () => void; createPreview: () => void; startTrial: () => void; trialStarting: boolean }) {
  if (!props.form) return null;
  return <FreeProductOverview lang={props.lang} form={props.form} setPanel={props.setPanel} openListing={props.openListing} />;
}

/* Remaining legacy generated-website overview components are intentionally excluded from v2.
function LegacyOverviewPanel(props: { lang: string; form: DashboardBusiness | null; generatedAccess: boolean; setPanel: (panel: DashboardPanel) => void; openListing: () => void; createPreview: () => void; startTrial: () => void; trialStarting: boolean }) {
  if (!props.form) return null;
  return <><section className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-5"><p className="text-xs font-bold uppercase tracking-wider text-blue-700">Claimed Listing</p><p className="mt-2 font-bold text-slate-900">{props.form.claim_status === 'verified' ? 'Verified owner' : 'Verification pending'} · {props.form.claimed_listing_status === 'published' ? 'Published' : 'Draft not published'}</p><p className="mt-1 text-sm text-slate-700">Your original directory listing remains unchanged until you publish this Claimed Listing presentation.</p><button type="button" onClick={() => props.setPanel('claimed-listing')} className="mt-4 rounded bg-blue-700 px-4 py-2 font-bold text-white">Preview / Edit / Publish</button></section><DashboardOverviewPanel {...props} /></>;
}

// Overview content section. Business state and actions stay owned by DashboardPageClient.
function DashboardOverviewPanel({ lang, form, generatedAccess, setPanel, openListing, createPreview, startTrial, trialStarting }: { lang: string; form: DashboardBusiness | null; generatedAccess: boolean; setPanel: (panel: DashboardPanel) => void; openListing: () => void; createPreview: () => void; startTrial: () => void; trialStarting: boolean }) {
  const generated = form?.generated_website;
  const [creationPending, setCreationPending] = useState(false);
  useEffect(() => {
    if (generated?.website && form && typeof window !== 'undefined' && window.sessionStorage.getItem(`generated-website-creation:${form.id}`) === 'pending') setCreationPending(true);
  }, [form, generated?.website]);
  if (!form) return null;
  if (creationPending && generated?.website) {
    const initial: GeneratedWebsite = { business_id: form.id, business_slug: form.slug, business_name: form.name, template_id: generated.template_id || 'editorial-v1', template_variant: generated.template_variant || 'variant-1', website: generated.website };
    return <GeneratedWebsiteCreationExperience lang={lang} draftReady onReady={() => { window.sessionStorage.removeItem(`generated-website-creation:${form.id}`); window.location.href = `/${lang}/dashboard/generated-website?business=${form.id}`; }}><GeneratedWebsiteRenderer initial={initial} businessId={String(form.id)} lang={lang} privatePreview /></GeneratedWebsiteCreationExperience>;
  }
  if (trialStarting && !generated?.website) return <GeneratedWebsiteCreationExperience lang={lang} draftReady={false}>{null}</GeneratedWebsiteCreationExperience>;
  return (
    <>
      <header className="mb-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">{d(lang, 'ownerOverview')}</p>
        <h1 className="mt-2 text-3xl font-black">{d(lang, 'welcome')}</h1>
        <p className="mt-2 max-w-2xl text-slate-600">{d(lang, 'manageProducts')}</p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{d(lang, 'product1')}</p>
            <h2 className="mt-1 text-2xl font-black">{d(lang, 'claimedListing')}</h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => setPanel('claimed-listing')} className="rounded bg-blue-700 px-4 py-2 font-bold text-white">{d(lang, 'editClaimed')}</button>
            {hasPublishedClaimedListing(form) && <button type="button" onClick={openListing} className="rounded border border-emerald-700 px-4 py-2 font-bold text-emerald-800">{d(lang, 'viewLive')}</button>}
          </div>
        </div>
      </section>

      {generatedAccess && <div className="mt-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">{d(lang, 'product2')}</p>
              <h2 className="mt-1 text-2xl font-black text-slate-900">{d(lang, 'createWebsiteTitle')}</h2>
            </div>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">{d(lang, 'createWebsiteDescription')}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <PriceCard title={d(lang, 'websiteOne')} price="€9.95/month + VAT" />
            <PriceCard title={d(lang, 'websiteFour')} price="€14.95/month + VAT" badge={d(lang, 'launchPrice')} />
          </div>
          {generated?.website ? (
            <a href={`/${lang}/dashboard/generated-website?business=${form.id}`} className="mt-6 inline-flex rounded bg-blue-700 px-4 py-2 font-bold text-white">{d(lang, 'editWebsite')}</a>
          ) : (
            <button type="button" onClick={createPreview} disabled={trialStarting} className="mt-6 rounded bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-70">{trialStarting ? d(lang, 'creatingPreview') : d(lang, 'createPreview')}</button>
          )}
        </section>
      </div>}

      <section className="mt-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-500">{d(lang, 'addOns')}</p>
        <h2 className="mt-2 text-2xl font-black text-slate-900">{d(lang, 'domainOptions')}</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          <DomainOptionCard title={d(lang, 'buyDomain')} description={d(lang, 'buyDomainDescription')} action={d(lang, 'learnMore')} onClick={() => setPanel('domain-new')} />
          <DomainOptionCard title={d(lang, 'connectDomain')} description={d(lang, 'connectDomainDescription')} action={d(lang, 'learnMore')} onClick={() => setPanel('domain-connect')} />
          <DomainOptionCard title={d(lang, 'professionalEmail')} description={d(lang, 'professionalEmailDescription')} action={d(lang, 'comingSoon')} disabled />
        </div>
      </section>
    </>
  );
}

function PriceCard({ title, price, badge }: { title: string; price: string; badge?: string }) {
  return <div className="rounded-lg border border-blue-100 bg-white p-3"><p className="text-sm font-bold text-slate-700">{title}</p><p className="mt-1 text-lg font-black text-slate-900">{price}</p>{badge && <p className="mt-1 text-xs font-bold uppercase tracking-wider text-blue-700">{badge}</p>}</div>;
}

function DomainOptionCard({ title, description, action, onClick, disabled = false }: { title: string; description: string; action: string; onClick?: () => void; disabled?: boolean }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-black text-slate-900">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{description}</p><button type="button" onClick={onClick} disabled={disabled} className="mt-4 rounded border border-slate-300 px-3 py-2 text-sm font-bold text-blue-700 disabled:cursor-default disabled:text-slate-500">{action}</button></article>;
}

function ClaimedListingWebsiteOffer({ lang, form, setPanel, createPreview, trialStarting }: { lang: string; form: DashboardBusiness; setPanel?: (panel: DashboardPanel) => void; createPreview: () => void; trialStarting: boolean }) {
  const generated = hasGeneratedWebsiteAccess(form);
  return <>
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-bold uppercase tracking-wider text-blue-700">{d(lang, 'product2')}</p>
      <h2 className="mt-1 text-2xl font-black text-slate-900">{d(lang, 'createWebsiteTitle')}</h2>
      <p className="mt-3 text-sm leading-6 text-slate-700">{d(lang, 'createWebsiteDescription')}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><PriceCard title={d(lang, 'websiteOne')} price="€9.95/month + VAT" /><PriceCard title={d(lang, 'websiteFour')} price="€14.95/month + VAT" badge={d(lang, 'launchPrice')} /></div>
      {generated ? <a href={`/${lang}/dashboard/generated-website?business=${form.id}`} className="mt-6 inline-flex rounded bg-blue-700 px-4 py-2 font-bold text-white">{d(lang, 'editWebsite')}</a> : <button type="button" onClick={createPreview} disabled={trialStarting} className="mt-6 rounded bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-70">{trialStarting ? d(lang, 'creatingPreview') : d(lang, 'createPreview')}</button>}
    </section>
    <section className="mt-8">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-500">{d(lang, 'addOns')}</p>
      <h2 className="mt-2 text-2xl font-black text-slate-900">{d(lang, 'domainOptions')}</h2>
      <div className="mt-5 grid gap-5 md:grid-cols-3"><DomainOptionCard title={d(lang, 'buyDomain')} description={d(lang, 'buyDomainDescription')} action={d(lang, 'learnMore')} onClick={() => setPanel?.('domain-new')} /><DomainOptionCard title={d(lang, 'connectDomain')} description={d(lang, 'connectDomainDescription')} action={d(lang, 'learnMore')} onClick={() => setPanel?.('domain-connect')} /><DomainOptionCard title={d(lang, 'professionalEmail')} description={d(lang, 'professionalEmailDescription')} action={d(lang, 'comingSoon')} disabled /></div>
    </section>
  </>;
*/

function DomainComingSoonPanel({ lang, connect }: { lang: string; connect: boolean }) {
  return <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm"><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">{d(lang, 'addOns')}</p><h1 className="mt-2 text-3xl font-black text-slate-900">{d(lang, connect ? 'connectDomain' : 'buyDomain')}</h1><p className="mt-3 text-slate-600">{d(lang, connect ? 'connectDomainDescription' : 'buyDomainDescription')}</p><p className="mt-6 rounded-lg bg-slate-50 p-4 font-bold text-slate-700">{d(lang, 'comingSoon')}</p></section>;
}

// Legacy six-screen wrapper retained only for older internal entry points.
function LegacyClaimedListingDashboardPanel(props: { form: DashboardBusiness | null; lang?: string; categoryOptions: Option[]; countryOptions?: Option[]; cityOptions: Option[]; updateField: (field: keyof DashboardBusiness, value: string) => void; updateVisibility: (field: string, value: boolean) => void; setPanel?: (panel: DashboardPanel) => void; setForm: React.Dispatch<React.SetStateAction<DashboardBusiness | null>>; setBusinesses: React.Dispatch<React.SetStateAction<DashboardBusiness[]>>; saveChanges: () => void; publishChanges: () => Promise<void>; saving: boolean; message: string; error: string; logoUploading: boolean; uploadLogo: (file: File | undefined) => void; removeLogo: () => void; uploadBackground: (file: File | undefined) => void; uploadGallery: (slot: number, file: File | undefined) => void; removeGallery: (slot: number) => void; openListing: () => void; createPreview: () => void; startTrial: () => void; trialStarting: boolean }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const togglePublication = async () => {
    if (!props.form) return;
    const auth = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: 'include', cache: 'no-store' }).then((response) => response.json()).catch(() => ({}));
    const action = props.form.is_published ? 'unpublish' : 'publish';
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${props.form.id}/claimed-listing/${action}/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': auth.csrfToken || csrfValueOrCookie() } });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const updated = { ...data, visibility: { ...defaultVisibility, ...data.visibility } } as DashboardBusiness;
      props.setForm(updated);
      props.setBusinesses((items) => items.map((item) => item.id === updated.id ? updated : item));
    } else alert(d(props.lang, 'publishFailed'));
  };
  const cardCategory = props.categoryOptions.find((item) => item.id === Number(props.form?.category_id));
  const cardAdditional = (props.form?.additional_category_ids || []).map((id) => props.categoryOptions.find((item) => item.id === Number(id))).filter(Boolean);
  const cardBusiness = props.form ? { ...props.form, category: cardCategory || props.form.category, additional_categories: cardAdditional.length ? cardAdditional : props.form.additional_categories } : null;
  return <>{props.form && <><section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Your business card</p><div className="mt-4 flex justify-center"><ClaimedBusinessCard business={cardBusiness as unknown as import('@/lib/api/listings').Business} lang={props.lang || 'en'} /></div></section><DashboardMicroSiteEditor lang={props.lang} form={props.form} categoryOptions={props.categoryOptions} countryOptions={props.countryOptions} cityOptions={props.cityOptions} backgroundImage={props.form.background_image} onChange={(field, value) => props.setForm((current) => current ? { ...current, [field]: value } : current)} onUpload={props.uploadGallery} onRemove={props.removeGallery} /><div className="mt-6 flex flex-wrap justify-end gap-2"><button type="button" onClick={props.saveChanges} disabled={props.saving} className="cursor-pointer rounded border border-blue-700 bg-white px-4 py-3 font-bold text-blue-700 disabled:cursor-not-allowed disabled:opacity-60">{props.saving ? 'Saving…' : 'Save draft'}</button><button type="button" onClick={() => { void props.publishChanges(); }} disabled={props.saving} className="cursor-pointer rounded bg-emerald-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">{props.saving ? 'Publishing…' : 'Publish changes'}</button><button type="button" onClick={props.openListing} className="cursor-pointer rounded border border-emerald-700 bg-white px-4 py-3 font-bold text-emerald-800">View live listing</button>{hasPublishedClaimedListing(props.form) && <button type="button" onClick={() => togglePublication()} className="cursor-pointer rounded border border-slate-400 bg-white px-5 py-3 font-bold text-slate-700">Unpublish</button>}</div>{(props.message || props.error) && <p aria-live="polite" className={`mt-4 text-sm ${props.error ? 'text-red-700' : 'text-emerald-700'}`}>{props.error || props.message}</p>}</>}{props.form?.pending_category_suggestion && <p className="mt-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{d(props.lang, 'saved')}: {props.form.pending_category_suggestion}</p>}</>;
}

type SinglePageClaimedListingPanelProps = {
  form: DashboardBusiness | null; lang?: string; categoryOptions: Option[];
  micrositeSection?: OwnerMicroSiteSection;
  cityOptions?: Option[]; updateField?: (field: keyof DashboardBusiness, value: string) => void; updateVisibility?: (field: string, value: boolean) => void;
  setForm: React.Dispatch<React.SetStateAction<DashboardBusiness | null>>;
  setBusinesses: React.Dispatch<React.SetStateAction<DashboardBusiness[]>>;
  saveChanges: () => Promise<void>; publishChanges: () => Promise<void>; saving: boolean;
  message?: string; error?: string; logoUploading?: boolean; uploadLogo?: (file: File | undefined) => void; removeLogo?: () => void; uploadBackground?: (file: File | undefined, section?: string) => Promise<void>; removeBackground?: (section?: string) => void;
  uploadGallery: (slot: number, file: File | undefined) => void; removeGallery: (slot: number) => void;
  uploadAboutImage: (file: File | undefined) => void; removeAboutImage: () => void;
  openListing: () => void; createPreview?: () => void; startTrial?: () => void; trialStarting?: boolean;
  csrfToken?: () => string;
};

function ClaimedListingDashboardPanel(props: SinglePageClaimedListingPanelProps) {
  // Preview placement is kept within this owner-only panel.
  const [unpublishing, setUnpublishing] = useState(false);
  const [editorSaveStatus, setEditorSaveStatus] = useState<EditorSaveStatus>('saved');
  const saveEditor = async () => {
    setEditorSaveStatus('saving');
    try {
      await props.saveChanges();
      setEditorSaveStatus('saved');
    } catch {
      // Keep the draft visibly dirty after a rejected/failed save. The parent
      // renders the backend's actual error message directly below the actions.
      setEditorSaveStatus('unsaved');
    }
  };
  const togglePublication = async () => {
    if (!props.form) return;
    setUnpublishing(true);
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${props.form.id}/claimed-listing/unpublish/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': csrfValueOrCookie() } });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const updated = canonicalDashboardBusiness(data as DashboardBusiness);
      props.setForm(updated); props.setBusinesses((items) => items.map((item) => item.id === updated.id ? updated : item));
    }
    setUnpublishing(false);
  };
  if (!props.form) return null;
  const cardCategory = props.categoryOptions.find((item) => item.id === Number(props.form?.category_id));
  const cardBusiness = { ...props.form, category: cardCategory || props.form.category };
  return <>
    <div className="dashboard-claimed-editor">
      <SinglePageMicroSiteEditor form={props.form} categories={props.categoryOptions} lang={props.lang || 'en'} selectedSection={(['business', 'about', 'what_we_do', 'why_choose', 'photos', 'videos', 'hours', 'faq', 'contact'] as const).includes(props.micrositeSection as 'business' | 'about' | 'what_we_do' | 'why_choose' | 'photos' | 'videos' | 'hours' | 'faq' | 'contact') ? props.micrositeSection as 'business' | 'about' | 'what_we_do' | 'why_choose' | 'photos' | 'videos' | 'hours' | 'faq' | 'contact' : undefined} onChange={(field, value) => props.setForm((current) => current ? { ...current, [field]: value } : current)} onRestore={(snapshot) => props.setForm(snapshot)} onStatusChange={setEditorSaveStatus} onUpload={props.uploadGallery} onRemove={props.removeGallery} onLogoUpload={props.uploadLogo || (() => undefined)} onBackgroundUpload={props.uploadBackground || (() => undefined)} onBackgroundRemove={props.removeBackground} onAboutImageUpload={props.uploadAboutImage} onAboutImageRemove={props.removeAboutImage} uploading={Boolean(props.logoUploading)} />
    </div>
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <span aria-live="polite" className={`self-center text-sm font-bold ${editorSaveStatus === 'error' ? 'text-red-700' : editorSaveStatus === 'unsaved' ? 'text-amber-700' : 'text-slate-600'}`}>{props.saving || editorSaveStatus === 'saving' ? 'Saving...' : editorSaveStatus === 'error' ? 'Save failed' : editorSaveStatus === 'unsaved' ? 'Unsaved changes' : 'Saved'}</span>
      <button type="button" onClick={() => { void saveEditor(); }} disabled={props.saving} className="cursor-pointer rounded border border-blue-700 bg-white px-4 py-3 font-bold text-blue-700 disabled:cursor-not-allowed disabled:opacity-60">{props.saving ? 'Saving...' : 'Save draft'}</button>
      <button type="button" onClick={() => { void props.publishChanges(); }} disabled={props.saving} className="cursor-pointer rounded bg-emerald-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">{props.saving ? 'Publishing...' : 'Publish changes'}</button>
      <button type="button" onClick={props.openListing} className="cursor-pointer rounded border border-emerald-700 bg-white px-4 py-3 font-bold text-emerald-800">View live listing</button>
      {hasPublishedClaimedListing(props.form) && <button type="button" onClick={togglePublication} disabled={unpublishing} className="cursor-pointer rounded border border-slate-400 bg-white px-5 py-3 font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-60">{unpublishing ? 'Unpublishing...' : 'Unpublish'}</button>}
    </div>
    {(props.message || props.error) && <p aria-live="polite" className={`mt-4 text-sm ${props.error ? 'text-red-700' : 'text-emerald-700'}`}>{props.error || props.message}</p>}
    <a className="mt-6 inline-flex min-h-11 items-center font-bold text-blue-800 underline" href={`/${props.lang || 'en'}/dashboard?business=${props.form.id}&section=languages`} onClick={event => { if (editorSaveStatus === 'unsaved' && !window.confirm('Leave without saving your MicroSite draft changes?')) event.preventDefault(); }}>Manage translations</a>
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="listacross-preview-card-title">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
        <div className="shrink-0">
          <h2 id="listacross-preview-card-title" className="text-2xl font-black text-slate-900">Your ListAcrossEU Preview Card</h2>
          <div className="mt-4 flex justify-start">
            <ClaimedBusinessCard business={cardBusiness as unknown as import('@/lib/api/listings').Business} lang={props.lang || 'en'} />
          </div>
        </div>
        <div className="space-y-3 text-sm leading-6 text-slate-700">
          <p><strong className="text-blue-800">Front:</strong> Business page background</p>
          <p><strong className="text-blue-800">Hover:</strong> Contact page background</p>
        </div>
      </div>
    </section>
  </>;
  /* Legacy unreachable return retained during migration.
  return <><section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Your business card</p><div className="mt-4 flex flex-wrap justify-center gap-4"><ClaimedBusinessCard business={cardBusiness as unknown as import('@/lib/api/listings').Business} lang={props.lang || 'en'} previewSide="front" /><ClaimedBusinessCard business={cardBusiness as unknown as import('@/lib/api/listings').Business} lang={props.lang || 'en'} previewSide="back" /></div></section><SinglePageMicroSiteEditor form={props.form} categories={props.categoryOptions} onChange={(field, value) => props.setForm((current) => current ? { ...current, [field]: value } : current)} onAutosave={props.saveChanges} saving={props.saving} onUpload={props.uploadGallery} onRemove={props.removeGallery} onLogoUpload={props.uploadLogo || (() => undefined)} onBackgroundUpload={props.uploadBackground || (() => undefined)} onBackgroundRemove={props.removeBackground} onAboutImageUpload={props.uploadAboutImage} onAboutImageRemove={props.removeAboutImage} uploading={Boolean(props.logoUploading)} /><div className="mt-6 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => { void props.publishChanges(); }} disabled={props.saving} className="cursor-pointer rounded bg-emerald-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">{props.saving ? 'Publishing…' : 'Publish changes'}</button><button type="button" onClick={props.openListing} className="cursor-pointer rounded border border-emerald-700 bg-white px-4 py-3 font-bold text-emerald-800">View live listing</button>{hasPublishedClaimedListing(props.form) && <button type="button" onClick={togglePublication} disabled={unpublishing} className="cursor-pointer rounded border border-slate-400 bg-white px-5 py-3 font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-60">{unpublishing ? 'Unpublishing…' : 'Unpublish'}</button>}</div>{(props.message || props.error) && <p aria-live="polite" className={`mt-4 text-sm ${props.error ? 'text-red-700' : 'text-emerald-700'}`}>{props.error || props.message}</p>}</>;
*/
}

function csrfValueOrCookie() { return document.cookie.split(';').map((value) => value.trim().split('=')).find(([key]) => key === 'csrftoken')?.[1] || ''; }

function ClaimedListingPanelFields({ lang, form, categoryOptions, countryOptions, cityOptions, onCountryCreated, updateField, updateVisibility, setForm, saveChanges, saving, message, error, logoUploading, uploadLogo, removeLogo, uploadBackground, openListing }: { lang: string; form: DashboardBusiness | null; categoryOptions: Option[]; countryOptions: Option[]; cityOptions: Option[]; onCountryCreated: (country: SelectableCountry) => void; updateField: (field: keyof DashboardBusiness, value: string) => void; updateVisibility: (field: string, value: boolean) => void; setForm: (value: DashboardBusiness) => void; saveChanges: () => void; saving: boolean; message: string; error: string; logoUploading: boolean; uploadLogo: (file: File | undefined) => void; removeLogo: () => void; uploadBackground: (file: File | undefined) => void; openListing: () => void }) {
  if (!form) return null;
  const copy = getRegistrationFormCopy(lang);
  const selectedCountryId = Number(form.country_id || form.country?.id || 0);
  const citiesForCountry = cityOptions.filter((option) => Number(option.country?.id || 0) === selectedCountryId);
  const setCountry = (value: string, country?: SelectableCountry) => {
    const selectedCountry = country || countryOptions.find((option) => option.id === Number(value));
    setForm({ ...form, country_id: Number(value), country: selectedCountry ? { ...selectedCountry, slug: selectedCountry.slug || '' } : null, city_id: null, city: null, city_name: '' });
  };
  const setCityName = (value: string) => {
    const normalized = value.trim().toLocaleLowerCase();
    const matchingCity = citiesForCountry.find((option) => [option.name, option.localized_name].filter(Boolean).some((name) => String(name).trim().toLocaleLowerCase() === normalized));
    setForm({ ...form, city_id: matchingCity?.id ?? null, city: matchingCity ? { id: matchingCity.id, name: matchingCity.name, slug: matchingCity.slug || '' } : null, city_name: matchingCity?.name || value });
  };
  const addActivatedCountry = (country: SelectableCountry) => onCountryCreated(country);
return <><header className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-700">{d(lang, 'product1')}</p><h1 className="mt-1 text-3xl font-black">{d(lang, 'claimedListing')}</h1><p className="mt-2 text-slate-600">{form.name}</p></div><div className="flex flex-wrap gap-2"><StatusBadge tone={form.claim_status === 'verified' ? 'green' : 'slate'}>{form.claim_status === 'verified' ? d(lang, 'verifiedOwner') : d(lang, 'verificationPending')}</StatusBadge><StatusBadge tone={form.is_published ? 'green' : 'slate'}>{form.is_published ? d(lang, 'published') : d(lang, 'unpublished')}</StatusBadge></div></header><div className="mb-5 flex flex-wrap gap-3"><button type="button" onClick={openListing} className="rounded border border-slate-300 bg-white px-4 py-2 font-bold text-slate-800">{d(lang, 'viewPublic')}</button><button type="button" onClick={() => { void Promise.resolve(saveChanges()).catch(() => undefined); }} disabled={saving} className="inline-flex items-center gap-2 rounded bg-blue-700 px-4 py-2 font-bold text-white disabled:opacity-60">{saving ? <><Loader2 className="h-4 w-4 animate-spin" />{d(lang, 'saving')}</> : <><Save className="h-4 w-4" />{d(lang, 'saveChanges')}</>}</button></div><section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><div className="mx-auto max-w-3xl rounded-xl border-4 border-fuchsia-600 bg-slate-50 p-4 sm:p-6"><div className="grid gap-3 sm:grid-cols-[112px_1fr]"><div><div className="flex h-24 items-center justify-center rounded-md bg-red-800 p-2 text-center text-xs font-bold text-white">{form.logo_url ? <img src={form.logo_url} alt="Business logo" className="max-h-full max-w-full object-contain" /> : d(lang, 'uploadImage')}</div><label className="mt-2 block text-xs font-semibold text-slate-700">{d(lang, 'uploadLogo')}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={logoUploading} onChange={(event) => uploadLogo(event.target.files?.[0])} className="mt-1 block w-full text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-blue-50 file:px-2 file:py-1 file:font-semibold file:text-blue-700" /></label>{form.logo_url && <button type="button" onClick={removeLogo} disabled={logoUploading} className="mt-2 text-xs font-semibold text-red-700 hover:underline">{d(lang, 'removeLogo')}</button>}</div><div className="space-y-3"><Field label={d(lang, "businessName")} value={form.name} onChange={(value) => updateField('name', value)} visibility={form.visibility} /><div className="grid gap-2 sm:grid-cols-2"><SelectField label={d(lang, "category")} value={form.category_id ?? form.category?.id ?? ''} options={categoryOptions} onChange={(value) => setForm({ ...form, category_id: value })} /><Field label={d(lang, "businessType")} value={form.business_type} onChange={(value) => updateField('business_type', value)} visibilityField="business_type" visibility={form.visibility} /></div><Field label={d(lang, "phone")} value={form.phone} onChange={(value) => updateField('phone', value)} visibilityField="phone" visibility={form.visibility} /><Field label={d(lang, "whatsapp")} value={form.whatsapp_number || ''} onChange={(value) => updateField('whatsapp_number', value)} visibilityField="whatsapp" visibility={form.visibility} /><Field label={d(lang, "contactEmail")} type="email" value={form.contact_email || ''} onChange={(value) => updateField('contact_email', value)} visibilityField="email" visibility={form.visibility} /></div></div><label className="mt-4 block text-xs font-semibold text-slate-700">{d(lang, 'description')}<VisibilityToggle field={d(lang, "description")} value={form.visibility.description !== false} onChange={(value) => updateVisibility('description', value)} /><button type="button" className="ml-2 text-blue-700 hover:underline" onClick={() => undefined}>{d(lang, 'helpWrite')}</button><textarea value={form.description} onChange={(event) => updateField('description', event.target.value)} rows={4} className="mt-1 w-full resize-y rounded border border-slate-300 p-2 text-sm font-normal" /></label><div className="mt-3 grid gap-2 sm:grid-cols-2"><Field label={d(lang, "streetAddress")} value={form.address_line1 || form.address} onChange={(value) => updateField('address_line1', value)} visibilityField="address" visibility={form.visibility} /><Field label={d(lang, "postcode")} value={form.postal_code} onChange={(value) => updateField('postal_code', value)} visibility={form.visibility} /><Field label={d(lang, "ownerName")} value={form.owner_name} onChange={(value) => updateField('owner_name', value)} visibilityField="owner_name" visibility={form.visibility} /><Field label={d(lang, "email")} type="email" value={form.email} onChange={(value) => updateField('email', value)} visibilityField="email" visibility={form.visibility} /><label className="block text-xs font-semibold text-slate-700">{copy.country}<CountrySelectWithAdd countries={countryOptions} value={String(selectedCountryId || '')} lang={lang} required placeholder={copy.chooseCountry} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900" onChange={setCountry} onCountryCreated={addActivatedCountry} /></label><label className="block text-xs font-semibold text-slate-700"><span className="mb-1 flex items-center justify-between">{copy.city}<VisibilityToggle field={d(lang, 'city')} value={form.visibility.city !== false} onChange={(value) => updateVisibility('city', value)} /></span><input aria-label={copy.city} list={"claimed-city-options-" + form.id} value={form.city_name || form.city?.name || ''} disabled={!selectedCountryId} onChange={(event) => setCityName(event.target.value)} placeholder={selectedCountryId ? copy.selectOrTypeCity : copy.chooseCountryFirst} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-900" /><datalist id={`claimed-city-options-${form.id}`}>{citiesForCountry.map((option) => <option key={option.id} value={option.localized_name || option.name} />)}</datalist><span className="mt-1 block font-normal text-slate-500">{copy.cityHint}</span></label><Field label={d(lang, "region")} value={form.region} onChange={(value) => updateField('region', value)} visibilityField="region" visibility={form.visibility} /><Field label={d(lang, "websiteField")} value={form.website} onChange={(value) => updateField('website', value)} visibilityField="website" visibility={form.visibility} /><label className="block text-xs font-semibold text-slate-700"><span className="mb-1 flex items-center justify-between">{d(lang, 'spokenLanguages')}<VisibilityToggle field={d(lang, "spokenLanguages")} value={form.visibility.languages !== false} onChange={(value) => updateVisibility('languages', value)} /></span><SpokenLanguagePicker lang={lang} value={form.languages || []} onChange={(languages) => setForm({ ...form, languages })} /></label></div></div><section className="mt-6 rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{d(lang, 'identity')}</p><h2 className="mt-1 text-lg font-black text-slate-900">{d(lang, 'listingColor')}</h2><p className="mt-1 text-sm text-slate-600">{d(lang, 'chooseAccent')}</p></div><div className="flex flex-wrap gap-2">{[["#2563EB","List Across blue"],["#16A34A","Green"],["#0F766E","Teal"],["#7C3AED","Purple"],["#EA580C","Orange"],["#DC2626","Red"],["#0F172A","Dark navy"],["#64748B","Neutral gray"]].map(([color,label]) => <button key={color} type="button" title={label} aria-label={label} onClick={() => setForm({ ...form, accent_color: color })} className="h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ backgroundColor: color, boxShadow: form.accent_color === color ? `0 0 0 2px ${color}` : undefined }} />)}</div></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700">{d(lang, 'backgroundImage')}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={logoUploading} onChange={(event) => uploadBackground(event.target.files?.[0])} className="mt-1 block w-full text-xs text-slate-600" /></label><label className="block text-xs font-semibold text-slate-700">{d(lang, 'overlayColor')}<select value={form.overlay_color || '#0F172A'} onChange={(event) => setForm({ ...form, overlay_color: event.target.value })} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"><option value="#0F172A">Dark navy</option><option value="#111827">Charcoal</option><option value="#1E3A5F">Deep blue</option><option value="#14532D">Deep green</option></select></label><label className="block text-xs font-semibold text-slate-700 sm:col-span-2">{d(lang, "overlayOpacity")} <span>{Math.round((form.overlay_opacity || 0.72) * 100)}%</span><input type="range" min="0.45" max="0.9" step="0.01" value={form.overlay_opacity || 0.72} onChange={(event) => setForm({ ...form, overlay_opacity: Number(event.target.value) })} className="mt-1 w-full" aria-label="Overlay opacity" /></label></div><div id="claimed-listing-preview" className="mt-4"><ClaimedListingRenderer preview listing={{ name: form.name, description: form.description, section_1_title: form.section_1_title, description_2: form.description_2, section_2_title: form.section_2_title, description_3: form.description_3, section_3_title: form.section_3_title, logo_url: form.logo_url, image_url: form.image_url, background_image: form.background_image, gallery_images: form.gallery_images, about_image: form.about_image, about_image_disabled: form.about_image_disabled, microsite_backgrounds: form.microsite_backgrounds, microsite_appearance: form.microsite_appearance, services: form.services, products: form.products, microsite_services: form.microsite_services, opening_hours: form.opening_hours, faq_items: form.faq_items, section_enabled: form.section_enabled, visibility: form.visibility, phone: form.phone, website: form.website, address: form.address, address_line1: form.address_line1, postal_code: form.postal_code, region: form.region, accent_color: form.accent_color, overlay_color: form.overlay_color, overlay_opacity: form.overlay_opacity, contact_email: form.contact_email, whatsapp_number: form.whatsapp_number, languages: form.languages, business_type: form.business_type, category: categoryOptions.find((option) => option.id === form.category_id)?.name ? { name: categoryOptions.find((option) => option.id === form.category_id)?.name || "" } : form.category, city: form.city, country: form.country }} /></div></section>{(message || error) && <p className={`mt-4 text-sm ${error ? 'text-red-700' : 'text-emerald-700'}`}>{error || message}</p>}<p className="mt-4 text-xs text-slate-500">{d(lang, 'verifiedOwners')}</p></section></>;
}
