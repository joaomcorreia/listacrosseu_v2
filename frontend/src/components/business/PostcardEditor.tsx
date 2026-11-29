'use client';

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { X } from 'lucide-react';
import ClaimedListingRenderer, { ClaimedListingViewData } from './ClaimedListingRenderer';
import PostcardCanvas from './PostcardCanvas';
import { resolvePresentationStyle } from '@/lib/presentationStyle';
import { AdditionalCategoryFields } from './CategoryAutocomplete';
import { useParams } from 'next/navigation';
import { getClaimedListingUiCopy } from '@/i18n/translations';

export type PostcardEditorValue = ClaimedListingViewData & { id?: number; canonical_path?: string; category_id?: number | string | null; additional_category_ids?: Array<number | string>; city_id?: number | string | null; visibility: Record<string, boolean> };
type Props = {
  value: PostcardEditorValue;
  onChange: (field: string, value: string | number | string[] | Record<string, boolean> | File) => void;
  categories?: Array<{ id: number; name: string }>;
  cityOptions?: Array<{ id: number; name: string }>;
  onLogoUpload?: (file: File | undefined) => void;
  onBackgroundUpload?: (file: File | undefined) => void;
  onLogoRemove?: () => void;
  onBackgroundRemove?: () => void;
  onGalleryUpload?: (slot: number, file: File | undefined) => void;
  onGalleryRemove?: (slot: number) => void;
  showMediaControls?: boolean;
  allowMediaUpload?: boolean;
  uploading?: boolean;
  showStyleControls?: boolean;
  showPreviewButton?: boolean;
  canvasMode?: 'editing' | 'preview';
  onSave?: () => void;
  onPublish?: () => void;
  onRepublish?: () => void;
  onUnpublish?: () => void;
  onViewLive?: () => void;
  saving?: boolean;
  published?: boolean;
};

const colors = [['#2563EB', 'Blue'], ['#16A34A', 'Green'], ['#0F766E', 'Teal'], ['#7C3AED', 'Purple'], ['#EA580C', 'Orange'], ['#DC2626', 'Red'], ['#0F172A', 'Dark navy'], ['#64748B', 'Gray']];

