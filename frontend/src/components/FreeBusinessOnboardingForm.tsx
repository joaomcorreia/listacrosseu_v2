"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, X } from "lucide-react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import CategoryAutocomplete, { type CategoryOption } from "@/components/business/CategoryAutocomplete";
import PrimaryLanguageSelect from "@/components/business/PrimaryLanguageSelect";
import SpokenLanguagePicker from "@/components/business/SpokenLanguagePicker";

type CountryOption = { id: number; name: string; localized_name?: string; code?: string };
type CityOption = { id: number; name: string; localized_name?: string; country?: { id: number } };
type Duplicate = { id: number; name: string; slug: string; canonical_path?: string };
type FormMode = "create" | "claim";
type ClaimBusiness = {
  id: number;
  name?: string;
  description?: string;
  address?: string;
  address_line1?: string;
  postal_code?: string;
  phone?: string;
  website?: string;
  languages?: string[];
  category?: { id?: number; name?: string } | null;
  additional_categories?: Array<{ id?: number }>;
  city?: { id?: number; name?: string; localized_name?: string } | null;
  country?: { id?: number } | null;
};

type Values = {
  account_email: string;
  name: string;
  category_id: string;
  primary_language: string;
  additional_category_ids: string[];
  category_suggestion: string;
  business_type: string;
  country_id: string;
  city_id: string;
  city_name: string;
  postal_code: string;
  address: string;
  description: string;
  products: string[];
  phone: string;
  contact_email: string;
  website: string;
  whatsapp_number: string;
};

const DRAFT_KEY = "listacrosseu_free_business_form_v2";
const emptyValues: Values = {
  account_email: "", name: "", category_id: "", primary_language: "", additional_category_ids: [], category_suggestion: "", business_type: "", country_id: "", city_id: "", city_name: "",
  postal_code: "", address: "", description: "", products: [""], phone: "", contact_email: "", website: "", whatsapp_number: "",
};

function csrfToken() {
  return document.cookie.split(";").map((value) => value.trim().split("=")).find(([key]) => key === "csrftoken")?.[1] || "";
}

function listFromResponse<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const record = data as { results?: unknown; value?: unknown };
    if (Array.isArray(record.results)) return record.results as T[];
    if (Array.isArray(record.value)) return record.value as T[];
  }
  return [];
}

