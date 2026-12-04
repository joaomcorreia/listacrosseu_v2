'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Eye, Pencil, Save } from 'lucide-react';
import SinglePageClaimedMicroSite from '@/components/business/SinglePageClaimedMicroSite';
import { getDashboardUiCopy, getMicroSiteEditorCopy, getMicroSiteUiCopy, getWhyChooseEditorCopy } from '@/i18n/translations';
import { resolvePublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import type { DashboardBusiness } from './DashboardPageClient';
import type { PublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import MicrositeVideosManager from '@/components/dashboard/MicrositeVideosManager';
import SectionEditorDialog from '@/components/dashboard/DraftSectionDialog';
import MicroSiteBenefitsEditor from './MicroSiteBenefitsEditor';
import BusinessMediaPicker from './BusinessMediaPicker';
import MicrositeAccordion from '@/components/MicrositeAccordion';
import MicroSiteAppearancePanel from './MicroSiteAppearancePanel';
import { OWNER_MICROSITE_SECTIONS } from '@/lib/owner-microsite-navigation';
import { MICROSITE_SYSTEM_PAGE_ORDER, moveMicrositePage, normalizeMicrositePageOrder, type MicrositePageId } from '@/lib/microsite-page-order';
import OpeningHoursEditor from './OpeningHoursEditor';
import MicroSiteAboutRichEditor from './MicroSiteAboutRichEditor';
type Business = DashboardBusiness;
type SectionEditorSnapshot = { section: string; content: Partial<Business>; sourceTextDirty: boolean };
type VideoSectionDraft = Pick<Business, 'microsite_videos' | 'microsite_featured_video_id' | 'youtube_channel_url' | 'videos_section_title'>;
type FaqSectionDraft = Pick<Business, 'faq_items'>;
type OpeningHoursSectionDraft = Pick<Business, 'opening_hours' | 'microsite_timezone'>;
type Layer = 'border' | 'overlay' | 'background' | 'text';
type Selection = { layer: Layer; section: string; elementKey?: string; textRole?: 'heading' | 'body' };
const LAYERS: Layer[] = ['background','border','overlay','text'];
const LABELS: Record<Layer, string> = { border: 'border', overlay: 'overlay', background: 'background', text: 'text' };
const LEGACY_SECTION_TITLE_FIELDS: Partial<Record<Section, keyof DashboardBusiness>> = { about: 'section_1_title', what_we_do: 'section_2_title', why_choose: 'section_3_title', videos: 'videos_section_title' };

type Section = import('@/lib/owner-microsite-navigation').OwnerMicroSiteSection;
export default function EditMicrositePage({ business, lang, saving, uploading, save, publish, unpublish, notice, setBusiness, uploadBackground, removeBackground, resetAppearance, published, publicHref, publishError, activeSection, onSectionChange }: {
  business: Business; lang: string; saving: boolean; uploading: boolean; save: () => Promise<void>; unpublish: () => Promise<void>; notice: string; publish: () => Promise<void>;
  setBusiness: (update: (current: Business) => Business) => void;
  uploadBackground: (file: File, section: string) => Promise<void>; removeBackground: (section: string) => Promise<void>;
  resetAppearance: (section: string) => Promise<void>;
  published: boolean; publicHref: string; publishError: string; activeSection: Section; onSectionChange: (section: Section) => void;
}) {

  const [hovered, setHovered] = useState<Selection | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [editMode, setEditMode] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [modalSaveError, setModalSaveError] = useState('');
  const [sourceTextDirty, setSourceTextDirty] = useState(false);
  const [dirtyAppearanceSections, setDirtyAppearanceSections] = useState<Set<string>>(new Set());
  const [resettingAppearanceSection, setResettingAppearanceSection] = useState<string | null>(null);
  const setContentBusiness = useCallback((update: (current: Business) => Business) => {
    setBusiness(update);
    setSourceTextDirty(true);
    setSaveMessage('Unsaved content changes.');
  }, [setBusiness]);
  const sectionTitleKey = ({ business: 'business', about: 'about', what_we_do: 'whatWeDo', why_choose: 'whyChoose', products: 'products', services: 'services', photos: 'photos', videos: 'videos', faq: 'faq', hours: 'hours', contact: 'contact' } as Record<string, string>)[activeSection];
  const [videosDialogOpen, setVideosDialogOpen] = useState(false);
  const [faqDialogOpen, setFaqDialogOpen] = useState(false);
  const [openingHoursDialogOpen, setOpeningHoursDialogOpen] = useState(false);
  const [sectionDialogOpen, setSectionDialogOpen] = useState(false);
  const [sectionEditorSnapshot, setSectionEditorSnapshot] = useState<SectionEditorSnapshot | null>(null);
  const [faqSectionDirty, setFaqSectionDirty] = useState(false);
  const [openingHoursSectionDirty, setOpeningHoursSectionDirty] = useState(false);
  const [openingHoursValid, setOpeningHoursValid] = useState(true);
  const [videosValid, setVideosValid] = useState(true);
  const [videosFormPending, setVideosFormPending] = useState(false);
  const [openingHoursAtOpen, setOpeningHoursAtOpen] = useState<OpeningHoursSectionDraft | null>(null);
  const [videosAtOpen, setVideosAtOpen] = useState<VideoSectionDraft | null>(null);
  const [faqAtOpen, setFaqAtOpen] = useState<FaqSectionDraft | null>(null);
  const [expandedFaqId, setExpandedFaqId] = useState<string | null>(null);
  const [panelPosition, setPanelPosition] = useState({ x: 8, y: 8 });
  const [anchor, setAnchor] = useState({ x: 24, y: 24 });
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 700 });
  const previewRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const appearance = useMemo(() => (section: string) => resolvePublishedMicrositeAppearance(business, section), [business]);
  const visibleSelection = editMode ? selected || hovered : null;
  const previewCopy = getDashboardUiCopy(lang);
  const microCopy = getMicroSiteUiCopy(lang);
  const editorCopy = getMicroSiteEditorCopy(lang);
  const whyChooseCopy = getWhyChooseEditorCopy(lang);
  const sectionTitle = microCopy[sectionTitleKey as keyof typeof microCopy];
  const [editingTitle, setEditingTitle] = useState<{ section: Section; heading: string; menuLabel: string } | null>(null);
  const defaultMenuLabel = (id: Section) => {
    const key = OWNER_MICROSITE_SECTIONS.find((section) => section.id === id)?.uiKey;
    if (id === 'contact') return microCopy.utilityContact;
    return key ? String(microCopy[key as keyof typeof microCopy] || id) : id;
  };
  const sectionLabel = (id: Section) => {
    const key = OWNER_MICROSITE_SECTIONS.find((section) => section.id === id)?.uiKey;
    const translated = key ? microCopy[key as keyof typeof microCopy] : '';
    const customTitle = String(business.microsite_section_titles?.[id] || '').trim();
    if (customTitle) return customTitle;
    const field = LEGACY_SECTION_TITLE_FIELDS[id];
    const custom = field ? String(business[field] || '').trim() : '';
    return custom || (id === 'business' ? business.name : translated) || id;
  };
  const inheritedPageOrder = normalizeMicrositePageOrder(business.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER);
  const pageOrder = normalizeMicrositePageOrder(business.microsite_page_order || inheritedPageOrder);
  const changePageOrder = (next: MicrositePageId[]) => {
    setBusiness(current => ({ ...current, microsite_page_order: next }));
    setSourceTextDirty(true);
    setSaveMessage('Unsaved page order changes. Save the draft and publish to update the live MicroSite.');
  };
  const restoreSectionDefaults = async (section: string) => {
    setResettingAppearanceSection(section);
    try {
      await resetAppearance(section);
    } catch {
      setSaveMessage('Could not reset this section. Please try again.');
      setResettingAppearanceSection(null);
      return;
    }
    setBusiness(current => {
      const appearance = { ...(current.microsite_appearance || {}) };
      delete appearance[section];
      const backgrounds = { ...(current.microsite_backgrounds || {}) };
      delete backgrounds[section];
      return { ...current, microsite_appearance: appearance, microsite_backgrounds: backgrounds };
    });
    setDirtyAppearanceSections(current => { const next = new Set(current); next.delete(section); return next; });
    setSelected(current => current?.section === section ? null : current);
    setHovered(current => current?.section === section ? null : current);
    setPanelOpen(false);
    setSaveMessage('Section appearance reset to the current Operations defaults.');
    setResettingAppearanceSection(null);
  };
  const accordionPanels = pageOrder.map((id) => OWNER_MICROSITE_SECTIONS.find((section) => section.id === id)).filter((section): section is typeof OWNER_MICROSITE_SECTIONS[number] => Boolean(section)).map(({ id }, index) => {
      const sectionId = id as Section;
      const label = sectionLabel(sectionId);
      const available = id === 'business' || business.microsite_defaults?.[id]?.available_to_businesses !== false;
      const visible = id === 'business' || business.section_enabled?.[id] !== false;
      const titleAction = editingTitle?.section === sectionId
        ? <div className="flex flex-wrap items-center gap-1 px-1" onClick={(event) => event.stopPropagation()}>
            <label className="sr-only" htmlFor={`microsite-title-${id}`}>{editorCopy.sectionTitle}</label>
            <input id={`microsite-title-${id}`} autoFocus maxLength={120} value={editingTitle.heading} onChange={(event) => setEditingTitle((current) => current ? { ...current, heading: event.target.value } : current)} className="h-9 w-40 rounded-md border border-slate-300 px-2 text-sm" />
            <label className="sr-only" htmlFor={`microsite-menu-label-${id}`}>{editorCopy.menuLabel}</label>
            <input id={`microsite-menu-label-${id}`} maxLength={80} value={editingTitle.menuLabel} onChange={(event) => setEditingTitle((current) => current ? { ...current, menuLabel: event.target.value } : current)} className="h-9 w-40 rounded-md border border-slate-300 px-2 text-sm" />
            <button type="button" onClick={() => {
              const { section, heading, menuLabel } = editingTitle;
              const titles = { ...(business.microsite_section_titles || {}) };
              const menus = { ...(business.microsite_menu_labels || {}) };
              if (heading.trim()) titles[section] = heading.trim(); else delete titles[section];
              if (menuLabel.trim()) menus[section] = menuLabel.trim(); else delete menus[section];
              setContentBusiness((current) => ({ ...current, microsite_section_titles: titles, microsite_menu_labels: menus }));
              setEditingTitle(null);
            }} className="min-h-9 rounded-md bg-blue-700 px-2 text-xs font-bold text-white">{editorCopy.apply}</button>
            <button type="button" onClick={() => setEditingTitle(null)} className="min-h-9 rounded-md border border-slate-300 px-2 text-xs font-bold text-slate-800">{editorCopy.cancel}</button>
          </div>
        : <button type="button" aria-label={`${editorCopy.editTitle}: ${label}`} title={editorCopy.editTitle} onClick={(event) => {
            event.stopPropagation();
            const heading = business.microsite_section_titles?.[sectionId] || (LEGACY_SECTION_TITLE_FIELDS[sectionId] ? String(business[LEGACY_SECTION_TITLE_FIELDS[sectionId]!] || '') : '') || (sectionId === 'business' ? business.name : label);
            const menuLabel = business.microsite_menu_labels?.[sectionId] || defaultMenuLabel(sectionId);
            setEditingTitle({ section: sectionId, heading, menuLabel });
          }} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><Pencil className="h-4 w-4" aria-hidden="true" /><span className="sr-only">{editorCopy.editTitle}</span></button>;
      return {
        id: `section-${id}`, title: label, titleAction, onOpen: () => onSectionChange(sectionId),
        actions: <><button type="button" disabled={id === 'business' || index < 2} onClick={() => changePageOrder(moveMicrositePage(pageOrder, id, -1))} aria-label={`${editorCopy.moveUp}: ${label}`} className="min-h-10 rounded border px-3 disabled:opacity-40">↑</button><button type="button" disabled={id === 'business' || index === pageOrder.length - 1} onClick={() => changePageOrder(moveMicrositePage(pageOrder, id, 1))} aria-label={`${editorCopy.moveDown}: ${label}`} className="min-h-10 rounded border px-3 disabled:opacity-40">↓</button></>,
        content: () => <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button type="button" onClick={() => openEditorForSection(id)} className="min-h-10 rounded-md bg-blue-700 px-4 text-sm font-bold text-white">{editorCopy.manageContent}</button>{!available && <span className="text-sm text-slate-600">{editorCopy.unavailableSection}</span>}</div>
          <section aria-label={`${label} ${editorCopy.preview}`} className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 sm:p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-800">{label} · {editorCopy.preview}</h3><button type="button" role="switch" aria-checked={editMode} onClick={() => { setEditMode(value => !value); setSelected(null); setHovered(null); setPanelOpen(false); }} className="min-h-9 rounded-full border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900">{editorCopy.editMode}: {editMode ? editorCopy.editModeOn : editorCopy.editModeOff}</button></div><div ref={previewRef} data-edit-microsite-preview data-preview-section={id} className="edit-microsite-preview relative" data-edit-mode={editMode ? 'on' : 'off'} data-active-layer={visibleSelection?.layer || ''} data-border-editing={editMode && selected?.layer === 'border' && panelOpen ? 'true' : undefined} tabIndex={editMode ? 0 : undefined} aria-label={`${label} ${editorCopy.preview}`} onPointerMove={onPointerMove} onPointerLeave={() => setHovered(null)} onClickCapture={onPreviewClick} onKeyDown={selectKeyboardLayer}>
          {visibleSelection?.section === id && !panelOpen && <button data-edit-layer-action type="button" onClick={() => { setSelected(visibleSelection); setPanelOpen(true); }} style={floatingPosition(150, 48)} className="edit-microsite-edit-action absolute z-50 inline-flex min-h-9 items-center gap-2 rounded-full bg-blue-700 px-3 py-1.5 text-sm font-bold text-white shadow-lg hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Edit {LABELS[visibleSelection.layer]}</button>}
          {selected?.section === id && panelOpen && <section ref={panelRef} data-microsite-settings aria-label={`Edit ${LABELS[selected.layer]}`} style={{ '--edit-panel-left': `${panelPosition.x}px`, '--edit-panel-top': `${panelPosition.y}px` } as React.CSSProperties} className="edit-microsite-settings absolute z-[60] max-h-[min(80svh,40rem)] w-[min(48rem,calc(100%-1rem))] overflow-y-auto rounded-xl border border-blue-200 bg-white p-3 text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-blue-700">{id.replaceAll('_', ' ')}</p><h4 className="text-base font-black text-slate-950">Edit {LABELS[selected.layer]}</h4></div><button type="button" onClick={() => { setSelected(null); setPanelOpen(false); }} className="rounded px-2 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-100">Done</button></div>
            <p className="mt-2 text-sm text-slate-700">Changes update this preview immediately. Save the draft and publish when you are ready.</p>
            <MicroSiteAppearancePanel section={id} label={label} lang={lang} appearance={appearance(id)} visible={visible} available={available} uploading={uploading || resettingAppearanceSection === id} expanded onAppearanceChange={(patch) => updateAppearance(id, patch)} onVisibilityChange={(checked) => { setBusiness(current => ({ ...current, section_enabled: { ...(current.section_enabled || {}), [id]: checked } })); setSourceTextDirty(true); setSaveMessage('Unsaved section visibility changes.'); }} onRestoreDefaults={() => restoreSectionDefaults(id)} onUploadBackground={(file) => uploadBackground(file, id)} onRemoveBackground={() => remove(id)} />
            {selected.layer === 'text' && <button type="button" className="mt-2 min-h-9 font-bold text-blue-800" onClick={() => openEditorForSection(id)}>Manage {label} content</button>}
          </section>}
          <SinglePageClaimedMicroSite listing={{ ...business, is_owner_preview: true }} lang={lang} editorSection={id} onEditorSectionChange={onSectionChange} />
        </div></section>
        </>,
      };
    });

  useEffect(() => { setSelected(null); setHovered(null); setPanelOpen(false); }, [activeSection]);
  const sourceLanguage = business.source_content_language || lang;
  const customReasonsIncomplete = (business.why_choose_reasons || []).some((id) => id.startsWith('custom_') && (() => {
    const item = (business.why_choose_items || []).find((row) => row.id === id);
    return !item?.title.trim() || !item?.description.trim();
  })());
  const videoSectionDraft = useCallback((value: Business): VideoSectionDraft => ({
    microsite_videos: (value.microsite_videos || []).map((video) => ({ ...video })),
    microsite_featured_video_id: value.microsite_featured_video_id || '',
    youtube_channel_url: value.youtube_channel_url || '',
    videos_section_title: value.videos_section_title || '',
  }), []);
  const openVideosEditor = useCallback(() => {
    setVideosAtOpen(videoSectionDraft(business));
    setVideosValid(true);
    setVideosFormPending(false);
    setSaveMessage('');
    setModalSaveError('');
    setVideosDialogOpen(true);
  }, [business, videoSectionDraft]);
  const videoSectionDirty = videosFormPending || Boolean(videosAtOpen && JSON.stringify(videoSectionDraft(business)) !== JSON.stringify(videosAtOpen));
  const discardVideosEdits = () => {
    const original = videosAtOpen;
    if (original) setBusiness((current) => ({ ...current, ...original, microsite_videos: (original.microsite_videos || []).map((video) => ({ ...video })) }));
  };
  const faqSectionDraft = useCallback((value: Business): FaqSectionDraft => ({ faq_items: (value.faq_items || []).map((item) => ({ ...item })) }), []);
  const openingHoursSectionDraft = useCallback((value: Business): OpeningHoursSectionDraft => ({ opening_hours: (value.opening_hours || []).map((item) => ({ ...item })), microsite_timezone: value.microsite_timezone || '' }), []);
  const openFaqEditor = useCallback(() => {
    setFaqAtOpen(faqSectionDraft(business));
    setFaqSectionDirty(false);
    setSaveMessage('');
    setModalSaveError('');
    setFaqDialogOpen(true);
  }, [business, faqSectionDraft]);
  const openOpeningHoursEditor = useCallback(() => {
    setOpeningHoursAtOpen(openingHoursSectionDraft(business));
    setOpeningHoursSectionDirty(false);
    setOpeningHoursValid(true);
    setSaveMessage('');
    setModalSaveError('');
    setOpeningHoursDialogOpen(true);
  }, [business, openingHoursSectionDraft]);
  const editorFields: Record<string, Array<keyof Business>> = {
    business: ['name', 'business_type', 'logo_url'],
    about: ['section_1_title', 'description', 'about_rich', 'about_image', 'about_image_disabled'],
    what_we_do: ['section_2_title', 'description_2', 'services'],
    products: ['products'],
    services: ['microsite_services'],
    why_choose: ['section_3_title', 'description_3', 'why_choose_reasons', 'why_choose_items'],
    photos: ['gallery_images'],
    contact: ['address_line1', 'address', 'postal_code', 'phone', 'contact_email', 'whatsapp_number', 'website', 'languages', 'microsite_contact_map_enabled', 'microsite_contact_qr_enabled'],
  };
  const sectionContent = (value: Business, section: string): Partial<Business> => Object.fromEntries((editorFields[section] || []).map((field) => [field, structuredClone(value[field])])) as Partial<Business>;
  const openEditorForSection = (section: string) => {
    onSectionChange(section as Section);
    setSaveMessage('');
    if (section === 'videos') { openVideosEditor(); return; }
    if (section === 'faq') { openFaqEditor(); return; }
    if (section === 'hours') { openOpeningHoursEditor(); return; }
    setModalSaveError('');
    setSectionEditorSnapshot({ section, content: sectionContent(business, section), sourceTextDirty });
    setSectionDialogOpen(true);
  };
  const sectionDialogDirty = Boolean(sectionEditorSnapshot && sectionEditorSnapshot.section === activeSection && JSON.stringify(sectionContent(business, activeSection)) !== JSON.stringify(sectionEditorSnapshot.content));
  const discardSectionEditor = () => {
    const snapshot = sectionEditorSnapshot;
    if (!snapshot) return;
    setBusiness((current) => ({ ...current, ...structuredClone(snapshot.content) }));
    setSourceTextDirty(snapshot.sourceTextDirty);
    setSectionDialogOpen(false);
  };
  const discardFaqEdits = () => {
    const original = faqAtOpen;
    if (original) setBusiness((current) => ({ ...current, faq_items: (original.faq_items || []).map((item) => ({ ...item })) }));
    setFaqSectionDirty(false);
  };
  const discardOpeningHoursEdits = () => {
    const original = openingHoursAtOpen;
    if (original) setBusiness((current) => ({ ...current, opening_hours: (original.opening_hours || []).map((item) => ({ ...item })), microsite_timezone: original.microsite_timezone || '' }));
    setOpeningHoursSectionDirty(false);
  };
  const rememberAnchor = (event: { clientX: number; clientY: number; currentTarget: HTMLDivElement }) => {
    const preview = event.currentTarget;
    previewRef.current = preview;
    const bounds = preview.getBoundingClientRect();
    setPreviewSize({ width: preview.clientWidth, height: preview.clientHeight });
    setAnchor({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };
  const rememberTextAnchor = (element: HTMLElement, preview: HTMLDivElement) => {
    previewRef.current = preview;
    const bounds = preview.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    setPreviewSize({ width: preview.clientWidth, height: preview.clientHeight });
    setAnchor({ x: rect.left - bounds.left, y: rect.bottom - bounds.top });
  };
  useEffect(() => {
    const preview = previewRef.current;
    const panel = panelRef.current;
    if (!selected || !panelOpen || !preview || !panel) return;
    const maxLeft = Math.max(8, preview.clientWidth - panel.offsetWidth - 8);
    const maxTop = Math.max(8, preview.clientHeight - panel.offsetHeight - 8);
    setPanelPosition({ x: Math.max(8, Math.min(anchor.x + 12, maxLeft)), y: Math.max(8, Math.min(anchor.y + 12, maxTop)) });
  }, [selected, panelOpen, anchor, previewSize]);
  const floatingPosition = (width: number, panelHeight: number) => {
    return {
      '--edit-panel-left': `${Math.max(8, Math.min(anchor.x + 12, previewSize.width - width - 8))}px`,
      '--edit-panel-top': `${Math.max(8, Math.min(anchor.y + 12, previewSize.height - panelHeight - 8))}px`,
    } as React.CSSProperties;
  };

  const locateLayer = useCallback((event: PointerEvent<HTMLDivElement>): Selection | null => {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    const stage = target.closest<HTMLElement>('[data-microsite-stage]');
    const text = target.closest<HTMLElement>('[data-microsite-text-key]');
    if (text?.dataset.micrositeTextKey) return { section: text.dataset.micrositeTextSection || stage?.dataset.micrositeSection || 'business', layer: 'text', elementKey: text.dataset.micrositeTextKey, textRole: text.dataset.micrositeTextRole === 'heading' ? 'heading' : 'body' };
    if (!stage) return null;
    const section = stage.dataset.micrositeSection || activeSection;
    const card = stage.querySelector<HTMLElement>('[data-microsite-card]');
    if (!card) return { section, layer: 'background' };
    const rect = card.getBoundingClientRect();
    const insideCard = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    const edge = 18;
    const nearBorder = event.clientX - rect.left <= edge || rect.right - event.clientX <= edge
      || event.clientY - rect.top <= edge || rect.bottom - event.clientY <= edge;
    if (insideCard && nearBorder) return { section, layer: 'border' };
    if (!insideCard) return { section, layer: 'background' };
    if (target.closest('[data-microsite-card]')) return { section, layer: 'overlay' };
    return { section, layer: 'background' };
  }, [activeSection]);

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    if (event.pointerType === 'touch') return;
    if ((event.target as Element).closest?.('[data-edit-layer-action]')) return;
    if (!selected) rememberAnchor(event);
    const next = locateLayer(event);
    setHovered((current) => current?.layer === next?.layer && current?.section === next?.section && current?.elementKey === next?.elementKey ? current : next);
  };
  const onPreviewClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!editMode) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-edit-layer-action]')) return;
    if (target.closest('[data-microsite-settings]')) return;
    if (!target.closest('[data-microsite-stage], [data-microsite-text-key]')) { setSelected(null); setPanelOpen(false); return; }
    // Keep the microsite section navigation usable while editing. Other preview
    // links/buttons remain ordinary controls; empty visual regions select layers.
    const sectionNavigation = target.closest('nav[aria-label="MicroSite sections"]');
    if (sectionNavigation) {
      setSelected(null); setHovered(null); setPanelOpen(false); return;
    }
    if (target.closest('nav[aria-label="Website languages"]')) { setSelected(null); setHovered(null); setPanelOpen(false); return; }
    if (target.closest('button, a, input, select, textarea') && !target.closest('[data-microsite-text-key]')) return;
    const next = locateLayer(event as unknown as PointerEvent<HTMLDivElement>);
    if (next) { event.preventDefault(); if (next.layer === 'text') { event.stopPropagation(); const text = target.closest<HTMLElement>('[data-microsite-text-key]'); if (text) rememberTextAnchor(text, event.currentTarget); } else rememberAnchor(event); setSelected(next); setPanelOpen(next.layer === 'text'); }
  };
  const selectKeyboardLayer = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editMode) return;
    if (event.target !== event.currentTarget) {
      if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('[data-microsite-text-key]')) {
        const text = event.target.closest<HTMLElement>('[data-microsite-text-key]')!;
        event.preventDefault();
        setSelected({ section: text.dataset.micrositeTextSection || activeSection, layer: 'text', elementKey: text.dataset.micrositeTextKey, textRole: text.dataset.micrositeTextRole === 'heading' ? 'heading' : 'body' });
        rememberTextAnchor(text, event.currentTarget); setPanelOpen(true);
      }
      return;
    }
    if (event.key === 'Escape') { setSelected(null); setHovered(null); setPanelOpen(false); return; }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Enter') return;
    event.preventDefault();
    const section = activeSection;
    if (event.key === 'Enter') { if (hovered?.section === section && !selected) setSelected(hovered); else if (selected?.section === section) setPanelOpen(true); return; }
    const current = selected?.section === section ? selected.layer : 'background';
    const position = LAYERS.indexOf(current);
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const layer = LAYERS[(position + offset + LAYERS.length) % LAYERS.length];
    const firstText = layer === 'text' ? event.currentTarget.querySelector<HTMLElement>('[data-microsite-text-key]') : null;
    previewRef.current = event.currentTarget;
    setPreviewSize({ width: event.currentTarget.clientWidth, height: event.currentTarget.clientHeight });
    setSelected({ section, layer, elementKey: firstText?.dataset.micrositeTextKey, textRole: firstText?.dataset.micrositeTextRole === 'heading' ? 'heading' : 'body' });
    setPanelOpen(false);
  };

  const updateAppearance = (section: string, patch: Partial<PublishedMicrositeAppearance>) => {
    setSaveMessage('Unsaved appearance changes.');
    setDirtyAppearanceSections(current => new Set(current).add(section));
    setBusiness((current) => ({
      ...current,
      microsite_appearance: {
        ...(current.microsite_appearance || {}),
        [section]: { ...(current.microsite_appearance?.[section] || {}), ...patch },
      },
    }));
  };
  const remove = removeBackground;
  const hasLocalUnsavedChanges = sourceTextDirty || dirtyAppearanceSections.size > 0 || videoSectionDirty || faqSectionDirty || openingHoursSectionDirty;

  const saveVideosDraft = async (): Promise<boolean> => {
    const saved = await saveDraft();
    if (saved) {
      setVideosAtOpen(videoSectionDraft(business));
      setVideosFormPending(false);
    }
    return saved;
  };
  const saveFaqDraft = async (): Promise<boolean> => {
    const saved = await saveDraft();
    if (saved) { setFaqAtOpen(faqSectionDraft(business)); setFaqSectionDirty(false); }
    return saved;
  };
  const saveOpeningHoursDraft = async (): Promise<boolean> => {
    const saved = await saveDraft();
    if (saved) { setOpeningHoursAtOpen(openingHoursSectionDraft(business)); setOpeningHoursSectionDirty(false); }
    return saved;
  };
  const saveDraft = async (): Promise<boolean> => {
    if (customReasonsIncomplete) { setSaveMessage(whyChooseCopy.customReasonRequired); return false; }
    setSaveMessage('');
    setModalSaveError('');
    try {
      await save();
      setSourceTextDirty(false);
      setDirtyAppearanceSections(new Set());
      setVideosAtOpen(videoSectionDraft(business));
      setVideosFormPending(false);
      setFaqAtOpen(faqSectionDraft(business));
      setFaqSectionDirty(false);
      setOpeningHoursAtOpen(openingHoursSectionDraft(business));
      setOpeningHoursSectionDirty(false);
      setSaveMessage('Draft saved. Publish changes to update the public MicroSite.');
      return true;
    }
    catch (failure) {
      setSaveMessage(failure instanceof Error ? failure.message : 'Could not save your changes. Your edits are still here; try again.');
      setModalSaveError(failure instanceof Error ? failure.message : 'Could not save your changes. Your edits are still here; try again.');
      return false;
    }
  };
  const changeBenefits = (reasons: string[], items: Array<{ id: string; title: string; description: string }>) => {
    setBusiness(current => ({ ...current, why_choose_reasons: reasons, why_choose_items: items }));
    setSourceTextDirty(true);
    setSaveMessage('Unsaved text changes.');
  };
  return <main className="min-w-0 space-y-5" data-edit-microsite-page onClickCapture={(event) => { const target = event.target; if (target instanceof Element && !target.closest('.edit-microsite-preview, [data-microsite-settings], [data-edit-layer-action]')) { setSelected(null); setPanelOpen(false); } }} onKeyDownCapture={(event) => { if (event.key === 'Escape' && selected) { setSelected(null); setHovered(null); setPanelOpen(false); } }}>
    <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">{previewCopy.editingMicroSite || 'Editing MicroSite'}</p><h1 className="mt-1 text-3xl font-black text-slate-950">{business.name}</h1><p className="mt-2 text-sm text-slate-600">Use Manage to edit this section. Select a visual layer to adjust its appearance.</p></div>
      <div className="flex min-w-0 flex-col gap-3 sm:items-end">
        <span data-testid="microsite-publication-state" aria-live="polite" className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm font-bold ${hasLocalUnsavedChanges ? 'bg-amber-100 text-amber-900' : published ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>{hasLocalUnsavedChanges ? 'Unsaved changes' : published ? 'Published' : 'Unpublished'}</span>
        <div role="group" aria-label="MicroSite actions" className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          <button type="button" onClick={() => void saveDraft()} disabled={saving || uploading || customReasonsIncomplete} title={customReasonsIncomplete ? whyChooseCopy.customReasonRequired : undefined} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"><Save className="h-4 w-4" aria-hidden="true" />{saving ? 'Saving…' : 'Save draft'}</button>
          <button type="button" disabled={saving || uploading || customReasonsIncomplete || hasLocalUnsavedChanges || business.claim_status !== 'verified'} title={customReasonsIncomplete ? whyChooseCopy.customReasonRequired : undefined} onClick={() => {setSaveMessage(''); void publish();}} className="min-h-11 rounded-lg bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">Publish changes</button>
          {published && <button type="button" disabled={saving || uploading || hasLocalUnsavedChanges} onClick={()=>{if(window.confirm('Unpublish this MicroSite?')) {setSaveMessage(''); void unpublish();}}} className="min-h-11 rounded-lg border border-slate-300 px-4 font-bold disabled:opacity-50">Unpublish</button>}
          {published && publicHref
            ? <a href={publicHref} target="_blank" rel="noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:flex-none"><Eye className="h-4 w-4" aria-hidden="true" />View live</a>
            : <button type="button" disabled aria-describedby="microsite-view-live-hint" className="inline-flex min-h-11 flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 font-bold text-slate-400 sm:flex-none"><Eye className="h-4 w-4" aria-hidden="true" />View live</button>}
        </div>
        {!published && <p id="microsite-view-live-hint" className="text-xs text-slate-500 sm:text-right">Save a draft, then select Publish changes.</p>}
      </div>
    </header>
    <section aria-label={`${sectionTitle} section controls`}><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black text-slate-950">MicroSite pages and order</h2><button type="button" disabled={!business.microsite_page_order} onClick={() => { setBusiness(current => ({ ...current, microsite_page_order: null })); setSourceTextDirty(true); setSaveMessage('Unsaved reset to the platform default order. Save the draft and publish to update the live MicroSite.'); }} className="min-h-10 rounded border border-slate-300 px-3 font-bold text-slate-800 disabled:opacity-50">{editorCopy.restoreDefaultOrder}</button></div><MicrositeAccordion storageKey={`owner-microsite-panels-${business.id}`} activePanelId={`section-${activeSection}`} expandLabel={editorCopy.expandAll} collapseLabel={editorCopy.collapseAll} panels={accordionPanels} /></section>
    <div className="space-y-3" data-section-editors={activeSection}>
      {(saveMessage || notice) && <p role="status" className="rounded-lg bg-white px-4 py-3 text-sm text-slate-700">{saveMessage || notice}</p>}
      {publishError && <p role="alert" className="rounded-lg bg-white px-4 py-3 text-sm text-red-700">{publishError}</p>}
    </div>
    <SectionEditorDialog open={sectionDialogOpen} title={`Edit ${sectionTitle}`} sectionName={sectionTitle} dirty={sectionDialogDirty} saving={saving} saveDisabled={uploading || (activeSection === 'about' && sectionDialogDirty && business.description.length > 350 && business.description !== sectionEditorSnapshot?.content.description)} statusMessage={modalSaveError} statusKind="error" copy={activeSection === 'why_choose' ? whyChooseCopy.dialog : undefined} onClose={() => setSectionDialogOpen(false)} onDiscard={discardSectionEditor} onSave={saveDraft}>
      {activeSection === 'business' && <div className="space-y-4"><p className="text-sm text-slate-600">Edit the business name, short summary and logo. You can also select text in the preview to edit it inline.</p><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Business name<input value={business.name || ''} maxLength={120} onChange={(event) => setContentBusiness((current) => ({ ...current, name: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Business summary<input value={business.business_type || ''} maxLength={140} onChange={(event) => setContentBusiness((current) => ({ ...current, business_type: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label></div><div className="max-w-xl"><BusinessMediaPicker businessId={business.id} label="Business logo" value={business.logo_url || ''} onSelect={(logo_url) => setContentBusiness((current) => ({ ...current, logo_url }))} /></div></div>}
      {activeSection === 'about' && <div className="space-y-4"><p className="text-sm text-slate-600">Keep explanatory business information here. The preview updates as you edit.</p><label className="block text-sm font-semibold">Section heading<input value={business.section_1_title || ''} maxLength={140} onChange={(event) => setContentBusiness((current) => ({ ...current, section_1_title: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><div className="rounded-lg bg-slate-900 p-3"><MicroSiteAboutRichEditor plain={business.description || ''} rich={business.about_rich || ''} uiLang={lang} onChange={(description, about_rich) => setContentBusiness((current) => ({ ...current, description, about_rich }))} /></div></div>}
      {activeSection === 'about' && <BusinessMediaPicker businessId={business.id} label="Optional About image" value={business.about_image_disabled ? '' : business.about_image} onSelect={url=>setContentBusiness(b=>({...b,about_image:url,about_image_disabled:!url}))} />}
      {activeSection === 'what_we_do' && <div className="space-y-3"><label className="block font-semibold">Section heading<input className="block w-full rounded border p-2" value={business.section_2_title || ''} onChange={e => setContentBusiness(b => ({...b, section_2_title: e.target.value}))}/></label><label className="block font-semibold">General description<textarea className="block w-full rounded border p-2" maxLength={350} value={business.description_2 || ''} onChange={e => setContentBusiness(b => ({...b, description_2:e.target.value}))}/></label>{(business.services || []).map((row,index)=><fieldset key={index}><legend>Offering {index+1}</legend>{(['name','description'] as const).map(field=><label key={field}>{field}<input className="block w-full rounded border p-2" value={row[field] || ''} onChange={e=>setContentBusiness(b=>({...b,services:b.services?.map((v,i)=>i===index?{...v,[field]:e.target.value}:v)}))}/></label>)}<button type="button" onClick={()=>setContentBusiness(b=>({...b,services:b.services?.filter((_,i)=>i!==index)}))}>Remove</button></fieldset>)}<button type="button" disabled={(business.services?.length || 0)>=8} onClick={()=>setContentBusiness(b=>({...b,services:[...(b.services || []),{name:'',description:''}]}))}>Add offering</button></div>}
      {(activeSection === 'products' || activeSection === 'services') && (() => {
        const field = activeSection === 'products' ? 'products' : 'microsite_services';
        const items = business[field] || [];
        return <div className="space-y-4" data-testid={`microsite-${field}-editor`}>
          <p className="text-sm text-slate-600">These business-level items are shared MicroSite content. Changes stay in the draft until you save and publish.</p>
          {items.map((item, index) => <fieldset key={item.id || `${field}-${index}`} className="grid gap-3 rounded-xl border border-slate-200 p-4">
            <legend className="px-1 font-bold">{activeSection === 'products' ? 'Product' : 'Service'} {index + 1}</legend>
            <label className="block text-sm font-semibold">Name<input aria-label={`${activeSection} ${index + 1} name`} maxLength={120} value={item.name || ''} onChange={event => setContentBusiness(current => ({ ...current, [field]: (current[field] || []).map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row) }))} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3" /></label>
            <label className="block text-sm font-semibold">Description<textarea aria-label={`${activeSection} ${index + 1} description`} maxLength={350} rows={3} value={item.description || ''} onChange={event => setContentBusiness(current => ({ ...current, [field]: (current[field] || []).map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row) }))} className="mt-1 w-full rounded-lg border border-slate-300 p-3" /></label>
            <button type="button" onClick={() => setContentBusiness(current => ({ ...current, [field]: (current[field] || []).filter((_, rowIndex) => rowIndex !== index) }))} className="min-h-10 justify-self-start rounded-lg border border-red-200 px-3 font-semibold text-red-700 hover:bg-red-50">Remove {activeSection === 'products' ? 'product' : 'service'}</button>
          </fieldset>)}
          <button type="button" onClick={() => { const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${field}-${Date.now()}`; setContentBusiness(current => ({ ...current, [field]: [...(current[field] || []), { id, name: '', description: '' }] })); }} className="min-h-11 rounded-lg bg-blue-700 px-4 font-bold text-white hover:bg-blue-800">Add {activeSection === 'products' ? 'product' : 'service'}</button>
        </div>;
      })()}
      {activeSection === 'why_choose' && <div className="space-y-4"><p className="text-sm text-slate-600">{whyChooseCopy.whyChooseIntro}</p><MicroSiteBenefitsEditor lang={lang} sourceLanguage={sourceLanguage} reasons={business.why_choose_reasons || []} items={business.why_choose_items || []} sectionTitle={business.section_3_title || ''} onSectionTitleChange={(section_3_title) => setContentBusiness((current) => ({ ...current, section_3_title }))} legacyDescription={business.description_3} onChange={changeBenefits} /></div>}
      {activeSection === 'photos' && <div className="grid gap-4 sm:grid-cols-2">{Array.from({length:4},(_,i)=><BusinessMediaPicker key={i} businessId={business.id} label={'Photo '+(i+1)} value={business.gallery_images?.[i]} onSelect={url=>setContentBusiness(b=>{const images=[...(b.gallery_images || [])]; if(url) images[Math.min(i,images.length)]=url; else images.splice(i,1);return {...b,gallery_images:images};})}/>)}</div>}
      {activeSection === 'contact' && <div className="space-y-4"><p className="text-sm text-slate-600">Contact details are edited here; opening hours have their own section. Public visibility also depends on each contact field’s privacy setting.</p><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Street address<input value={business.address_line1 || business.address || ''} maxLength={180} onChange={(event) => setContentBusiness((current) => ({ ...current, address_line1: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Postcode<input value={business.postal_code || ''} maxLength={40} onChange={(event) => setContentBusiness((current) => ({ ...current, postal_code: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Phone<input value={business.phone || ''} maxLength={80} onChange={(event) => setContentBusiness((current) => ({ ...current, phone: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Business contact email<input type="email" value={business.contact_email || ''} maxLength={254} onChange={(event) => setContentBusiness((current) => ({ ...current, contact_email: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">WhatsApp<input value={business.whatsapp_number || ''} maxLength={80} onChange={(event) => setContentBusiness((current) => ({ ...current, whatsapp_number: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Website<input type="url" value={business.website || ''} maxLength={2000} onChange={(event) => setContentBusiness((current) => ({ ...current, website: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label></div><div className="grid gap-3 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={business.microsite_contact_map_enabled ?? Boolean((business.address_line1 || business.address) && business.city && business.visibility?.address !== false && business.visibility?.city !== false)} onChange={(event) => setContentBusiness((current) => ({ ...current, microsite_contact_map_enabled: event.target.checked }))} />{microCopy.showMap}</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={business.microsite_contact_qr_enabled !== false} onChange={(event) => setContentBusiness((current) => ({ ...current, microsite_contact_qr_enabled: event.target.checked }))} />{microCopy.showQrCode}</label></div></div>}
    </SectionEditorDialog>
    <SectionEditorDialog open={videosDialogOpen} title="Edit Videos" sectionName="Videos" dirty={videoSectionDirty} saving={saving} saveDisabled={!videosValid || videosFormPending || uploading} statusMessage={modalSaveError} statusKind="error" onClose={() => { setVideosDialogOpen(false); setVideosFormPending(false); }} onDiscard={discardVideosEdits} onSave={saveVideosDraft}>
      <MicrositeVideosManager videos={business.microsite_videos || []} featuredId={business.microsite_featured_video_id} channelUrl={business.youtube_channel_url} title={business.videos_section_title} disabled={saving || uploading} onValidityChange={setVideosValid} onPendingChange={setVideosFormPending} onChange={(next) => setBusiness((current) => ({ ...current, microsite_videos: next.videos, microsite_featured_video_id: next.featuredId, youtube_channel_url: next.channelUrl, videos_section_title: next.title }))} />
    </SectionEditorDialog>
    <SectionEditorDialog open={faqDialogOpen} title="Edit FAQ" sectionName="FAQ" dirty={faqSectionDirty} saving={saving} saveDisabled={uploading} statusMessage={modalSaveError} statusKind="error" onClose={() => setFaqDialogOpen(false)} onDiscard={discardFaqEdits} onSave={saveFaqDraft}>
      <div className="space-y-4" data-testid="microsite-faq-editor">
        <p className="text-sm text-slate-600">Add up to four questions and answers. Save the draft before publishing.</p>
        {(business.faq_items || []).map((item, index) => {
          const itemId = item.id || `faq-${index}`;
          const expanded = expandedFaqId === itemId;
          return <fieldset key={itemId} className="overflow-hidden rounded-xl border border-slate-200">
            <legend className="sr-only">Question {index + 1}</legend>
            <button type="button" aria-expanded={expanded} aria-controls={`faq-editor-${itemId}`} onClick={() => setExpandedFaqId(expanded ? null : itemId)} className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left font-semibold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><span className="truncate">{item.question?.trim() || `Question ${index + 1}`}</span><span aria-hidden="true">{expanded ? '−' : '+'}</span></button>
            <div id={`faq-editor-${itemId}`} hidden={!expanded} className="space-y-3 border-t border-slate-200 p-3">
              <label className="block text-sm font-semibold text-slate-800">Question
                <input aria-label={`FAQ question ${index + 1}`} maxLength={160} disabled={saving} value={item.question || ''} onChange={(event) => { const value = event.target.value; setBusiness((current) => ({ ...current, faq_items: (current.faq_items || []).map((row, rowIndex) => rowIndex === index ? { ...row, question: value } : row) })); setFaqSectionDirty(true); }} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block text-sm font-semibold text-slate-800">Answer
                <textarea aria-label={`FAQ answer ${index + 1}`} maxLength={350} rows={3} disabled={saving} value={item.answer || ''} onChange={(event) => { const value = event.target.value; setBusiness((current) => ({ ...current, faq_items: (current.faq_items || []).map((row, rowIndex) => rowIndex === index ? { ...row, answer: value } : row) })); setFaqSectionDirty(true); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <button type="button" disabled={saving} onClick={() => { if (!window.confirm(`Remove question ${index + 1} from this draft? It will not publish until you publish.`)) return; setBusiness((current) => ({ ...current, faq_items: (current.faq_items || []).filter((_, rowIndex) => rowIndex !== index) })); setFaqSectionDirty(true); setExpandedFaqId(null); }} className="min-h-10 rounded-lg border border-red-200 px-3 font-semibold text-red-700 hover:bg-red-50">Remove question</button>
            </div>
          </fieldset>;
        })}
        {(business.faq_items || []).length < 4 && <button type="button" disabled={saving} onClick={() => { const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `faq-${Date.now()}`; setBusiness((current) => ({ ...current, faq_items: [...(current.faq_items || []), { id, question: '', answer: '' }] })); setExpandedFaqId(id); setFaqSectionDirty(true); }} className="min-h-11 rounded-lg border border-blue-300 px-4 font-bold text-blue-800 hover:bg-blue-50">Add question</button>}
        {(business.faq_items || []).length >= 4 && <p className="text-sm text-slate-600">Maximum of four FAQ entries reached.</p>}
      </div>
    </SectionEditorDialog>
    <SectionEditorDialog open={openingHoursDialogOpen} title="Edit Opening Hours" sectionName="Opening Hours" dirty={openingHoursSectionDirty} saving={saving} saveDisabled={uploading || !openingHoursValid} statusMessage={modalSaveError} statusKind="error" onClose={() => setOpeningHoursDialogOpen(false)} onDiscard={discardOpeningHoursEdits} onSave={saveOpeningHoursDraft}>
      <OpeningHoursEditor value={business.opening_hours || []} timezone={business.microsite_timezone || ''} lang={lang} disabled={saving} onValidityChange={setOpeningHoursValid} onTimezoneChange={(microsite_timezone) => { setContentBusiness((current) => ({ ...current, microsite_timezone })); setOpeningHoursSectionDirty(true); }} onChange={(opening_hours) => { setBusiness((current) => ({ ...current, opening_hours })); setOpeningHoursSectionDirty(true); }} />
    </SectionEditorDialog>
    <a className="inline-flex min-h-11 items-center font-bold text-blue-800 underline" href={`/${lang}/dashboard?business=${business.id}&section=languages`}>Manage translations</a>
    <style jsx global>{`
      [data-edit-mode="on"] [data-microsite-stage] { cursor: crosshair; }
      [data-edit-microsite-page] [data-microsite-stage] [data-microsite-card] { position: relative; }
      [data-edit-microsite-page] [data-active-layer="border"] [data-microsite-card] { outline: 4px solid #facc15; outline-offset: 3px; }
      [data-edit-microsite-page] [data-border-editing="true"] [data-active-layer="border"] [data-microsite-card] { outline: none; }
      [data-edit-microsite-page] [data-active-layer="overlay"] [data-microsite-card] { box-shadow: inset 0 0 0 4px #facc15; }
      [data-edit-microsite-page] [data-microsite-text-active="true"] { outline: 3px solid #facc15; outline-offset: 2px; }
      [data-edit-microsite-page] [data-microsite-text-key]:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
      [data-edit-microsite-page] [data-active-layer="background"] [data-microsite-stage] { outline: 4px solid #facc15; outline-offset: -5px; }
      [data-edit-microsite-page] .edit-microsite-preview:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
      [data-edit-microsite-page] .edit-microsite-edit-action, [data-edit-microsite-page] .edit-microsite-settings { left: var(--edit-panel-left); top: var(--edit-panel-top); }
      @media (max-width: 639px) { [data-edit-microsite-page] .edit-microsite-settings { width: calc(100% - 1rem); } }
      @media (prefers-reduced-motion: reduce) { [data-edit-microsite-page] *, [data-edit-microsite-page] *::before, [data-edit-microsite-page] *::after { scroll-behavior: auto !important; transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; } }
    `}</style>
  </main>;
}