export default function PostcardEditor({ value, onChange, categories = [], cityOptions = [], onLogoUpload, onBackgroundUpload, onGalleryUpload, onGalleryRemove, allowMediaUpload = true, uploading = false, showStyleControls = true, showPreviewButton = true, canvasMode = 'editing', onSave, onPublish, onRepublish, onUnpublish, onViewLive, saving = false, published = false }: Props) {
  const params = useParams();
  const copy = getClaimedListingUiCopy(String(params?.lang || 'en'));
  const [previewOpen, setPreviewOpen] = useState(false);
  const [localLogoUrl, setLocalLogoUrl] = useState('');
  const [localBackgroundUrl, setLocalBackgroundUrl] = useState('');
  const [localAdditionalCategoryIds, setLocalAdditionalCategoryIds] = useState<Array<number | string>>(value.additional_category_ids || []);
  const logoObjectUrl = useRef('');
  const backgroundObjectUrl = useRef('');
  useEffect(() => () => {
    if (logoObjectUrl.current) URL.revokeObjectURL(logoObjectUrl.current);
    if (backgroundObjectUrl.current) URL.revokeObjectURL(backgroundObjectUrl.current);
  }, []);
  const localUpload = (file: File | undefined, field: 'logo_file' | 'background_file', setUrl: (url: string) => void, urlField: 'logo_url' | 'background_image', objectUrl: MutableRefObject<string>) => {
    if (!file) return;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    setUrl(url);
    onChange(field, file);
    onChange(urlField, url);
  };
  const handleLogoUpload = onLogoUpload || ((file?: File) => localUpload(file, 'logo_file', setLocalLogoUrl, 'logo_url', logoObjectUrl));
  const handleBackgroundUpload = onBackgroundUpload || ((file?: File) => localUpload(file, 'background_file', setLocalBackgroundUrl, 'background_image', backgroundObjectUrl));
  const listing = {
    ...value,
    logo_url: localLogoUrl || value.logo_url,
    background_image: localBackgroundUrl || value.background_image,
    category: categories.find((item) => item.id === Number(value.category_id)) || value.category,
  };
  const { overlayOpacity } = resolvePresentationStyle(listing);
  const editingCanvas = canvasMode === 'editing';
  const cardBackgrounds = [['#0F172A', 'Dark navy'], ['#1E293B', 'Slate'], ['#0F766E', 'Teal'], ['#1D4ED8', 'Blue']];
  const textPresets = [['#FFFFFF', '#DBEAFE', 'Light text'], ['#0F172A', '#334155', 'Dark text']];
  return <div className="space-y-4">
    {showStyleControls && <section className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Spotlight card appearance</p><div className="mt-2 flex flex-wrap gap-2">{cardBackgrounds.map(([color, label]) => <button key={color} type="button" title={label} aria-label={`Card background: ${label}`} onClick={() => onChange('card_background_color', color)} className="h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ backgroundColor: color, boxShadow: value.card_background_color === color ? `0 0 0 2px ${color}` : undefined }} />)}</div><div className="mt-3 flex flex-wrap gap-2">{textPresets.map(([primary, secondary, label]) => <button key={primary} type="button" onClick={() => { onChange('card_text_color', primary); onChange('card_secondary_text_color', secondary); }} className="rounded border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800">{label}</button>)}</div><p className="mt-2 text-xs text-slate-500">Choose a text preset when needed for contrast. Your choice is preserved.</p></section>}
    {editingCanvas && <div className="mx-auto w-full max-w-5xl rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold leading-5 text-blue-950"><p>{copy.privacyInstruction || 'Privacy controls: Use the eye icon to choose which information appears on your public listing.'}</p><p className="mt-1 font-bold">{copy.visibilityLegend || 'Show / hide on frontend'}</p><ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 font-medium"><li>{copy.visibleOnFrontend || 'Visible on public MicroSite'}</li><li>{copy.hiddenFromFrontend || 'Hidden from public MicroSite'}</li></ul></div>}
    <PostcardCanvas listing={listing} mode={canvasMode} categories={categories} cityOptions={cityOptions} onChange={editingCanvas ? onChange : undefined} onLogoUpload={editingCanvas ? handleLogoUpload : undefined} onBackgroundUpload={editingCanvas ? handleBackgroundUpload : undefined} allowMediaUpload={editingCanvas && allowMediaUpload} uploading={uploading} />
    {canvasMode === 'preview' && onChange && <section className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-4 text-slate-800"><AdditionalCategoryFields options={categories} primaryId={value.category_id} additionalIds={localAdditionalCategoryIds} onChange={(ids) => { setLocalAdditionalCategoryIds(ids); onChange('additional_category_ids', ids.map(String)); }} /></section>}
    {showStyleControls && <section className="mx-auto grid max-w-5xl gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{copy.borderColor}</p><div className="mt-2 flex flex-wrap gap-2">{colors.map(([color, label]) => <button key={color} type="button" title={label} aria-label={`Border color: ${label}`} onClick={() => onChange('accent_color', color)} className="h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ backgroundColor: color, boxShadow: value.accent_color === color ? '0 0 0 2px ' + color : undefined }} />)}</div></div><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{copy.overlayColor}</p><div className="mt-2 flex flex-wrap gap-2">{colors.map(([color, label]) => <button key={color} type="button" title={label} aria-label={`Overlay color: ${label}`} onClick={() => onChange('overlay_color', color)} className="h-8 w-8 rounded-full border-2 border-white ring-1 ring-slate-300" style={{ backgroundColor: color, boxShadow: (value.overlay_color || '#0F172A').toUpperCase() === color ? '0 0 0 2px ' + color : undefined }} />)}</div></div><label className="text-xs font-bold text-slate-700 sm:col-span-2">{copy.overlayOpacity} <span>{Math.round(overlayOpacity * 100)}%</span><input type="range" min="0" max="1" step="0.01" value={overlayOpacity} onChange={(event) => onChange('overlay_opacity', Number(event.target.value))} className="mt-2 w-full" aria-label="Overlay opacity" /></label></section>}
    {editingCanvas && (onGalleryUpload || onGalleryRemove) && <section className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-4"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{copy.businessPhotos}</p><p className="mt-1 text-sm text-slate-600">{copy.photosHelp}</p></div><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }, (_, slot) => { const image = value.gallery_images?.[slot] || ''; return <div key={slot} className="min-w-0"><div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-slate-100">{image ? <img src={image} alt={`Business photo ${slot + 1}`} className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center px-2 text-center text-xs text-slate-500">Photo {slot + 1}</span>}</div><label className="mt-2 block cursor-pointer text-center text-xs font-semibold text-blue-700 hover:underline">{image ? copy.replace : copy.upload}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(event) => onGalleryUpload?.(slot, event.target.files?.[0])} className="sr-only" /></label>{image && onGalleryRemove && <button type="button" onClick={() => onGalleryRemove(slot)} disabled={uploading} className="mt-1 block w-full text-xs font-semibold text-red-700 hover:underline">{copy.remove}</button>}</div>; })}</div></section>}
    {(onSave || onPublish || onRepublish || onUnpublish || onViewLive || showPreviewButton) && <div className="mx-auto flex max-w-5xl flex-wrap justify-end gap-2">{showPreviewButton && <button type="button" onClick={() => setPreviewOpen(true)} className="rounded border border-slate-300 bg-white px-4 py-3 font-bold text-slate-800">{copy.preview}</button>}{onSave && <button type="button" onClick={onSave} disabled={saving} className="rounded border border-blue-700 bg-white px-4 py-3 font-bold text-blue-700 disabled:opacity-60">{saving ? copy.savingDraft : copy.saveDraft}</button>}{!published && onPublish && <button type="button" onClick={onPublish} className="rounded bg-emerald-700 px-5 py-3 font-bold text-white">{copy.publish}</button>}{published && (onRepublish || onPublish) && <button type="button" onClick={onRepublish || onPublish} className="rounded bg-emerald-700 px-5 py-3 font-bold text-white">{copy.publishChanges}</button>}{onViewLive && published && (value.canonical_path ? <a href={value.canonical_path} target="_blank" rel="noopener noreferrer" className="rounded border border-emerald-700 bg-white px-4 py-3 font-bold text-emerald-800">{copy.viewLive}</a> : <button type="button" onClick={onViewLive} className="rounded border border-emerald-700 bg-white px-4 py-3 font-bold text-emerald-800">{copy.viewLive}</button>)}{published && onUnpublish && <button type="button" onClick={onUnpublish} className="rounded border border-slate-400 bg-white px-5 py-3 font-bold text-slate-700">{copy.unpublish}</button>}</div>}
    {previewOpen && <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/95 p-4 sm:p-10"><div className="mx-auto max-w-5xl"><button type="button" onClick={() => setPreviewOpen(false)} className="mb-4 inline-flex items-center gap-2 rounded bg-white px-4 py-2 font-bold text-slate-900"><X className="h-4 w-4" />{copy.closePreview}</button><ClaimedListingRenderer lang={String(params?.lang || 'en')} preview listing={{ ...listing, accent_color: value.accent_color, overlay_color: value.overlay_color, overlay_opacity: value.overlay_opacity, background_image: listing.background_image, logo_url: listing.logo_url, gallery_images: value.gallery_images, visibility: value.visibility }} /></div></div>}
  </div>;
}