function normalizeWebsite(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export default function FreeBusinessOnboardingForm({ lang, mode = "create", businessKey = "", dashboardMode = false }: { lang: string; mode?: FormMode; businessKey?: string; dashboardMode?: boolean }) {
  const claimMode = mode === "claim";
  const [values, setValues] = useState<Values>(emptyValues);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [cities, setCities] = useState<CityOption[]>([]);
  const [authenticatedEmail, setAuthenticatedEmail] = useState("");
  const [authResolved, setAuthResolved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [selectedExisting, setSelectedExisting] = useState<Duplicate | null>(null);
  const [signInRequired, setSignInRequired] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [categoryError, setCategoryError] = useState("");
  const [prohibitedContentConfirmed, setProhibitedContentConfirmed] = useState(false);
  const [prohibitedContentError, setProhibitedContentError] = useState("");
  const [claimAddressError, setClaimAddressError] = useState("");
  const [claimBusiness, setClaimBusiness] = useState<ClaimBusiness | null>(null);
  const [claimantName, setClaimantName] = useState("");
  const [claimPassword, setClaimPassword] = useState("");
  const [spokenLanguages, setSpokenLanguages] = useState<string[]>([]);

  useEffect(() => {
    if (!claimMode && !dashboardMode) try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Values>;
        // Account identity is never a form draft. It must come from the
        // current authenticated session or be entered by the visitor.
        setValues({ ...emptyValues, ...parsed, account_email: "" });
      }
    } catch {
      localStorage.removeItem(DRAFT_KEY);
    }
    const listingRequest = claimMode && businessKey
      ? fetch(`${PUBLIC_API_BASE_URL}/api/listings/businesses/${encodeURIComponent(businessKey)}/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }).then((response) => response.ok ? response.json() : null)
      : Promise.resolve(null);
    Promise.all([
      fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-categories/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }).then((response) => response.json()),
      fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-countries/?lang=${encodeURIComponent(lang)}`, { cache: "no-store" }).then((response) => response.json()),
      listingRequest,
    ]).then(([categoryData, countryData, listing]) => {
      setCategories(listFromResponse<CategoryOption>(categoryData));
      setCountries(listFromResponse<CountryOption>(countryData));
      if (claimMode) {
        if (!listing?.id) {
          setMessage("We could not load this business listing. Please return to the listing and try again.");
        } else {
          const existing = listing as ClaimBusiness;
          const categoryId = existing.category?.id ? String(existing.category.id) : "";
          const countryId = existing.country?.id ? String(existing.country.id) : "";
          const cityId = existing.city?.id ? String(existing.city.id) : "";
          const languageValues = Array.isArray(existing.languages) ? existing.languages.filter(Boolean) : [];
          setClaimBusiness(existing);
          setSpokenLanguages(languageValues);
          setValues((current) => ({ ...current, name: String(existing.name || ""), category_id: categoryId, primary_language: languageValues[0] || "en", additional_category_ids: (existing.additional_categories || []).map((item) => String(item.id || "")).filter(Boolean), country_id: countryId, city_id: cityId, city_name: String(existing.city?.localized_name || existing.city?.name || ""), postal_code: String(existing.postal_code || ""), address: String(existing.address_line1 || existing.address || ""), description: String(existing.description || ""), phone: String(existing.phone || ""), website: String(existing.website || ""), contact_email: "", whatsapp_number: "" }));
        }
      }
    }).catch(() => setMessage("We could not load the business form choices. Please refresh and try again."))
      .finally(() => setLoading(false));

    fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/auth/`, { credentials: "include", cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data: { authenticated?: boolean; user?: { email?: string } } | null) => {
        const email = data?.authenticated ? data.user?.email?.trim() || "" : "";
        if (email) {
          setAuthenticatedEmail(email);
          if (claimMode) setClaimantName(email);
        }
      }).catch(() => undefined).finally(() => setAuthResolved(true));
  }, [dashboardMode, lang]);

  useEffect(() => {
    if (!claimMode && !dashboardMode && !loading && authResolved) {
      // Never persist an account/login email. This prevents one user's email
      // from reappearing for a later logged-out visitor on the same browser.
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...values, account_email: "" }));
    }
  }, [authResolved, claimMode, dashboardMode, loading, values]);

  useEffect(() => {
    if (!values.country_id) {
      setCities([]);
      return;
    }
    const controller = new AbortController();
    const search = values.city_name.trim();
    const params = new URLSearchParams({ country: values.country_id, lang, limit: "30" });
    if (search) params.set("q", search);
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/all-cities/?${params}`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : [])
      .then((data) => setCities(listFromResponse<CityOption>(data)))
      .catch((error: unknown) => { if ((error as { name?: string }).name !== "AbortError") setCities([]); });
    return () => controller.abort();
  }, [lang, values.city_name, values.country_id]);

  const visibleCities = cities;
  const selectedCategory = categories.find((item) => item.id === Number(values.category_id)) || null;
  const selectedAdditionalCategories = values.additional_category_ids.map((id) => categories.find((item) => item.id === Number(id))).filter(Boolean) as CategoryOption[];
  const selectedCity = cities.find((item) => item.id === Number(values.city_id)) || null;

  function selectCategory(category: CategoryOption | null) {
    setValues((current) => ({
      ...current,
      category_id: category ? String(category.id) : "",
      category_suggestion: category ? "" : current.category_suggestion,
    }));
    setMessage("");
    setCategoryError("");
    setDuplicates([]);
    setSelectedExisting(null);
  }

  function suggestCategory(term: string) {
    const suggestion = term.trim();
    if (!suggestion) return;
    setValues((current) => ({ ...current, category_id: "", category_suggestion: suggestion }));
    setMessage("");
    setCategoryError("");
    setDuplicates([]);
    setSelectedExisting(null);
  }

  function selectAdditional(index: number, category: CategoryOption | null) {
    if (category && (category.id === Number(values.category_id) || values.additional_category_ids.some((id, itemIndex) => itemIndex !== index && Number(id) === category.id))) return false;
    setValues((current) => {
      const ids = [...current.additional_category_ids];
      if (!category) ids[index] = "";
      else if (category.id !== Number(current.category_id) && !ids.some((id, itemIndex) => itemIndex !== index && Number(id) === category.id)) ids[index] = String(category.id);
      return { ...current, additional_category_ids: ids };
    });
    setMessage("");
    return true;
  }

  function update(field: keyof Values, value: string | string[]) {
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === "country_id") {
        const currentCity = cities.find((city) => city.id === Number(current.city_id));
        if (currentCity?.country?.id !== Number(value)) {
          next.city_id = "";
          next.city_name = "";
        }
      }
      return next;
    });
    setMessage("");
    setDuplicates([]);
    setSelectedExisting(null);
    setSignInRequired(false);
  }

  function updateCity(value: string) {
    const matchingCity = visibleCities.find((city) => (city.localized_name || city.name).trim().toLocaleLowerCase() === value.trim().toLocaleLowerCase());
    setValues((current) => ({ ...current, city_id: matchingCity ? String(matchingCity.id) : "", city_name: value }));
    setMessage("");
    setDuplicates([]);
    setSelectedExisting(null);
    setSignInRequired(false);
  }

  async function loadExisting(item: Duplicate) {
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/listings/businesses/${encodeURIComponent(item.slug)}/?lang=${encodeURIComponent(lang)}`);
    const existing = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok || !existing) {
      setMessage("We found the existing listing, but could not load its details. You can still claim it.");
      return;
    }
    const country = existing.country as { id?: number } | null;
    const city = existing.city as { id?: number } | null;
    const category = existing.category as { id?: number } | null;
    setValues((current) => ({
      ...current,
      name: String(existing.name || current.name), category_id: category?.id ? String(category.id) : current.category_id,
      country_id: country?.id ? String(country.id) : current.country_id, city_id: city?.id ? String(city.id) : current.city_id, city_name: String((existing.city as { localized_name?: string; name?: string } | null)?.localized_name || (existing.city as { name?: string } | null)?.name || current.city_name),
      business_type: String(existing.business_type || current.business_type), description: String(existing.description || current.description),
      postal_code: String(existing.postal_code || current.postal_code), address: String(existing.address_line1 || existing.address || current.address),
      phone: String(existing.phone || current.phone), contact_email: String(existing.contact_email || current.contact_email),
      website: String(existing.website || current.website), whatsapp_number: String(existing.whatsapp_number || current.whatsapp_number),
    }));
    setSelectedExisting(item);
    setMessage("Existing listing details loaded. Claim this listing rather than creating another one.");
  }

  async function findDuplicates() {
    if (!values.name.trim() || !values.country_id || !values.city_id) return [] as Duplicate[];
    const params = new URLSearchParams({ name: values.name.trim(), country_id: values.country_id, city_id: values.city_id, website: values.website });
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/business-duplicate-check/?${params.toString()}`, { credentials: "include" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error("Duplicate check failed");
    return Array.isArray(data.duplicates) ? data.duplicates as Duplicate[] : [];
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!prohibitedContentConfirmed) {
      setProhibitedContentError("Please confirm that this listing does not promote prohibited or illegal content before submitting.");
      return;
    }
    setProhibitedContentError("");
    if (!values.category_id && !values.category_suggestion.trim()) {
      setCategoryError("Please select a category from the suggestions.");
      setMessage("");
      return;
    }
    const missing = [
      !(authenticatedEmail || values.account_email.trim()) && "account email",
      !values.name.trim() && "business name",
      !values.primary_language && "primary language",
      !values.country_id && "country",
      !values.city_id && !values.city_name.trim() && "city",
      !values.description.trim() && "About description",
    ].filter(Boolean);
    if (missing.length) {
      setMessage(`Please complete: ${missing.join(", ")}.`);
      return;
    }
    if (values.description.length > 2000) {
      setMessage("About your business must be 2,000 characters or fewer.");
      return;
    }
    if (!claimMode) {
      try {
        const matches = await findDuplicates();
        if (matches.length) {
          setDuplicates(matches);
          setMessage("This business may already be listed. Claim the existing listing instead of creating a duplicate.");
          return;
        }
      } catch {
        setMessage("We could not check for an existing listing. Please try again.");
        return;
      }
    } else if (!claimBusiness) {
      setMessage("The existing business could not be loaded. Please reopen the claim link.");
      return;
    } else if (!authenticatedEmail && (!claimantName.trim() || claimPassword.length < 8)) {
      setMessage("Enter your name and a password of at least 8 characters to claim this business.");
      return;
    } else if (claimMode && (!values.address.trim() || !values.postal_code.trim())) {
      const missing = [!values.address.trim() ? "street address" : "", !values.postal_code.trim() ? "postal code" : ""].filter(Boolean).join(" and ");
      setClaimAddressError(`Enter the existing business ${missing} before claiming it.`);
      setMessage("Please complete the required claim address fields.");
      return;
    }
    setClaimAddressError("");
    setSubmitting(true);
    setMessage("");
    const services = values.products.map((item) => item.trim()).filter(Boolean).slice(0, 6);
    const website = normalizeWebsite(values.website);
    if (claimMode) {
      try {
        const body = new FormData();
        body.append("business_id", String(claimBusiness?.id || ""));
        body.append("name", claimantName.trim());
        body.append("email", authenticatedEmail || values.account_email.trim());
        body.append("password", claimPassword);
        body.append("business_name", values.name.trim());
        body.append("business_address", values.address.trim());
        body.append("business_post_code", values.postal_code.trim());
        body.append("draft", JSON.stringify({
          name: values.name.trim(), business_type: values.business_type.trim(), description: values.description.trim(),
          address: values.address.trim(), address_line1: values.address.trim(), postal_code: values.postal_code.trim(),
          phone: values.phone.trim(), contact_email: values.contact_email.trim(), whatsapp_number: values.whatsapp_number.trim(), website,
          languages: spokenLanguages, category_id: values.category_id ? Number(values.category_id) : null,
          additional_category_ids: values.additional_category_ids.filter(Boolean).map(Number), city_id: values.city_id ? Number(values.city_id) : null,
          country_id: values.country_id ? Number(values.country_id) : null, services, visibility: { email: true, whatsapp: true, phone: true },
        }));
        if (logo) body.append("logo", logo);
        if (cover) body.append("background", cover);
        if (photo) body.append("gallery", photo);
        const response = await fetch(PUBLIC_API_BASE_URL + "/api/claims", {
          method: "POST",
          credentials: "include",
          headers: { "X-CSRFToken": csrfToken() },
          body,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setMessage(typeof data.detail === "string" ? data.detail : "We could not submit this claim. Please try again.");
          return;
        }
        if (data.claim_status === "verified") window.location.href = `/${lang}/dashboard?business=${data.business_id}&section=claimed-listing`;
        else window.location.href = `/${lang}/check-email?email=${encodeURIComponent(data.email || values.account_email)}&next=${encodeURIComponent(`/${lang}/dashboard?business=${data.business_id}&section=claimed-listing`)}`;
      } catch {
        setMessage("We could not submit this claim. Please try again.");
      } finally {
        setSubmitting(false);
      }
      return;
    }
    const body = new FormData();
    const payload: Record<string, string> = {
      name: values.name.trim(), category_id: values.category_id, primary_language: values.primary_language, additional_category_ids: JSON.stringify(values.additional_category_ids.filter(Boolean)), category_suggestion: values.category_suggestion.trim(), city_id: values.city_id, city_name: values.city_name.trim(), country_id: values.country_id,
      business_type: values.business_type.trim(), description: values.description.trim(), products: JSON.stringify(services),
      email: authenticatedEmail || values.account_email.trim(), contact_email: values.contact_email.trim(), phone: values.phone.trim(), languages: JSON.stringify(spokenLanguages),
      whatsapp_number: values.whatsapp_number.trim(), website, address: values.address.trim(), postal_code: values.postal_code.trim(),
      onboarding_screens: JSON.stringify({
        about: { text: values.description.trim(), completed: Boolean(values.description.trim()), skipped: false, background_override: "" },
        what_we_do: { text: services.join("\n"), completed: services.length > 0, skipped: services.length === 0, background_override: "" },
      }),
      contact_state: JSON.stringify({ address: values.address.trim(), postcode: values.postal_code.trim(), phone: values.phone.trim(), whatsapp: values.whatsapp_number.trim(), public_email: values.contact_email.trim(), completed: Boolean(values.phone || values.contact_email || values.website || values.whatsapp_number), skipped: !(values.phone || values.contact_email || values.website || values.whatsapp_number), background_override: "" }),
    };
    Object.entries(payload).forEach(([key, value]) => body.append(key, value));
    if (logo) body.append("logo", logo);
    if (cover) body.append("background", cover);
    if (photo) body.append("gallery", photo);
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/create-business/`, { method: "POST", credentials: "include", headers: { "X-CSRFToken": csrfToken() }, body });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && data.code === "ACCOUNT_SIGN_IN_REQUIRED") {
        setSignInRequired(true);
        setMessage(data.detail || "Sign in to continue with the existing account. Your form draft has been kept.");
        return;
      }
      if (response.status === 409) {
        setDuplicates(data.duplicates || []);
        setMessage("This business may already be listed. Claim the existing listing instead of creating a duplicate.");
        return;
      }
      if (!response.ok) {
        setMessage(typeof data.detail === "string" ? data.detail : "We could not create your business page. Please try again.");
        return;
      }
      localStorage.removeItem(DRAFT_KEY);
      if (data.claim_status === "verified") {
        window.location.href = `/${lang}/dashboard?business=${data.id}&section=claimed-listing`;
      } else {
        window.location.href = `/${lang}/check-email?email=${encodeURIComponent(data.email || values.account_email)}&verification=${encodeURIComponent(data.account_state || "verification_sent")}&next=${encodeURIComponent(`/${lang}/dashboard?business=${data.id}&section=claimed-listing`)}`;
      }
    } catch {
      setMessage("We could not create your business page. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !authResolved || (claimMode && !claimBusiness && !message)) return <div className="mx-auto max-w-3xl py-12 text-center text-slate-600"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></div>;
  if (claimMode && !claimBusiness) return <div className="mx-auto max-w-3xl rounded-xl border border-red-200 bg-red-50 p-6 text-red-800">{message || "We could not load this business listing."}</div>;

  const labelClass = "block text-sm font-bold text-slate-800";
  const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";
  return <form onSubmit={submit} className="mx-auto max-w-5xl space-y-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
    {!authenticatedEmail && !dashboardMode && <section>
      <h2 className="text-xl font-black text-slate-900">Account</h2>
      <p className="mt-1 text-sm text-slate-600">Your login email is private and is never copied to the public business email.</p>
      <label className={`${labelClass} mt-4`}>Account/login email<input required type="email" value={values.account_email} onChange={(event) => update("account_email", event.target.value)} className={inputClass} /></label>
      {claimMode && <><label className={`${labelClass} mt-4`}>Your name<input required value={claimantName} onChange={(event) => { setClaimantName(event.target.value); setMessage(""); }} className={inputClass} /></label><label className={`${labelClass} mt-4`}>Password<input required minLength={8} type="password" value={claimPassword} onChange={(event) => { setClaimPassword(event.target.value); setMessage(""); }} className={inputClass} /></label></>}
    </section>}
    <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">Business details</h2><div className="mt-4 grid gap-4 md:grid-cols-2"><label className={labelClass}>Business name<input required value={values.name} onChange={(event) => update("name", event.target.value)} className={inputClass} /></label><PrimaryLanguageSelect value={values.primary_language} onChange={(value) => update("primary_language", value)} /><div className={labelClass}>Main category<div className="mt-1"><CategoryAutocomplete valueId={values.category_id} selectedCategory={selectedCategory} onSelect={selectCategory} onInvalid={() => setCategoryError("Please select a category from the suggestions.")} onSuggest={suggestCategory} suggesting={Boolean(values.category_suggestion)} suggestionValue={values.category_suggestion} onSuggestionChange={(value) => update("category_suggestion", value)} onCancelSuggestion={() => update("category_suggestion", "")} suggestionActionLabel="Can't find your category? Suggest a new category" inputClassName="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" /></div>{categoryError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{categoryError}</p>}{values.category_suggestion && <p className="mt-2 text-sm font-medium text-amber-800">Suggested category: {values.category_suggestion}. It will be reviewed before it becomes a public category.</p>}</div><div className="md:col-span-2"><p className="text-sm font-bold text-slate-800">Additional categories <span className="font-normal text-slate-500">(optional, up to 2)</span></p>{values.additional_category_ids.map((id, index) => <div key={`additional-category-${index}`} className="mt-2 flex gap-2"><div className="min-w-0 flex-1"><CategoryAutocomplete valueId={id} selectedCategory={selectedAdditionalCategories[index] || null} onSelect={(item) => selectAdditional(index, item)} allowSuggest={false} inputClassName={inputClass} /></div><button type="button" onClick={() => update("additional_category_ids", values.additional_category_ids.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg border border-slate-300 px-3 text-slate-600" aria-label={`Remove additional category ${index + 1}`}>Remove</button></div>)}{values.additional_category_ids.length < 2 && <button type="button" onClick={() => update("additional_category_ids", [...values.additional_category_ids, ""])} className="mt-2 text-sm font-bold text-blue-700 underline">+ Add category</button>}</div><label className={`${labelClass} md:col-span-2`}>Business type / short description <span className="font-normal text-slate-500">(optional)</span><input value={values.business_type} onChange={(event) => update("business_type", event.target.value)} placeholder="For example: independent cafe, plumbing service, design studio" className={inputClass} /></label></div></section>
    <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">Business location</h2><div className="mt-4 grid gap-4 md:grid-cols-2"><label className={labelClass}>Country<select required value={values.country_id} onChange={(event) => update("country_id", event.target.value)} className={inputClass}><option value="">Choose a country</option>{countries.map((item) => <option key={item.id} value={item.id}>{item.localized_name || item.name}</option>)}</select></label><label className={labelClass}>City<input required={!values.city_id} disabled={!values.country_id} list="free-business-cities" value={values.city_name || selectedCity?.localized_name || selectedCity?.name || ""} onChange={(event) => updateCity(event.target.value)} placeholder={values.country_id ? "Select or type your city" : "Choose a country first"} className={inputClass} /><datalist id="free-business-cities">{visibleCities.map((item) => <option key={item.id} value={item.localized_name || item.name} />)}</datalist><span className="mt-1 block text-xs font-medium text-slate-500">Choose a suggestion when available, or type your city exactly as written in the address.</span></label><label className={labelClass}>Postal code {claimMode ? <span className="font-normal text-red-700">*</span> : <span className="font-normal text-slate-500">(optional)</span>}<input required={claimMode} maxLength={40} value={values.postal_code} onChange={(event) => { update("postal_code", event.target.value); if (event.target.value.trim()) setClaimAddressError(""); }} aria-invalid={Boolean(claimAddressError && !values.postal_code.trim())} className={inputClass} /></label><label className={labelClass}>Street / door / department {claimMode ? <span className="font-normal text-red-700">*</span> : <span className="font-normal text-slate-500">(optional)</span>}<input required={claimMode} value={values.address} onChange={(event) => { update("address", event.target.value); if (event.target.value.trim()) setClaimAddressError(""); }} aria-invalid={Boolean(claimAddressError && !values.address.trim())} className={inputClass} /></label></div>{claimMode && claimAddressError && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{claimAddressError}</p>}</section>
    <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">About your business</h2><label className={`${labelClass} mt-4`}>Main About description<textarea required maxLength={2000} rows={7} value={values.description} onChange={(event) => update("description", event.target.value)} className={`${inputClass} resize-y`} /><span className="mt-1 block text-right text-xs font-medium text-slate-500">{values.description.length}/2,000</span></label></section>
    <section className="border-t border-slate-200 pt-7"><div className="flex items-end justify-between gap-4"><div><h2 className="text-xl font-black text-slate-900">Services or products</h2><p className="mt-1 text-sm text-slate-600">Add up to six service or product names. You can expand them in the MicroSite editor.</p></div>{values.products.length < 6 && <button type="button" onClick={() => update("products", [...values.products, ""])} className="inline-flex items-center gap-1 rounded-lg border border-blue-700 px-3 py-2 text-sm font-bold text-blue-700"><Plus className="h-4 w-4" />Add service</button>}</div><div className="mt-4 grid gap-3 md:grid-cols-2">{values.products.map((product, index) => <div key={index} className="flex gap-2"><input value={product} onChange={(event) => update("products", values.products.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Service or product ${index + 1}`} className={inputClass.replace("mt-1 ", "")} />{values.products.length > 1 && <button type="button" onClick={() => update("products", values.products.filter((_, itemIndex) => itemIndex !== index))} className="mt-1 rounded-lg border border-slate-300 px-3 text-slate-600" aria-label={`Remove service ${index + 1}`}><X className="h-4 w-4" /></button>}</div>)}</div></section>
    <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">Contact <span className="text-sm font-normal text-slate-500">(add now or later)</span></h2><div className="mt-4 grid gap-4 md:grid-cols-2"><label className={labelClass}>Business phone<input value={values.phone} onChange={(event) => update("phone", event.target.value)} className={inputClass} /></label><label className={labelClass}>Public business email<input type="email" value={values.contact_email} onChange={(event) => update("contact_email", event.target.value)} className={inputClass} /></label><label className={labelClass}>Website<input type="text" inputMode="url" value={values.website} onChange={(event) => update("website", event.target.value)} onBlur={(event) => update("website", normalizeWebsite(event.target.value))} placeholder="gaminginc.com" className={inputClass} /></label><label className={labelClass}>WhatsApp<input value={values.whatsapp_number} onChange={(event) => update("whatsapp_number", event.target.value)} className={inputClass} /></label></div></section>
    {(claimMode || (dashboardMode && Boolean(authenticatedEmail))) && <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">Languages spoken <span className="text-sm font-normal text-slate-500">(optional)</span></h2><div className="mt-4"><SpokenLanguagePicker value={spokenLanguages} onChange={setSpokenLanguages} /></div></section>}
    <section className="border-t border-slate-200 pt-7"><h2 className="text-xl font-black text-slate-900">Images <span className="text-sm font-normal text-slate-500">(add now or later)</span></h2><p className="mt-1 text-sm text-slate-600">Optional files are saved using the existing MicroSite media upload path.</p><div className="mt-4 grid gap-4 md:grid-cols-3"><label className={labelClass}>Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setLogo(event.target.files?.[0] || null)} className="mt-1 block w-full text-sm" /></label><label className={labelClass}>Cover/main image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setCover(event.target.files?.[0] || null)} className="mt-1 block w-full text-sm" /></label><label className={labelClass}>Business photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setPhoto(event.target.files?.[0] || null)} className="mt-1 block w-full text-sm" /></label></div></section>
    {message && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">{message}{signInRequired && <Link href={`/${lang}/login?next=${encodeURIComponent(`/${lang}/list-your-business-free#list-form`)}`} className="mt-3 inline-flex font-bold text-blue-800 underline">Sign in to continue</Link>}{duplicates.length > 0 && <div className="mt-3 space-y-2">{duplicates.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3"><span className="font-bold">{item.name}</span><div className="flex gap-3"><button type="button" onClick={() => void loadExisting(item)} className="font-semibold text-blue-700 underline">Load details</button><Link href={`/${lang}/claim?business=${item.id}&slug=${encodeURIComponent(item.slug)}`} className="font-semibold text-blue-700 underline">Claim this business</Link></div></div>)}</div>}{selectedExisting && <p className="mt-3">Selected existing listing: <strong>{selectedExisting.name}</strong>. Use its claim link above; creating a second listing remains blocked.</p>}</div>}
    <div className="border-t border-slate-200 pt-7">
      <label className="flex items-start gap-3 text-sm font-semibold leading-6 text-slate-800">
        <input type="checkbox" checked={prohibitedContentConfirmed} onChange={(event) => { setProhibitedContentConfirmed(event.target.checked); if (event.target.checked) setProhibitedContentError(""); }} className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-600" aria-invalid={Boolean(prohibitedContentError)} />
        <span>I confirm that this listing does not promote prohibited or illegal content, including firearms or weapons, illegal drugs, pornography, prostitution, violent or extremist content, or other illegal goods or services.<span className="mt-1 block text-sm font-normal text-slate-600">Listings that violate these rules may be rejected or removed.</span></span>
      </label>
      {prohibitedContentError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{prohibitedContentError}</p>}
    </div>
    <div className="flex flex-col gap-3 border-t border-slate-200 pt-7 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-slate-600">{claimMode ? "Your claim will use the existing Business listing." : "You can review and edit everything afterward."}</p><button type="submit" disabled={submitting || Boolean(selectedExisting)} className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-5 py-3 font-bold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">{submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{claimMode ? "Claim this business" : "Create my free MicroSite"}</button></div>
  </form>;
}
