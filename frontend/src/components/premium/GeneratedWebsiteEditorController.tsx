'use client';

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { localizedContentFor, normalizeWebsiteLanguageConfig, type GeneratedWebsite, type GeneratedWebsiteAppearance, type SupportedLang } from './generated-page-schema';
import { PUBLIC_API_BASE_URL } from '@/lib/env.public';

type EditorContextValue = {
  draft: GeneratedWebsite;
  setDraft: Dispatch<SetStateAction<GeneratedWebsite>>;
  dirty: boolean;
  setDirty: Dispatch<SetStateAction<boolean>>;
  markDirty: () => void;
  activeLanguage: SupportedLang;
  setActiveLanguage: Dispatch<SetStateAction<SupportedLang>>;
  updateSection: (section: keyof GeneratedWebsite['website']['sections'], patch: Record<string, unknown>) => void;
  updateWebsiteConfig: (field: 'social_links' | 'location' | 'contact_form', value: unknown) => void;
  updateContact: (field: string, value: string, language?: SupportedLang) => void;
  updateAppearance: (next: GeneratedWebsiteAppearance) => void;
  updateMedia: (section: keyof GeneratedWebsite['website']['sections'], field: string, value: string) => void;
  uploadMedia: (target: { kind: 'logo' | 'hero' | 'gallery' | 'background'; section?: string; page?: 'homepage' | 'inner_page'; index?: number }, file: File) => Promise<string | null>;
  removeMedia: (target: { kind: 'logo' | 'gallery' | 'background'; section?: string; page?: 'homepage' | 'inner_page'; index?: number }) => Promise<boolean>;
  updateSettings: (patch: Record<string, unknown>) => void;
  updateTheme: (key: 'primary' | 'dark', value: string) => void;
  updateSectionDesign: (section: string, design: string) => void;
  requestSuggestion: (field: string, currentValue: string, language: SupportedLang, direction?: 'shorter' | 'longer', sectionContext?: Record<string, unknown>) => Promise<string>;
  generatePages: () => Promise<boolean>;
  saving: boolean;
  setSaving: Dispatch<SetStateAction<boolean>>;
  notice: string;
  setNotice: Dispatch<SetStateAction<string>>;
  error: string;
  saveDraft: () => Promise<boolean>;
  publish: () => Promise<boolean>;
};

const EditorContext = createContext<EditorContextValue | null>(null);

export function buildGeneratedWebsiteSavePayload(draft: GeneratedWebsite) {
  return { template_id: draft.template_id, template_variant: draft.template_variant, target_location: draft.website.target_location, target_city: draft.website.target_city, target_region: draft.website.target_region, target_country: draft.website.target_country, service_area: draft.website.service_area, layout_mode: draft.website.layout_mode, theme: draft.website.theme, effects: draft.website.effects, settings: draft.website.settings, appearance: draft.website.appearance, contact: draft.website.contact, language_config: draft.website.language_config, localized: draft.website.localized, sections: draft.website.sections, section_designs: draft.website.section_designs, selected_plan: draft.website.selected_plan, social_links: draft.website.social_links, location: draft.website.location, contact_form: draft.website.contact_form, review: draft.website.review };
}

