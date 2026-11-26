'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { Eye, ImagePlus, RotateCcw, Save } from 'lucide-react';
import SinglePageClaimedMicroSite from '@/components/business/SinglePageClaimedMicroSite';
import { getDashboardUiCopy } from '@/i18n/translations';
import { resolvePublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import type { DashboardBusiness } from './DashboardPageClient';
import type { PublishedMicrositeAppearance } from '@/lib/micrositeAppearance';
import MicrositeVideosManager from '@/components/dashboard/MicrositeVideosManager';
import SectionEditorDialog from '@/components/dashboard/DraftSectionDialog';
import MicroSiteBenefitsEditor from './MicroSiteBenefitsEditor';
import BusinessMediaPicker from './BusinessMediaPicker';
import MicrositeAccordion from '@/components/MicrositeAccordion';
import { OWNER_MICROSITE_SECTIONS } from '@/lib/owner-microsite-navigation';
import { MICROSITE_SYSTEM_PAGE_ORDER, moveMicrositePage, normalizeMicrositePageOrder, type MicrositePageId } from '@/lib/microsite-page-order';
import OpeningHoursEditor from './OpeningHoursEditor';
import MicroSiteAboutRichEditor from './MicroSiteAboutRichEditor';
type Business = DashboardBusiness;
type SectionEditorSnapshot = { section: string; content: Partial<Business>; sourceTextDirty: boolean };
type VideoSectionDraft = Pick<Business, 'microsite_videos' | 'microsite_featured_video_id' | 'youtube_channel_url' | 'videos_section_title'>;
type FaqSectionDraft = Pick<Business, 'faq_items'>;
type OpeningHoursSectionDraft = Pick<Business, 'opening_hours'>;
type Layer = 'border' | 'overlay' | 'background' | 'text';
type Selection = { layer: Layer; section: string; elementKey?: string; textRole?: 'heading' | 'body' };
const LAYERS: Layer[] = ['background','border','overlay','text'];
function safeOverlayOpacity(value: number) { return Math.max(0, Math.min(0.9, Number.isFinite(value) ? value : 0)); }
const LABELS: Record<Layer, string> = { border: 'border', overlay: 'overlay', background: 'background', text: 'text' };

function safeBorderWidth(value: number) { return Math.max(0, Math.min(8, Math.round(Number.isFinite(value) ? value : 0))); }
type Section = import('@/lib/owner-microsite-navigation').OwnerMicroSiteSection;
export default function EditMicrositePage({ business, lang, saving, uploading, save, publish, unpublish, notice, setBusiness, uploadBackground, removeBackground, published, publicHref, publishError, activeSection, onSectionChange }: {
  business: Business; lang: string; saving: boolean; uploading: boolean; save: () => Promise<void>; unpublish: () => Promise<void>; notice: string; publish: () => Promise<void>;
  setBusiness: (update: (current: Business) => Business) => void;
  uploadBackground: (file: File, section: string) => Promise<void>; removeBackground: (section: string) => Promise<void>;
  published: boolean; publicHref: string; publishError: string; activeSection: Section; onSectionChange: (section: Section) => void;
}) {

  const [hovered, setHovered] = useState<Selection | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [editMode, setEditMode] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [modalSaveError, setModalSaveError] = useState('');
  const [sourceTextDirty, setSourceTextDirty] = useState(false);
  const [appearanceDirty, setAppearanceDirty] = useState(false);
  const setContentBusiness = useCallback((update: (current: Business) => Business) => {
    setBusiness(update);
    setSourceTextDirty(true);
    setSaveMessage('Unsaved content changes.');
  }, [setBusiness]);
  const sectionTitle = ({ business: 'Business', about: 'About Us', what_we_do: 'What We Do', why_choose: 'Why Choose Us', products: 'Products', services: 'Services', photos: 'Photos', videos: 'Videos', faq: 'FAQ', hours: 'Opening Hours', contact: 'Contact' } as Record<string, string>)[activeSection];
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
  const [draggedPage, setDraggedPage] = useState<MicrositePageId | null>(null);
  const [panelPosition, setPanelPosition] = useState({ x: 8, y: 8 });
  const [anchor, setAnchor] = useState({ x: 24, y: 24 });
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 700 });
  const previewRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const appearance = useMemo(() => (section: string) => resolvePublishedMicrositeAppearance(business, section), [business]);
  const visibleSelection = editMode ? selected || hovered : null;
  const previewCopy = getDashboardUiCopy(lang);
  const inheritedPageOrder = normalizeMicrositePageOrder(business.microsite_page_order_default || MICROSITE_SYSTEM_PAGE_ORDER);
  const pageOrder = normalizeMicrositePageOrder(business.microsite_page_order || inheritedPageOrder);
  const pageLabels = Object.fromEntries(OWNER_MICROSITE_SECTIONS.map(section => [section.id, section.label])) as Record<MicrositePageId, string>;
  const changePageOrder = (next: MicrositePageId[]) => {
    setBusiness(current => ({ ...current, microsite_page_order: next }));
    setSourceTextDirty(true);
    setSaveMessage('Unsaved page order changes. Save the draft and publish to update the live MicroSite.');
  };
  const pageOrderPanel = <div><p className="mb-3 text-sm text-slate-600">{business.microsite_page_order ? 'Custom page order' : 'Inheriting the platform default order'}. Business / Home stays first. Changes are saved as a draft and affect the public MicroSite only when published.</p><ol className="space-y-2">{pageOrder.map((id, index) => <li key={id} draggable={id !== 'business'} onDragStart={() => setDraggedPage(id)} onDragOver={event => event.preventDefault()} onDrop={() => { if (!draggedPage || id === 'business') return; const next = [...pageOrder]; const from = next.indexOf(draggedPage); const to = next.indexOf(id); next.splice(from, 1); next.splice(to, 0, draggedPage); changePageOrder(normalizeMicrositePageOrder(next)); setDraggedPage(null); }} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2"><span aria-hidden="true" className="cursor-grab px-2 text-slate-500">⠿</span><span className="min-w-0 flex-1 font-semibold">{pageLabels[id] || id}</span><button type="button" disabled={id === 'business' || index < 2} onClick={() => changePageOrder(moveMicrositePage(pageOrder, id, -1))} aria-label={`Move ${pageLabels[id] || id} up`} className="min-h-10 rounded border px-3 disabled:opacity-40">↑</button><button type="button" disabled={id === 'business' || index === pageOrder.length - 1} onClick={() => changePageOrder(moveMicrositePage(pageOrder, id, 1))} aria-label={`Move ${pageLabels[id] || id} down`} className="min-h-10 rounded border px-3 disabled:opacity-40">↓</button></li>)}</ol><button type="button" disabled={!business.microsite_page_order} onClick={() => { setBusiness(current => ({ ...current, microsite_page_order: null })); setSourceTextDirty(true); setSaveMessage('Unsaved reset to the platform default. Save the draft and publish to remove the custom order.'); }} className="mt-4 min-h-11 rounded border border-slate-300 px-4 font-bold text-slate-800 disabled:opacity-50">Reset to Default</button></div>;
  const sectionAppearanceControls = (section: string) => {
    const value = appearance(section);
    const backgroundMode = value.background_mode || (value.background_image ? 'image' : 'color');
    const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';
    return <fieldset className="mt-5 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
      <legend className="px-2 font-bold text-slate-900">Section appearance</legend>
      <label className="text-sm font-semibold">Background mode<select aria-label={`${section} background mode`} className={inputClass} value={backgroundMode} onChange={event => updateAppearance(section, { background_mode: event.target.value as PublishedMicrositeAppearance['background_mode'] })}><option value="image">Image</option><option value="color">Color</option><option value="gradient">Gradient</option></select></label>
      {backgroundMode === 'color' && <label className="text-sm font-semibold">Background colour<input aria-label={`${section} background colour`} type="color" className={inputClass} value={value.background_color} onChange={event => updateAppearance(section, { background_color: event.target.value.toUpperCase() })} /></label>}
      {backgroundMode === 'gradient' && <>
        <label className="text-sm font-semibold">Gradient colour 1<input aria-label={`${section} gradient colour 1`} type="color" className={inputClass} value={value.gradient_color_1 || '#0F172A'} onChange={event => updateAppearance(section, { gradient_color_1: event.target.value.toUpperCase() })} /></label>
        <label className="text-sm font-semibold">Gradient colour 2<input aria-label={`${section} gradient colour 2`} type="color" className={inputClass} value={value.gradient_color_2 || '#2563EB'} onChange={event => updateAppearance(section, { gradient_color_2: event.target.value.toUpperCase() })} /></label>
        <label className="text-sm font-semibold">Gradient direction<select aria-label={`${section} gradient direction`} className={inputClass} value={value.gradient_direction || 'to bottom'} onChange={event => updateAppearance(section, { gradient_direction: event.target.value as PublishedMicrositeAppearance['gradient_direction'] })}><option value="to bottom">Top to bottom</option><option value="to right">Left to right</option><option value="to bottom right">Diagonal</option></select></label>
      </>}
      {backgroundMode === 'image' && <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-blue-700"><ImagePlus className="h-4 w-4" aria-hidden="true" />{value.background_image ? 'Replace background image' : 'Upload background image'}<input aria-label={`${section} background image`} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} className="sr-only" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void uploadBackground(file, section).then(() => updateAppearance(section, { background_mode: 'image' })); }} /></label>
        {value.background_image && <span className="max-w-full truncate text-sm text-slate-600">{value.background_image.split('/').pop()}</span>}
        {value.background_image && <button type="button" disabled={uploading} onClick={() => { void remove(section); }} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Remove image</button>}
      </div>}
      <label className="text-sm font-semibold">Overlay colour<input aria-label={`${section} overlay colour`} type="color" className={inputClass} value={value.overlay_color} onChange={event => updateAppearance(section, { overlay_color: event.target.value.toUpperCase() })} /></label>
      <label className="text-sm font-semibold">Overlay opacity <span className="font-normal">{Math.round(value.overlay_opacity * 100)}%</span><input aria-label={`${section} overlay opacity`} type="range" min="0" max="1" step="0.01" className="mt-3 block w-full" value={value.overlay_opacity} onChange={event => updateAppearance(section, { overlay_opacity: Number(event.target.value) })} /></label>
      <label className="text-sm font-semibold">Heading colour<input aria-label={`${section} heading colour`} type="color" className={inputClass} value={value.heading_color || value.text_color || '#FFFFFF'} onChange={event => updateAppearance(section, { heading_color: event.target.value.toUpperCase() })} /></label>
      <label className="text-sm font-semibold">Body text colour<input aria-label={`${section} body text colour`} type="color" className={inputClass} value={value.body_text_color || value.text_color || '#FFFFFF'} onChange={event => updateAppearance(section, { body_text_color: event.target.value.toUpperCase() })} /></label>
      <label className="text-sm font-semibold">Border colour<input aria-label={`${section} border colour`} type="color" className={inputClass} value={value.border_color} onChange={event => updateAppearance(section, { border_color: event.target.value.toUpperCase() })} /></label>
      <label className="text-sm font-semibold">Border width <span className="font-normal">{safeBorderWidth(value.border_width ?? 4)}px</span><input aria-label={`${section} border width`} type="range" min="0" max="8" step="1" className="mt-3 block w-full" value={safeBorderWidth(value.border_width ?? 4)} onChange={event => updateAppearance(section, { border_width: safeBorderWidth(Number(event.target.value)) })} /></label>
      <p className="text-xs text-slate-600 sm:col-span-2">Appearance changes update the preview immediately. Save the draft, then publish changes to update the public MicroSite.</p>
    </fieldset>;
  };
  const accordionPanels = [
    { id: 'page-order', title: 'Page Order', content: pageOrderPanel },
    ...pageOrder.map(id => OWNER_MICROSITE_SECTIONS.find(section => section.id === id)).filter((section): section is typeof OWNER_MICROSITE_SECTIONS[number] => Boolean(section)).map(({ id, label }) => {
      const available = id === 'business' || business.microsite_defaults?.[id]?.available_to_businesses !== false;
      const visible = id === 'business' || business.section_enabled?.[id] !== false;
      return { id: `section-${id}`, title: label, content: <><div className="flex flex-wrap items-center justify-between gap-3"><label className="inline-flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" checked={visible} disabled={!available || id === 'business'} onChange={event => { const checked = event.target.checked; setBusiness(current => ({ ...current, section_enabled: { ...(current.section_enabled || {}), [id]: checked } })); setSourceTextDirty(true); setSaveMessage('Unsaved section visibility changes.'); }} />Show section</label>{!available && <span className="text-sm text-slate-600">This section is unavailable publicly; you can still edit its saved content.</span>}<button type="button" onClick={() => onSectionChange(id)} className="min-h-11 rounded-lg bg-blue-700 px-4 font-bold text-white">Manage {label}</button></div>{sectionAppearanceControls(id)}</> };
    }),
  ];

  useEffect(() => { setSelected(null); setHovered(null); setPanelOpen(false); }, [activeSection]);
  const sourceLanguage = business.source_content_language || lang;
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
  const openingHoursSectionDraft = useCallback((value: Business): OpeningHoursSectionDraft => ({ opening_hours: (value.opening_hours || []).map((item) => ({ ...item })) }), []);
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
    contact: ['address_line1', 'address', 'postal_code', 'phone', 'contact_email', 'whatsapp_number', 'website', 'languages'],
  };
  const sectionContent = (value: Business, section: string): Partial<Business> => Object.fromEntries((editorFields[section] || []).map((field) => [field, structuredClone(value[field])])) as Partial<Business>;
  const openActiveSectionEditor = () => {
    setSaveMessage('');
    if (activeSection === 'videos') { openVideosEditor(); return; }
    if (activeSection === 'faq') { openFaqEditor(); return; }
    if (activeSection === 'hours') { openOpeningHoursEditor(); return; }
    setModalSaveError('');
    setSectionEditorSnapshot({ section: activeSection, content: sectionContent(business, activeSection), sourceTextDirty });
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
    if (original) setBusiness((current) => ({ ...current, opening_hours: (original.opening_hours || []).map((item) => ({ ...item })) }));
    setOpeningHoursSectionDirty(false);
  };
  const rememberAnchor = (event: { clientX: number; clientY: number }) => {
    const bounds = previewRef.current?.getBoundingClientRect();
    if (bounds) setAnchor({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };
  const rememberTextAnchor = (element: HTMLElement) => {
    const bounds = previewRef.current?.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (bounds) setAnchor({ x: rect.left - bounds.left, y: rect.bottom - bounds.top });
  };
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const measure = () => setPreviewSize({ width: preview.clientWidth, height: preview.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);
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
    if (next) { event.preventDefault(); if (next.layer === 'text') { event.stopPropagation(); const text = target.closest<HTMLElement>('[data-microsite-text-key]'); if (text) rememberTextAnchor(text); } else rememberAnchor(event); setSelected(next); setPanelOpen(next.layer === 'text'); }
  };
  const selectKeyboardLayer = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editMode) return;
    if (event.target !== event.currentTarget) {
      if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('[data-microsite-text-key]')) {
        const text = event.target.closest<HTMLElement>('[data-microsite-text-key]')!;
        event.preventDefault();
        setSelected({ section: text.dataset.micrositeTextSection || activeSection, layer: 'text', elementKey: text.dataset.micrositeTextKey, textRole: text.dataset.micrositeTextRole === 'heading' ? 'heading' : 'body' });
        rememberTextAnchor(text); setPanelOpen(true);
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
    const firstText = layer === 'text' ? previewRef.current?.querySelector<HTMLElement>('[data-microsite-text-key]') : null;
    setSelected({ section, layer, elementKey: firstText?.dataset.micrositeTextKey, textRole: firstText?.dataset.micrositeTextRole === 'heading' ? 'heading' : 'body' });
    setPanelOpen(false);
  };

  const updateAppearance = (section: string, patch: Partial<PublishedMicrositeAppearance>) => {
    setSaveMessage('Unsaved appearance changes.');
    setAppearanceDirty(true);
    setBusiness((current) => ({
      ...current,
      microsite_appearance: {
        ...(current.microsite_appearance || {}),
        [section]: { ...(current.microsite_appearance?.[section] || {}), ...patch },
      },
    }));
  };
  const upload = (event: ChangeEvent<HTMLInputElement>, section: string) => {
    const file = event.currentTarget.files?.[0]; if (file) void uploadBackground(file, section);
    event.currentTarget.value = '';
  };
  const remove = removeBackground;
  const hasLocalUnsavedChanges = sourceTextDirty || appearanceDirty || videoSectionDirty || faqSectionDirty || openingHoursSectionDirty;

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
    setSaveMessage('');
    setModalSaveError('');
    try {
      await save();
      setSourceTextDirty(false);
      setAppearanceDirty(false);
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
  const current: PublishedMicrositeAppearance = visibleSelection ? appearance(visibleSelection.section) : {};
  const changeBenefits = (reasons: string[], items: Array<{ id: string; title: string; description: string }>) => {
    setBusiness(current => ({ ...current, why_choose_reasons: reasons, why_choose_items: items }));
    setSourceTextDirty(true);
    setSaveMessage('Unsaved text changes.');
  };
  function resetSelection() {
    if (!selected) return;
    const {layer,section} = selected;
    const fields: Record<Layer, Array<keyof PublishedMicrositeAppearance>> = {
      background: ['background_image','background_mode','background_color','gradient_color_1','gradient_color_2','gradient_direction'],
      overlay: ['overlay_color','overlay_opacity'], border: ['border_color','border_width'], text: ['text_color','heading_color','body_text_color'],
    };
    setBusiness(current => {
      const overrides: PublishedMicrositeAppearance = {...current.microsite_appearance?.[section]};
      fields[layer].forEach(field => delete overrides[field]);
      const backgrounds = {...current.microsite_backgrounds};
      if (layer === 'background') delete backgrounds[section];
      return {...current, microsite_backgrounds:backgrounds, microsite_appearance:{...current.microsite_appearance,[section]:overrides}};
    });
    setAppearanceDirty(true);
  }
  const sectionImage = business.microsite_appearance?.[visibleSelection?.section || '']?.background_image || business.microsite_backgrounds?.[visibleSelection?.section || ''] || '';
  return <main className="min-w-0 space-y-5" data-edit-microsite-page onClickCapture={(event) => { const target = event.target; if (target instanceof Element && !target.closest('.edit-microsite-preview, [data-microsite-settings], [data-edit-layer-action]')) { setSelected(null); setPanelOpen(false); } }} onKeyDownCapture={(event) => { if (event.key === 'Escape' && selected) { setSelected(null); setHovered(null); setPanelOpen(false); } }}>
    <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">{previewCopy.editingMicroSite || 'Editing MicroSite'}</p><h1 className="mt-1 text-3xl font-black text-slate-950">{business.name}</h1><p className="mt-2 text-sm text-slate-600">Use Manage to edit this section. Select a visual layer to adjust its appearance.</p></div>
      <div className="flex min-w-0 flex-col gap-3 sm:items-end">
        <span data-testid="microsite-publication-state" aria-live="polite" className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm font-bold ${hasLocalUnsavedChanges ? 'bg-amber-100 text-amber-900' : published ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'}`}>{hasLocalUnsavedChanges ? 'Unsaved changes' : published ? 'Published' : 'Unpublished'}</span>
        <div role="group" aria-label="MicroSite actions" className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          <button type="button" onClick={() => void saveDraft()} disabled={saving || uploading} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"><Save className="h-4 w-4" aria-hidden="true" />{saving ? 'Saving…' : 'Save draft'}</button>
          <button type="button" disabled={saving || uploading || hasLocalUnsavedChanges || business.claim_status !== 'verified'} onClick={() => {setSaveMessage(''); void publish();}} className="min-h-11 rounded-lg bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">Publish changes</button>
          {published && <button type="button" disabled={saving || uploading || hasLocalUnsavedChanges} onClick={()=>{if(window.confirm('Unpublish this MicroSite?')) {setSaveMessage(''); void unpublish();}}} className="min-h-11 rounded-lg border border-slate-300 px-4 font-bold disabled:opacity-50">Unpublish</button>}
          {published && publicHref
            ? <a href={publicHref} target="_blank" rel="noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:flex-none"><Eye className="h-4 w-4" aria-hidden="true" />View live</a>
            : <button type="button" disabled aria-describedby="microsite-view-live-hint" className="inline-flex min-h-11 flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 font-bold text-slate-400 sm:flex-none"><Eye className="h-4 w-4" aria-hidden="true" />View live</button>}
        </div>
        {!published && <p id="microsite-view-live-hint" className="text-xs text-slate-500 sm:text-right">Save a draft, then select Publish changes.</p>}
      </div>
    </header>
    <section aria-label={`${sectionTitle} section controls`}><h2 className="mb-3 text-xl font-black text-slate-950">MicroSite pages and order</h2><MicrositeAccordion storageKey={`owner-microsite-panels-${business.id}`} panels={accordionPanels} /></section>
    <section aria-label="Microsite appearance preview" className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><button type="button" data-section-editor-launch onClick={openActiveSectionEditor} className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Manage {sectionTitle}</button><button type="button" role="switch" aria-checked={editMode} onClick={() => { setEditMode((value) => !value); setSelected(null); setHovered(null); setPanelOpen(false); }} className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">{previewCopy.editMode || 'Edit mode'}: {editMode ? previewCopy.editModeOn || 'On' : previewCopy.editModeOff || 'Off'}</button></div>
      <div ref={previewRef} data-edit-microsite-preview className="edit-microsite-preview relative" data-edit-mode={editMode ? 'on' : 'off'} data-active-layer={visibleSelection?.layer || ''} data-border-editing={editMode && selected?.layer === 'border' && panelOpen ? 'true' : undefined} tabIndex={editMode ? 0 : undefined} aria-label="Microsite preview. Use left and right arrow keys to choose a visual layer, Enter to edit it, and Escape to clear selection." onPointerMove={onPointerMove} onPointerLeave={() => setHovered(null)} onClickCapture={onPreviewClick} onKeyDown={selectKeyboardLayer}>
        {visibleSelection && !panelOpen && <button data-edit-layer-action type="button" onClick={() => { setSelected(visibleSelection); setPanelOpen(true); }} style={floatingPosition(150, 48)} className="edit-microsite-edit-action absolute z-50 inline-flex min-h-10 items-center gap-2 rounded-full bg-blue-700 px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{selected ? `Edit ${LABELS[visibleSelection.layer]}` : 'Click to edit'}</button>}
        <SinglePageClaimedMicroSite listing={business} lang={lang} editorSection={activeSection} onEditorSectionChange={onSectionChange} />
        {selected && panelOpen && <section ref={panelRef} data-microsite-settings aria-label={`Edit ${LABELS[selected.layer]}`} style={{ '--edit-panel-left': `${panelPosition.x}px`, '--edit-panel-top': `${panelPosition.y}px` } as React.CSSProperties} className={`edit-microsite-settings absolute z-[60] max-h-[min(75svh,34rem)] overflow-y-auto rounded-xl border border-blue-200 bg-white p-4 text-slate-900 shadow-2xl sm:p-5 ${selected.layer === 'text' ? 'w-[min(44rem,calc(100%-1rem))]' : 'w-[min(25rem,calc(100%-1rem))]'}`}>
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-blue-700">{selected.section.replaceAll('_', ' ')}</p><h2 className="text-lg font-black text-slate-950">Edit {LABELS[selected.layer]}</h2></div><button type="button" onClick={() => { setSelected(null); setPanelOpen(false); }} className="rounded px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Done</button></div>
          {selected.layer === 'border' && <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-800">Border color<input aria-label="Border color" type="color" value={current.border_color || '#2563EB'} onChange={(event) => updateAppearance(selected.section, { border_color: event.target.value })} className="mt-2 block h-11 w-full cursor-pointer rounded border border-slate-300 bg-white p-1" /></label><label className="text-sm font-semibold text-slate-800">Border thickness <span className="ml-1 font-normal">{safeBorderWidth(current.border_width ?? 4)}px</span><input aria-label="Border thickness" type="range" min="0" max="8" step="1" value={safeBorderWidth(current.border_width ?? 4)} onChange={(event) => updateAppearance(selected.section, { border_width: safeBorderWidth(Number(event.target.value)) })} className="mt-3 block w-full" /></label></div>}
          {selected.layer === 'overlay' && <div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-800">Overlay color<input aria-label="Overlay color" type="color" value={current.overlay_color || '#0F172A'} onChange={(event) => updateAppearance(selected.section, { overlay_color: event.target.value })} className="mt-2 block h-11 w-full cursor-pointer rounded border border-slate-300 bg-white p-1" /></label><label className="text-sm font-semibold text-slate-800">Overlay opacity <span className="ml-1 font-normal">{Math.round(safeOverlayOpacity(current.overlay_opacity ?? 0.72) * 100)}%</span><input aria-label="Overlay opacity" type="range" min="0" max="0.9" step="0.01" value={safeOverlayOpacity(current.overlay_opacity ?? 0.72)} onChange={(event) => updateAppearance(selected.section, { overlay_opacity: safeOverlayOpacity(Number(event.target.value)) })} className="mt-3 block w-full" /></label></div>}
          {selected.layer === 'background' && <div className="mt-4 grid gap-3"><label className="text-sm font-semibold">Background mode<select aria-label="Background mode" value={current.background_mode || (current.background_image ? 'image' : 'color')} onChange={(event) => updateAppearance(selected.section, { background_mode: event.target.value as PublishedMicrositeAppearance['background_mode'] })} className="mt-2 w-full rounded border border-slate-300 px-3 py-2"><option value="image">Image</option><option value="color">Color</option><option value="gradient">Gradient</option></select></label>{(current.background_mode || (current.background_image ? 'image' : 'color')) === 'color' && <label className="text-sm font-semibold">Background color<input aria-label="Background color" type="color" value={current.background_color || '#0F172A'} onChange={(event) => updateAppearance(selected.section, { background_mode: 'color', background_color: event.target.value })} className="mt-2 block h-11 w-full rounded border border-slate-300 p-1" /></label>}{current.background_mode === 'gradient' && <><label className="text-sm font-semibold">Gradient color 1<input aria-label="Gradient color 1" type="color" value={current.gradient_color_1 || '#0F172A'} onChange={(event) => updateAppearance(selected.section, { background_mode: 'gradient', gradient_color_1: event.target.value })} className="mt-2 block h-11 w-full rounded border border-slate-300 p-1" /></label><label className="text-sm font-semibold">Gradient color 2<input aria-label="Gradient color 2" type="color" value={current.gradient_color_2 || '#2563EB'} onChange={(event) => updateAppearance(selected.section, { background_mode: 'gradient', gradient_color_2: event.target.value })} className="mt-2 block h-11 w-full rounded border border-slate-300 p-1" /></label><label className="text-sm font-semibold">Direction<select aria-label="Gradient direction" value={current.gradient_direction || 'to bottom'} onChange={(event) => updateAppearance(selected.section, { background_mode: 'gradient', gradient_direction: event.target.value as PublishedMicrositeAppearance['gradient_direction'] })} className="mt-2 w-full rounded border border-slate-300 px-3 py-2"><option value="to bottom">Top to bottom</option><option value="to right">Left to right</option><option value="to bottom right">Diagonal</option></select></label></>}{(current.background_mode || (current.background_image ? 'image' : 'color')) === 'image' && <div className="flex flex-wrap items-center gap-3"><label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-blue-700"><ImagePlus className="h-4 w-4" aria-hidden="true" />Upload or replace image<input aria-label="Replace background image" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} className="sr-only" onChange={(event) => upload(event, selected.section)} /></label>{sectionImage && <button type="button" disabled={uploading} onClick={() => void remove(selected.section)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"><RotateCcw className="h-4 w-4" aria-hidden="true" />Remove image</button>}</div>}<span className="text-sm text-slate-600">Images belong to this section. Uploaded files are not offered as a media library.</span></div>}
          {selected.layer === 'text' && selected.elementKey && <div className="mt-3">
            {selected.elementKey === 'description' ? <button type="button" className="min-h-11 font-bold text-blue-800" onClick={openActiveSectionEditor}>Edit About text and formatting</button>
              : (['name','section_1_title','section_2_title'] as const).map(field => selected.elementKey === field && <label key={field} className="block font-semibold">Edit text<input className="mt-2 block w-full rounded border p-2" value={business[field] || ''} maxLength={120} onChange={e=>setContentBusiness(b=>({...b,[field]:e.target.value}))}/></label>)}
          </div>}
          {selected.layer === 'text' && <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="block font-semibold">Heading Colour<input aria-label="Heading Colour" type="color" className="mt-1 block h-10 w-full cursor-pointer rounded border border-slate-300" value={current.heading_color || current.text_color || '#ffffff'} onChange={event => updateAppearance(selected.section,{heading_color:event.target.value.toUpperCase()})}/></label><label className="block font-semibold">Body Text Colour<input aria-label="Body Text Colour" type="color" className="mt-1 block h-10 w-full cursor-pointer rounded border border-slate-300" value={current.body_text_color || current.text_color || '#ffffff'} onChange={event => updateAppearance(selected.section,{body_text_color:event.target.value.toUpperCase()})}/></label></div>}
          <button type="button" onClick={resetSelection} className="mt-4 rounded border border-slate-300 px-3 py-2 text-sm font-semibold">Reset to default</button>
          <p className="mt-4 text-xs text-slate-500">Changes preview immediately. Save your draft before publishing.</p>
        </section>}
      </div>
    </section>
    <div className="space-y-3" data-section-editors={activeSection}>
      {(saveMessage || notice) && <p role="status" className="rounded-lg bg-white px-4 py-3 text-sm text-slate-700">{saveMessage || notice}</p>}
      {publishError && <p role="alert" className="rounded-lg bg-white px-4 py-3 text-sm text-red-700">{publishError}</p>}
    </div>
    <SectionEditorDialog open={sectionDialogOpen} title={`Edit ${sectionTitle}`} sectionName={sectionTitle} dirty={sectionDialogDirty} saving={saving} saveDisabled={uploading || (activeSection === 'about' && sectionDialogDirty && business.description.length > 350 && business.description !== sectionEditorSnapshot?.content.description)} statusMessage={modalSaveError} statusKind="error" onClose={() => setSectionDialogOpen(false)} onDiscard={discardSectionEditor} onSave={saveDraft}>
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
      {activeSection === 'why_choose' && <div className="space-y-4"><p className="text-sm text-slate-600">Choose the reasons to show and edit each card. New reasons open for editing when added.</p><MicroSiteBenefitsEditor lang={lang} sourceLanguage={sourceLanguage} reasons={business.why_choose_reasons || []} items={business.why_choose_items || []} sectionTitle={business.section_3_title || ''} onSectionTitleChange={(section_3_title) => setContentBusiness((current) => ({ ...current, section_3_title }))} legacyDescription={business.description_3} onChange={changeBenefits} /></div>}
      {activeSection === 'photos' && <div className="grid gap-4 sm:grid-cols-2">{Array.from({length:4},(_,i)=><BusinessMediaPicker key={i} businessId={business.id} label={'Photo '+(i+1)} value={business.gallery_images?.[i]} onSelect={url=>setContentBusiness(b=>{const images=[...(b.gallery_images || [])]; if(url) images[Math.min(i,images.length)]=url; else images.splice(i,1);return {...b,gallery_images:images};})}/>)}</div>}
      {activeSection === 'contact' && <div className="space-y-4"><p className="text-sm text-slate-600">Contact details are edited here; opening hours have their own section. Public visibility also depends on each contact field’s privacy setting.</p><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Street address<input value={business.address_line1 || business.address || ''} maxLength={180} onChange={(event) => setContentBusiness((current) => ({ ...current, address_line1: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Postcode<input value={business.postal_code || ''} maxLength={40} onChange={(event) => setContentBusiness((current) => ({ ...current, postal_code: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Phone<input value={business.phone || ''} maxLength={80} onChange={(event) => setContentBusiness((current) => ({ ...current, phone: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Business contact email<input type="email" value={business.contact_email || ''} maxLength={254} onChange={(event) => setContentBusiness((current) => ({ ...current, contact_email: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">WhatsApp<input value={business.whatsapp_number || ''} maxLength={80} onChange={(event) => setContentBusiness((current) => ({ ...current, whatsapp_number: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label><label className="block text-sm font-semibold">Website<input type="url" value={business.website || ''} maxLength={2000} onChange={(event) => setContentBusiness((current) => ({ ...current, website: event.target.value }))} className="mt-1 min-h-11 w-full rounded border border-slate-300 px-3" /></label></div></div>}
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
      <OpeningHoursEditor value={business.opening_hours || []} lang={lang} disabled={saving} onValidityChange={setOpeningHoursValid} onChange={(opening_hours) => { setBusiness((current) => ({ ...current, opening_hours })); setOpeningHoursSectionDirty(true); }} />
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
