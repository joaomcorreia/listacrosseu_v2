'use client';

import type { ChangeEvent } from 'react';
import type { MicroSiteAppearance } from '@/components/business/MicroSiteFrame';
import { getMicroSiteEditorCopy } from '@/i18n/translations';

type Props = {
  section: string;
  label: string;
  lang: string;
  appearance: MicroSiteAppearance;
  visible: boolean;
  available: boolean;
  uploading: boolean;
  onAppearanceChange: (patch: Partial<MicroSiteAppearance>) => void;
  onVisibilityChange: (visible: boolean) => void;
  onRestoreDefaults: () => void;
  onUploadBackground: (file: File) => void | Promise<void>;
  onRemoveBackground: () => void | Promise<void>;
  expanded?: boolean;
};

export default function MicroSiteAppearancePanel({ section, label, lang, appearance, visible, available, uploading, onAppearanceChange, onVisibilityChange, onRestoreDefaults, onUploadBackground, onRemoveBackground, expanded = false }: Props) {
  const copy = getMicroSiteEditorCopy(lang);
  const mode = appearance.background_mode || (appearance.background_image ? 'image' : 'color');
  const inputClass = 'mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm';
  const colorClass = 'mt-1 block h-9 w-full min-w-0 cursor-pointer rounded border border-slate-300 bg-white p-1';
  const imageFile = appearance.background_image?.split('/').filter(Boolean).at(-1) || '';
  const handleUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void onUploadBackground(file);
  };

  return <details open={expanded} data-microsite-appearance-panel={section} aria-label={`${label} ${copy.appearanceSettings}`} className="rounded-lg border border-slate-200 bg-white">
    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-bold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">
      <span>{copy.appearanceSettings}</span><span aria-hidden="true" className="text-blue-700">+</span>
    </summary>
    <div className="grid gap-3 border-t border-slate-200 p-3 md:grid-cols-2 lg:grid-cols-4">
      <fieldset className="min-w-0 rounded-md border border-slate-200 p-3">
        <legend className="px-1 text-sm font-bold text-slate-900">{copy.background}</legend>
        <label className="block text-xs font-semibold text-slate-700">{copy.backgroundMode}
          <select aria-label={`${section} ${copy.backgroundMode}`} className={inputClass} value={mode} onChange={(event) => onAppearanceChange({ background_mode: event.target.value as MicroSiteAppearance['background_mode'] })}>
            <option value="image">{copy.image}</option><option value="color">{copy.backgroundColour}</option><option value="gradient">{copy.gradient}</option>
          </select>
        </label>
        {mode === 'image' && <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-blue-700">{imageFile ? copy.replaceImage : copy.uploadImage}<input aria-label={`${section} ${imageFile ? copy.replaceImage : copy.uploadImage}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={handleUpload} className="sr-only" /></label>
            {imageFile && <button type="button" disabled={uploading} onClick={() => void onRemoveBackground()} className="min-h-9 rounded-md border border-slate-300 px-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">{copy.removeImage}</button>}
          </div>
          {imageFile && <p className="truncate text-xs text-slate-600" title={imageFile}>{imageFile}</p>}
        </div>}
        {mode === 'color' && <label className="mt-2 block text-xs font-semibold text-slate-700">{copy.backgroundColour}<input aria-label={`${section} ${copy.backgroundColour}`} type="color" className={colorClass} value={appearance.background_color || '#0F172A'} onChange={(event) => onAppearanceChange({ background_color: event.target.value.toUpperCase() })} /></label>}
        {mode === 'gradient' && <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-slate-700">{copy.gradientStart}<input aria-label={`${section} ${copy.gradientStart}`} type="color" className={colorClass} value={appearance.gradient_color_1 || '#0F172A'} onChange={(event) => onAppearanceChange({ gradient_color_1: event.target.value.toUpperCase() })} /></label>
          <label className="text-xs font-semibold text-slate-700">{copy.gradientEnd}<input aria-label={`${section} ${copy.gradientEnd}`} type="color" className={colorClass} value={appearance.gradient_color_2 || '#2563EB'} onChange={(event) => onAppearanceChange({ gradient_color_2: event.target.value.toUpperCase() })} /></label>
          <label className="col-span-2 text-xs font-semibold text-slate-700">{copy.gradientDirection}<select aria-label={`${section} ${copy.gradientDirection}`} className={inputClass} value={appearance.gradient_direction || 'to bottom'} onChange={(event) => onAppearanceChange({ gradient_direction: event.target.value as MicroSiteAppearance['gradient_direction'] })}><option value="to bottom">{copy.topToBottom}</option><option value="to right">{copy.leftToRight}</option><option value="to bottom right">{copy.diagonal}</option></select></label>
        </div>}
      </fieldset>

      <fieldset className="min-w-0 rounded-md border border-slate-200 p-3">
        <legend className="px-1 text-sm font-bold text-slate-900">{copy.overlay}</legend>
        <label className="block text-xs font-semibold text-slate-700">{copy.overlayColour}<input aria-label={`${section} ${copy.overlayColour}`} type="color" className={colorClass} value={appearance.overlay_color || '#0F172A'} onChange={(event) => onAppearanceChange({ overlay_color: event.target.value.toUpperCase() })} /></label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">{copy.overlayOpacity} <span className="font-normal">{Math.round((appearance.overlay_opacity ?? 0.72) * 100)}%</span><input aria-label={`${section} ${copy.overlayOpacity}`} type="range" min="0" max="1" step="0.01" className="mt-3 block w-full" value={appearance.overlay_opacity ?? 0.72} onChange={(event) => onAppearanceChange({ overlay_opacity: Number(event.target.value) })} /></label>
      </fieldset>

      <fieldset className="min-w-0 rounded-md border border-slate-200 p-3">
        <legend className="px-1 text-sm font-bold text-slate-900">{copy.typography}</legend>
        <label className="block text-xs font-semibold text-slate-700">{copy.headingColour}<input aria-label={`${section} ${copy.headingColour}`} type="color" className={colorClass} value={appearance.heading_color || appearance.text_color || '#FFFFFF'} onChange={(event) => onAppearanceChange({ heading_color: event.target.value.toUpperCase() })} /></label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">{copy.bodyTextColour}<input aria-label={`${section} ${copy.bodyTextColour}`} type="color" className={colorClass} value={appearance.body_text_color || appearance.text_color || '#FFFFFF'} onChange={(event) => onAppearanceChange({ body_text_color: event.target.value.toUpperCase() })} /></label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">{copy.linkColour}<input aria-label={`${section} ${copy.linkColour}`} type="color" className={colorClass} value={appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF'} onChange={(event) => onAppearanceChange({ link_color: event.target.value.toUpperCase() })} /></label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">{copy.linkHoverColour}<input aria-label={`${section} ${copy.linkHoverColour}`} type="color" className={colorClass} value={appearance.link_hover_color || appearance.link_color || appearance.body_text_color || appearance.text_color || '#FFFFFF'} onChange={(event) => onAppearanceChange({ link_hover_color: event.target.value.toUpperCase() })} /></label>
      </fieldset>

      <fieldset className="min-w-0 rounded-md border border-slate-200 p-3">
        <legend className="px-1 text-sm font-bold text-slate-900">{copy.visibilityAndBorder}</legend>
        <label className="flex min-h-9 items-center gap-2 text-xs font-semibold text-slate-800"><input aria-label={copy.showSection} type="checkbox" checked={visible} disabled={!available || section === 'business'} onChange={(event) => onVisibilityChange(event.target.checked)} />{copy.showSection}</label>
        {!available && <p className="mt-1 text-xs text-slate-600">{copy.unavailableSection}</p>}
        <label className="mt-2 block text-xs font-semibold text-slate-700">{copy.borderColour}<input aria-label={`${section} ${copy.borderColour}`} type="color" className={colorClass} value={appearance.border_color || '#2563EB'} onChange={(event) => onAppearanceChange({ border_color: event.target.value.toUpperCase() })} /></label>
        <label className="mt-3 block text-xs font-semibold text-slate-700">{copy.borderWidth} <span className="font-normal">{Math.max(0, Math.min(8, Math.round(appearance.border_width ?? 4)))}px</span><input aria-label={`${section} ${copy.borderWidth}`} type="range" min="0" max="8" step="1" className="mt-2 block w-full" value={Math.max(0, Math.min(8, Math.round(appearance.border_width ?? 4)))} onChange={(event) => onAppearanceChange({ border_width: Number(event.target.value) })} /></label>
      </fieldset>
      <div className="flex flex-wrap items-start justify-between gap-3 md:col-span-2 lg:col-span-4">
        <p className="max-w-3xl text-xs text-slate-600">{copy.appearanceHelp}</p>
        <button type="button" onClick={onRestoreDefaults} className="min-h-9 rounded-md border border-slate-300 px-3 text-xs font-bold text-slate-800 hover:bg-slate-50">{copy.restoreDefaults}</button>
      </div>
    </div>
  </details>;
}