export function GeneratedWebsiteEditorProvider({ initial, lang, children }: { initial: GeneratedWebsite; lang: string; children: ReactNode }) {
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const config = normalizeWebsiteLanguageConfig(initial.website.language_config, lang);
  const [activeLanguage, setActiveLanguage] = useState<SupportedLang>(() => ([config.primary, ...config.additional] as string[]).includes(lang) ? lang as SupportedLang : config.primary);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const markDirty = () => { setDirty(true); setNotice(''); setError(''); };
  const updateSection = (section: keyof GeneratedWebsite['website']['sections'], patch: Record<string, unknown>) => {
    setDraft((current) => {
      const nextConfig = normalizeWebsiteLanguageConfig(current.website.language_config, lang);
      const sharedFields = new Set(['enabled']);
      if (section === 'gallery' || section === 'opening_hours') sharedFields.add('items');
      if (section === 'hero') ['image', 'image_position', 'overlay', 'mode', 'slides'].forEach((field) => sharedFields.add(field));
      if (section === 'about') ['image', 'image_position', 'overlay', 'background_color', 'layout_width'].forEach((field) => sharedFields.add(field));
      if (section === 'contact') ['address', 'city', 'region', 'country'].forEach((field) => sharedFields.add(field));
      const sharedPatch = Object.fromEntries(Object.entries(patch).filter(([field]) => sharedFields.has(field)));
      const localizedPatch = Object.fromEntries(Object.entries(patch).filter(([field]) => !sharedFields.has(field)));
      const localized = { ...localizedContentFor(current.website) };
      const currentLanguage = { ...(localized[activeLanguage] || {}) } as Record<string, any>;
      const currentSections = { ...(currentLanguage.sections || {}) };
      if (Object.keys(localizedPatch).length) currentSections[section] = { ...(currentSections[section] || {}), ...localizedPatch };
      let website = { ...current.website, language_config: nextConfig, localized: { ...localized, [activeLanguage]: { ...currentLanguage, sections: currentSections } } };
      if (Object.keys(sharedPatch).length) website = { ...website, sections: { ...website.sections, [section]: { ...(website.sections[section] || {}), ...sharedPatch } } };
      if (activeLanguage === nextConfig.primary) website = { ...website, sections: { ...website.sections, [section]: { ...(website.sections[section] || {}), ...localizedPatch } } };
      return { ...current, website: { ...website, review: { required_sections: website.review?.required_sections || ['hero', 'about', 'services', 'contact'], confirmed_sections: (website.review?.confirmed_sections || []).filter((item) => item !== section), homepage_confirmed: false, confirmed_languages: website.review?.confirmed_languages || {}, ...(website.review || {}) } } };
    });
    markDirty();
  };
  const updateWebsiteConfig = (field: 'social_links' | 'location' | 'contact_form', value: unknown) => { setDraft((current) => ({ ...current, website: { ...current.website, [field]: value } })); markDirty(); };
  const updateContact = (field: string, value: string, language = activeLanguage) => {
    setDraft((current) => {
      if (['phone', 'whatsapp', 'email', 'website'].includes(field)) return { ...current, website: { ...current.website, contact: { ...current.website.contact, [field]: value } } };
      const localized = { ...localizedContentFor(current.website) };
      const currentLanguage = { ...(localized[language] || {}) } as Record<string, any>;
      return { ...current, website: { ...current.website, localized: { ...localized, [language]: { ...currentLanguage, contact: { ...(currentLanguage.contact || {}), [field]: value } } } } };
    });
    markDirty();
  };
  const updateAppearance = (next: GeneratedWebsiteAppearance) => { setDraft((current) => ({ ...current, website: { ...current.website, appearance: next } })); markDirty(); };
  const updateMedia = (section: keyof GeneratedWebsite['website']['sections'], field: string, value: string) => updateSection(section, { [field]: value });
  const uploadMedia = async (target: { kind: 'logo' | 'hero' | 'gallery' | 'background'; section?: string; page?: 'homepage' | 'inner_page'; index?: number }, file: File) => {
    setSaving(true); setNotice(''); setError('');
    try {
      const body = new FormData(); body.append('image', file); body.append('kind', target.kind); if (target.section) body.append('section', target.section); if (target.page) body.append('page', target.page); if (target.index !== undefined) body.append('index', String(target.index));
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/media/`, { method: 'POST', credentials: 'include', body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.website) throw new Error(data.detail || 'Unable to upload Website image.');
      setDraft((current) => ({ ...current, website: { ...current.website, ...data.website } })); setDirty(true); setNotice('Image uploaded'); return typeof data.media_url === 'string' ? data.media_url : null;
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to upload Website image.'); return null; } finally { setSaving(false); }
  };
  const removeMedia = async (target: { kind: 'logo' | 'gallery' | 'background'; section?: string; page?: 'homepage' | 'inner_page'; index?: number }) => {
    setSaving(true); setNotice(''); setError('');
    try {
      const query = new URLSearchParams({ kind: target.kind }); if (target.section) query.set('section', target.section); if (target.page) query.set('page', target.page); if (target.index !== undefined) query.set('index', String(target.index));
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/media/?${query}`, { method: 'DELETE', credentials: 'include' }); const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.website) throw new Error(data.detail || 'Unable to remove Website image.');
      setDraft((current) => ({ ...current, website: { ...current.website, ...data.website } })); setDirty(true); setNotice('Image removed'); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to remove Website image.'); return false; } finally { setSaving(false); }
  };
  const updateSettings = (patch: Record<string, unknown>) => { setDraft((current) => ({ ...current, website: { ...current.website, settings: { ...current.website.settings, ...patch } } })); markDirty(); };
  const updateTheme = (key: 'primary' | 'dark', value: string) => { setDraft((current) => ({ ...current, website: { ...current.website, theme: { ...current.website.theme, [key]: value } } })); markDirty(); };
  const updateSectionDesign = (section: string, design: string) => { setDraft((current) => ({ ...current, website: { ...current.website, section_designs: { ...(current.website.section_designs || {}), [section]: design }, review: { required_sections: current.website.review?.required_sections || ['hero', 'about', 'services', 'contact'], confirmed_sections: (current.website.review?.confirmed_sections || []).filter((item) => item !== section), homepage_confirmed: false, confirmed_languages: current.website.review?.confirmed_languages || {}, ...(current.website.review || {}) } } })); markDirty(); };
  const requestSuggestion = async (field: string, currentValue: string, language: SupportedLang, direction?: 'shorter' | 'longer', sectionContext?: Record<string, unknown>) => {
    const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/ai-suggest/`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': typeof document === 'undefined' ? '' : document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '' }, body: JSON.stringify({ field, current_value: currentValue, language, direction, section_context: sectionContext }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.suggestion) throw new Error('Unable to generate a suggestion.');
    return String(data.suggestion);
  };
  const generatePages = async () => {
    setSaving(true); setNotice(''); setError('');
    try {
      const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/generate-pages/`, { method: 'POST', credentials: 'include' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.website) throw new Error('Unable to generate pages right now.');
      setDraft((current) => ({ ...current, website: { ...current.website, ...data.website } }));
      setDirty(true); setNotice('Relevant website pages are ready to review.'); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to generate pages right now.'); return false; }
    finally { setSaving(false); }
  };
  const payload = () => buildGeneratedWebsiteSavePayload(draft);
  const saveDraft = async () => { setSaving(true); setNotice(''); setError(''); try { const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': typeof document === 'undefined' ? '' : document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '' }, body: JSON.stringify(payload()) }); const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.detail || 'Unable to save website changes.'); if (data.website) setDraft((current) => ({ ...current, ...data, website: { ...current.website, ...data.website } })); setDirty(false); setNotice('Saved'); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save website changes.'); return false; } finally { setSaving(false); } };
  const publish = async () => { setSaving(true); setNotice(''); setError(''); try { const response = await fetch(`${PUBLIC_API_BASE_URL}/api/dashboard/businesses/${draft.business_id}/website/publish/`, { method: 'POST', credentials: 'include', headers: { 'X-CSRFToken': typeof document === 'undefined' ? '' : document.cookie.split('; ').find((cookie) => cookie.startsWith('csrftoken='))?.split('=').slice(1).join('=') || '' } }); const data = await response.json().catch(() => ({})); if (!response.ok || !data.website) throw new Error(response.status === 402 ? 'Payment is required before publishing.' : 'Unable to publish the website.'); setDraft((current) => ({ ...current, ...data, website: { ...current.website, ...data.website } })); setDirty(false); setNotice('Published'); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to publish the website.'); return false; } finally { setSaving(false); } };
  return <EditorContext.Provider value={{ draft, setDraft, dirty, setDirty, markDirty, activeLanguage, setActiveLanguage, updateSection, updateWebsiteConfig, updateContact, updateAppearance, updateMedia, uploadMedia, removeMedia, updateSettings, updateTheme, updateSectionDesign, requestSuggestion, generatePages, saving, setSaving, notice, setNotice, error, saveDraft, publish }}>{children}</EditorContext.Provider>;
}

export function useGeneratedWebsiteEditor() {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useGeneratedWebsiteEditor must be used inside GeneratedWebsiteEditorProvider');
  return value;
}
