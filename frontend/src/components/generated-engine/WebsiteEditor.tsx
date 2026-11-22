'use client';
import { derivedPages } from './pages';
import { websiteLabels } from './languages';
import HeroSlidesInspector from './HeroSlidesInspector';
import { updateHeroSlide } from './hero-slides';
import SectionNavigator, { SECTION_LABELS } from './SectionNavigator';
import EffectsInspector from './EffectsInspector';
import { contentFields, reorderSection } from './editor-structure';
import './editor-layout.css';
import { translationStatus } from './translation';
import TranslationReadiness from './TranslationReadiness';
import { useCallback, useEffect, useRef, useState } from 'react';
import { acceptProposal, existingAIField, type Proposal } from './suggestions';
import { getPreset, TEMPLATE_PRESETS } from './presets';
import { LANGUAGE_NAMES, applyPreset, moveSection, readText, sectionText, selectLanguage, setLanguages, writeText, type Appearance, type Language, type TextTarget, type Website } from './model';
import './editor.css';

import { WEBSITE_LANGUAGES } from './languages';
import { type DraftTransport, type Publication } from './draft-transport';
import PublicationControls from './PublicationControls';

export default function WebsiteEditor({ initial, initialRevision, loadError, transport, initiallySaved = true, initialPublication, customerBackUrl }: { initial: Website; initialRevision: string; loadError: string; transport?: DraftTransport; initiallySaved?: boolean; initialPublication?: Publication | null; customerBackUrl?: string }) {
  const [pagePath,setPagePath]=useState('');
  const [tab,setTab]=useState<'content'|'design'|'effects'>('content');
  const [drawer,setDrawer]=useState('');
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [hintDismissed,setHintDismissed]=useState(true);
  useEffect(()=>{if(window.innerWidth<600)setWidth(390);else if(window.innerWidth<1000)setWidth(768);setHintDismissed(localStorage.getItem('ge-editor-hint-dismissed')==='1');const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setDrawer('');setSettingsOpen(false);}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[]);
  const [publication, setPublication] = useState(initialPublication);
  const [site, setSite] = useState(initial);
  const [revision, setRevision] = useState(initialRevision);
  const [saved, setSaved] = useState(initiallySaved ? JSON.stringify(initial) : '');
  const [language, setLanguage] = useState<Language>(initial.languages.primary);
  const [selected, setSelected] = useState('hero');
  const [target, setTarget] = useState<TextTarget>({ sectionId: 'hero', field: 'title' });
  const [width, setWidth] = useState(1280);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const previewUrl = transport?.previewUrl || '/local-generated-engine/preview';
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [translating, setTranslating] = useState(false);
  const translationInFlight = useRef(false);
  const [aiError, setAIError] = useState('');
  const aiInFlight = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<Website[]>([]);
  const iframe = useRef<HTMLIFrameElement>(null);
  const pending = useRef(0);
  const previewEditSequence = useRef(0);
  const current = useRef({ site, language, pagePath });
  useEffect(() => { current.current = { site, language, pagePath }; }, [site, language, pagePath]);
  useEffect(() => {
    if (initialRevision) { setSite(initial); setRevision(initialRevision); setSaved(initiallySaved ? JSON.stringify(initial) : ''); setLanguage(initial.languages.primary); }
  }, [initial, initialRevision, initiallySaved]);
  const change = useCallback((update: (draft: Website) => Website) => {
    if (translationInFlight.current) return;
    const draft = current.current.site;
    const next = update(draft);
    current.current = { ...current.current, site: next };
    setHistory((previous) => [...previous.slice(-19), draft]);
    setSite(next);
    setNotice('');
  }, []);
  const cancelProposal = useCallback(() => { pending.current += 1; setProposal(null); setAIError(''); }, []);
  const selectTarget = useCallback((next: TextTarget) => { setTarget(next); setSelected(next.sectionId); setTab('content'); setDrawer('edit'); cancelProposal(); }, [cancelProposal]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframe.current?.contentWindow) return;
      if (event.data?.type === 'generated-engine:ready') { previewEditSequence.current=0; iframe.current?.contentWindow?.postMessage({ type: 'generated-engine:document', ...current.current, editSequence:0 }, window.location.origin); }
      if (event.data?.type === 'generated-engine:page') setPagePath(event.data.pagePath);
      if (event.data?.type === 'generated-engine:select') selectTarget(event.data.target);
      if (event.data?.type === 'generated-engine:change') { previewEditSequence.current=event.data.editSequence || 0; change((draft) => writeText(draft, event.data.language, event.data.target, event.data.value)); }
      if (event.data?.type === 'generated-engine:language') { setLanguage(selectLanguage(current.current.site, event.data.language)); cancelProposal(); }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [change, selectTarget, cancelProposal]);
  useEffect(() => { iframe.current?.contentWindow?.postMessage({ type: 'generated-engine:document', ...current.current, editSequence:previewEditSequence.current }, window.location.origin); }, [site, language, pagePath]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (JSON.stringify(site) !== saved) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [site, saved]);

  const availablePages=derivedPages(site,language);
  useEffect(()=>{if(!derivedPages(site,language).some(page=>page.path===pagePath))setPagePath('');},[site,language,pagePath]);
  const section = site.sections.find((entry) => entry.id === selected)!;
  const text = sectionText(site, selected, language);
  const defaults = getPreset(site.preset).sections.find((entry) => entry.type === section.type)!;
  const appearance = { ...defaults.appearance, ...section.appearance };
  const updateAppearance = (patch: Appearance) => change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, appearance: { ...entry.appearance, ...patch } } : entry) }));
  const dirty = JSON.stringify(site) !== saved;
  const missingTarget = site.sections.flatMap((row):TextTarget[] => ['hero','about','cta','contact'].includes(row.type) ? [{sectionId:row.id,field:'body'}] : row.type==='services' ? row.itemIds.map(itemId=>({sectionId:row.id,itemId,field:'body' as const})) : []).find(candidate=>!readText(site,language,candidate).trim());
  const save = async () => {
    setSaving(true); setSaveFailed(false); setNotice('');
    const snapshot = site;
    try {
      if (transport) {
        const payload = await transport.save(snapshot, revision);
        if (payload.publication) setPublication(payload.publication);
        setRevision(payload.revision); setSaved(JSON.stringify(snapshot)); setNotice('Saved draft.'); return;
      }
      const response = await fetch('/local-generated-engine/api/document', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify(snapshot) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || 'Could not save.');
      setRevision(payload.revision); setSaved(JSON.stringify(snapshot)); setNotice('Saved to the local draft.');
    } catch (error) { setSaveFailed(true); setNotice(error instanceof Error ? error.message : 'Could not save.'); }
    finally { setSaving(false); }
  };
  const translate = async (targets: Language[] = [language]) => {
    if (!transport?.translate || dirty || saving || suggesting || uploading || translationInFlight.current) return;
    translationInFlight.current = true; setTranslating(true); setNotice('Translating missing text...');
    cancelProposal();
    let nextRevision = revision;
    try {
      for (const targetLanguage of targets.filter(lang => lang !== site.languages.primary && site.languages.enabled.includes(lang))) {
      let remaining = 1;
      while (remaining > 0) {
        setNotice(`Translating missing ${LANGUAGE_NAMES[targetLanguage]} text...`);
        const payload = await transport.translate(targetLanguage, nextRevision);
        nextRevision = payload.revision; remaining = payload.remaining;
        current.current = {...current.current, site: payload.document};
        setSite(payload.document); setRevision(payload.revision); setSaved(JSON.stringify(payload.document)); setHistory([]);
        setNotice(remaining ? `${LANGUAGE_NAMES[targetLanguage]} saved; ${remaining} fields remaining...` : `${LANGUAGE_NAMES[targetLanguage]} saved.`);
      }
      }
      setNotice(`Missing translations saved for ${targets.filter(lang=>lang!==site.languages.primary).map(lang=>LANGUAGE_NAMES[lang]).join(', ')}. Other languages are unchanged. Review before publishing.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Translation failed. Previously saved text is preserved.'); }
    finally { translationInFlight.current = false; setTranslating(false); }
  };
  const suggest = async (requestedTarget: TextTarget = target) => {
    if (aiInFlight.current) return;
    aiInFlight.current = true;
    setAIError('');
    const requestId = ++pending.current;
    const original = readText(site, language, requestedTarget);
    setSuggesting(true); setProposal(null); setNotice('');
    try {
      if (transport) {
        const next = await transport.suggest(site, language, requestedTarget, proposal?.language === language && JSON.stringify(proposal.target) === JSON.stringify(requestedTarget) ? proposal.text : undefined);
        if (pending.current === requestId) { setProposal(next); setAttempt(attempt + 1); }
        return;
      }
      const response = await fetch('/local-generated-engine/api/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document: site, language, target: requestedTarget, current_value: original, attempt }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || 'Suggestion unavailable.');
      if (pending.current === requestId) { setProposal({ target: requestedTarget, language, original, text: payload.suggestion, source: payload.source }); setAttempt(attempt + 1); }
    } catch (error) { if (pending.current === requestId) setAIError(error instanceof Error ? error.message : 'Suggestion unavailable.'); }
    finally { aiInFlight.current = false; setSuggesting(false); }
  };
  const upload = async (file?: File, placement: 'background' | 'section' | 'logo' | 'slide' = 'background', slideId = 'primary') => {
    if (transport && file) {
      const sectionId = selected;
      setUploading(true); setNotice('Uploading image...');
      try {
        const result = await transport.upload(file, revision);
        setRevision(result.revision);
        if (placement === 'slide') {
          change(draft => updateHeroSlide({ ...draft, shared: { ...draft.shared, media: { ...draft.shared.media, [result.asset_id]: result.asset } } }, sectionId, slideId, { mediaId: result.asset_id }));
          return;
        }
        change((draft) => ({ ...draft, ...(placement === 'logo' ? { logoMediaId: result.asset_id } : {}), shared: { ...draft.shared, media: { ...draft.shared.media, [result.asset_id]: result.asset }, ...(placement === 'logo' ? { logo: result.asset.src } : {}) }, sections: draft.sections.map((entry) => entry.id !== sectionId || placement === 'logo' ? entry : placement === 'background' ? { ...entry, appearance: { ...entry.appearance, image: result.asset.src } } : { ...entry, media: entry.type === 'gallery' ? [...entry.media, result.asset_id] : [result.asset_id] }) }));
      } catch (error) { setNotice(error instanceof Error ? error.message : 'Upload failed.'); }
      finally { setUploading(false); }
      return;
    }
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2_000_000) { setNotice('Choose a PNG, JPEG or WebP smaller than 2 MB.'); return; }
    const sectionId = selected;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      if (placement === 'slide') {
        const id = `upload-${crypto.randomUUID().slice(0, 8)}`;
        change(draft => updateHeroSlide({ ...draft, shared: { ...draft.shared, media: { ...draft.shared.media, [id]: { src } } } }, sectionId, slideId, { mediaId: id }));
        return;
      }

      change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === sectionId ? { ...entry, appearance: { ...entry.appearance, image: src } } : entry) }));
    };
    reader.onerror = () => setNotice('Could not read this image.');
    reader.readAsDataURL(file);
  };
  const addItem = () => {
    const id = `item-${crypto.randomUUID().slice(0, 8)}`;
    change((draft) => {
      const next = { ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, itemIds: [...entry.itemIds, id] } : entry) };
      if (section.type === 'services') next.shared = { ...next.shared, offers: { ...next.shared.offers, [id]: { price: null, currency: 'EUR' } } };
      return writeText(writeText(next, language, { sectionId: selected, itemId: id, field: 'title' }, ''), language, { sectionId: selected, itemId: id, field: 'body' }, '');
    });
    selectTarget({ sectionId: selected, itemId: id, field: 'title' });
  };
  const editField = (field: TextTarget['field'], itemId?: string) => {
    const fieldTarget = { sectionId: selected, field, ...(itemId ? { itemId } : {}) };
    return <label key={`${itemId || ''}-${field}`} className="ge-editor-field">{field === 'body' ? (itemId && section.type==='faq' ? 'Answer' : section.type==='hero' ? 'Subtitle' : 'Text') : field === 'action' ? 'Button text' : field==='title' ? (itemId ? section.type==='faq'?'Question':'Name':'Heading') : 'Short introduction'}{itemId && <small> / {section.type === 'hero' ? `Slide ${(section.slides || []).findIndex(slide => slide.id === itemId) + 1}` : `Item ${section.itemIds.indexOf(itemId) + 1}`}</small>}{existingAIField(site, fieldTarget) && <button type="button" className="ge-field-ai" aria-label={`Suggest ${section.type} ${itemId ? `${itemId} ` : ''}${field}`} disabled={suggesting || !revision} onClick={() => { selectTarget(fieldTarget); void suggest(fieldTarget); }}>AI Suggest</button>}<small>{translationStatus(site, language, fieldTarget)}</small><textarea disabled={translating} aria-label={`${section.type} ${itemId ? `${itemId} ` : ''}${field} control`} rows={field === 'body' ? 4 : 2} value={readText(site, language, fieldTarget)} onFocus={() => selectTarget(fieldTarget)} onChange={(event) => change((draft) => writeText(draft, language, fieldTarget, event.target.value))} /></label>;
  };

  return <div className="ge-editor ge-editor-v3">
    <header className="ge-editor-top"><div><strong>ListAcrossEU <span>/ Website editor</span></strong><small>{site.shared.name}</small></div>{customerBackUrl&&<a href={customerBackUrl}>Back to Website</a>}
      <label>Editing<select aria-label="Editing language" value={language} onChange={(event) => { setLanguage(event.target.value as Language); cancelProposal(); }}>{site.languages.enabled.map((lang) => <option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}</option>)}</select></label> <div>{[[1280, 'Desktop'], [768, 'Tablet'], [390, 'Mobile']].map(([value, label]) => <button key={value} aria-pressed={width === value} onClick={() => setWidth(Number(value))}>{label}</button>)}</div> <span className="ge-editor-status">{translating?'Translating...':saving?'Saving...':saveFailed?'Save failed':dirty?'Unsaved changes':'Saved'}</span>
      <button disabled={!history.length} onClick={()=>{const previous=history[history.length-1];change(()=>transport?{...previous,shared:{...previous.shared,media:site.shared.media}}:previous);setHistory(history.slice(0,-1));cancelProposal();}}>Undo</button>
      <a href={`${previewUrl}?lang=${language}`} target="_blank" rel="noreferrer">Preview</a><button className="ge-editor-primary" disabled={saving||uploading||translating||!revision||!dirty} onClick={()=>void save()}>{saving?'Saving...':customerBackUrl?'Save draft':'Save local draft'}</button>
      {publication&&transport&&<button disabled={saving||uploading||dirty||!publication.entitlement.can_publish||site.languages.enabled.length>publication.entitlement.max_languages||(publication.status==='published'&&!publication.has_draft_changes)} onClick={async()=>{setSaving(true);try{const result=await transport.publication?.('publish',revision);if(result?.publication)setPublication(result.publication);}catch(error){setNotice(error instanceof Error?error.message:'Could not publish.');}finally{setSaving(false);}}}>{publication.status==='published'?'Publish Changes':'Publish'}</button>}
      <button aria-expanded={settingsOpen} onClick={()=>{setSettingsOpen(!settingsOpen);setDrawer('');}}>Website settings</button>
    </header>
    {!hintDismissed&&<div className="ge-editor-help">Select a section to edit its content and design. Use Effects for subtle movement.<button aria-label="Dismiss editor hint" onClick={()=>{setHintDismissed(true);localStorage.setItem('ge-editor-hint-dismissed','1');}}>Got it</button></div>}
    <div className="ge-mobile-tools"><button onClick={()=>setDrawer(drawer==='sections'?'':'sections')}>Sections</button><button onClick={()=>setDrawer(drawer==='edit'?'':'edit')}>Edit section</button></div>
    <div className="ge-editor-workspace" inert={translating} aria-busy={translating}>
      {drawer&&<button className="ge-drawer-backdrop" aria-label="Close panel" onClick={()=>setDrawer('')}/>}
      <aside aria-label="Page sections" className={`ge-editor-sidebar ge-section-panel ${drawer==='sections'?'ge-drawer-open':''}`}><button className="ge-panel-close" onClick={()=>setDrawer('')}>Close sections</button>
        <SectionNavigator site={site} selected={selected} onSelect={id=>selectTarget({sectionId:id,field:'title'})} onToggle={(id,enabled)=>change(draft=>({...draft,sections:draft.sections.map(s=>s.id===id?{...s,enabled}:s)}))} onMove={(id,dir)=>change(draft=>moveSection(draft,id,dir))} onReorder={(id,before)=>change(draft=>reorderSection(draft,id,before))}/>
        <div className="ge-editor-block"><label>Template<select aria-label="Website template" value={site.preset} onChange={(event) => { change((draft) => applyPreset(draft, getPreset(event.target.value))); cancelProposal(); }}>{TEMPLATE_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label><button type="button" disabled={saving || uploading} onClick={() => { change(draft => applyPreset(draft, getPreset(draft.preset))); cancelProposal(); }}>Apply selected preset</button><p className="ge-editor-hint">Switching applies the template order and layouts. Your text, languages, images, visibility and appearance overrides stay. Reset a section to use its new defaults.</p></div>
      </aside>
      <div className="ge-editor-main"><div className="ge-editor-preview-bar"><label>{websiteLabels(language).page}<select aria-label="Website page" value={pagePath} onChange={event=>{setPagePath(event.target.value);const page=availablePages.find(p=>p.path===event.target.value);const section=site.sections.find(s=>s.type===(page?.type==='home'?'hero':page?.type==='service'?'services':page?.type));if(section)selectTarget({sectionId:section.id,field:'title',...(page?.itemId?{itemId:page.itemId}:{})});}}>{availablePages.map(page=><option key={page.path} value={page.path}>{page.type==='service'?`${websiteLabels(language).services} / `:''}{page.label}</option>)}</select></label><span>{getPreset(site.preset).name}</span><small>{width}px · {language.toUpperCase()}</small></div><div className="ge-editor-canvas"><iframe ref={iframe} title="Live website preview" src={`${previewUrl}?editor=1`} style={{ width }} /></div><div className="ge-editor-notice" role="status">{loadError || notice || (dirty ? 'Changes appear immediately. Save to update the saved preview.' : 'Private working draft · publication requires an explicit action.')}</div></div>
      <aside aria-label="Section inspector" className={`ge-editor-sidebar ge-inspector ${drawer==='edit'?'ge-drawer-open':''}`}><button className="ge-panel-close" onClick={()=>setDrawer('')}>Close inspector</button><div className="ge-inspector-title"><h2>{SECTION_LABELS[section.type]}</h2><small>{LANGUAGE_NAMES[language]}{!section.enabled?' / Hidden section':''}</small></div>
        <div role="tablist" aria-label="Section tools" onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const names=['content','design','effects'] as const;const index=event.key==='Home'?0:event.key==='End'?2:(names.indexOf(tab)+(event.key==='ArrowRight'?1:2))%3;setTab(names[index]);document.getElementById(`ge-tab-button-${names[index]}`)?.focus();}}>{(['content','design','effects'] as const).map(value=><button role="tab" tabIndex={tab===value?0:-1} aria-selected={tab===value} aria-controls={`ge-tab-${value}`} id={`ge-tab-button-${value}`} key={value} onClick={()=>setTab(value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div>
        <div role="tabpanel" id="ge-tab-content" aria-labelledby="ge-tab-button-content" hidden={tab!=='content'}><div className="ge-editor-block"><h2>{section.type.replace('_', ' ')} <small> · {LANGUAGE_NAMES[language]}</small></h2><p className="ge-editor-hint">Click text on the website to edit it in place.</p>{contentFields(section.type).filter((field) => text[field] !== undefined).map((field) => editField(field))}{section.type === 'hero' && <HeroSlidesInspector site={site} section={section} change={change} editField={editField} busy={saving || uploading} upload={(file, id) => void upload(file, 'slide', id)} />}{section.itemIds.map((id) => <fieldset key={id}><legend>{id}</legend>{editField('title', id)}{editField('body', id)}{section.type === 'services' && <label>Price (shared)<input aria-label={`Price ${id}`} type="number" min="0" step="0.01" value={site.shared.offers[id]?.price ?? ''} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, offers: { ...draft.shared.offers, [id]: { ...draft.shared.offers[id], currency: 'EUR', price: event.target.value === '' ? null : Math.max(0, Number(event.target.value)) } } } }))} /></label>}<button onClick={() => change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, itemIds: entry.itemIds.filter((item) => item !== id) } : entry) }))}>Remove item</button></fieldset>)}{['services', 'faq', 'highlights'].includes(section.type) && <button disabled={section.itemIds.length >= 40} onClick={addItem}>Add item</button>}</div> {transport && <div className="ge-editor-block"><h2>Business media</h2>{section.type==='header'&&<><label>Logo<select aria-label="Website logo" value={site.logoMediaId || (site.shared.media['business-logo'] ? 'business-logo' : '')} onChange={(event) => change((draft) => ({ ...draft, logoMediaId: event.target.value, shared: { ...draft.shared, logo: draft.shared.media[event.target.value || 'business-logo']?.src || '' } }))}><option value="">Business default</option>{Object.keys(site.shared.media).map((id) => <option key={id} value={id}>{customerBackUrl ? `Image ${Object.keys(site.shared.media).indexOf(id) + 1}` : id}</option>)}</select></label><label>Upload logo<input aria-label="Upload logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading || saving} onChange={(event) => void upload(event.target.files?.[0], 'logo')} /></label></>}{['hero', 'about', 'gallery', 'cta'].includes(section.type) && <><label>Section image<select aria-label="Section image" value={section.type === 'gallery' ? '' : section.media[0] || ''} onChange={(event) => { const id = event.target.value; change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, media: entry.type === 'gallery' ? [...new Set([...entry.media, id].filter(Boolean))] : id ? [id] : [] } : entry) })); }}><option value="">{section.type === 'gallery' ? 'Add gallery image' : 'No image'}</option>{Object.keys(site.shared.media).map((id) => <option key={id} value={id}>{customerBackUrl ? `Image ${Object.keys(site.shared.media).indexOf(id) + 1}` : id}</option>)}</select></label>{section.type === 'gallery' && section.media.map((id) => <button key={id} onClick={() => change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, media: entry.media.filter((asset) => asset !== id) } : entry) }))}>Remove {customerBackUrl ? 'image' : id}</button>)}<label>Upload section image<input aria-label="Upload section image" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading || saving} onChange={(event) => void upload(event.target.files?.[0], 'section')} /></label></>}<small>PNG, JPEG or WebP, up to 10 MB. Selection is saved with the draft.</small></div>} <div className="ge-editor-block"><h2>Writing assistant</h2><p className="ge-editor-hint">Suggestions use your business details and the selected language. Accept changes the editor; Save updates the draft.</p><small>Selected: {target.sectionId.replaceAll('_', ' ')} / {target.field}</small><div className="ge-editor-actions"><button disabled={suggesting || !revision || !existingAIField(site, target)} onClick={() => void suggest()}>{suggesting ? 'Generating…' : 'AI Suggest'}</button>{suggesting && <button onClick={cancelProposal}>Cancel</button>}</div>{aiError && <div role="alert"><p>{aiError}</p><button disabled={suggesting} onClick={() => void suggest()}>Retry suggestion</button></div>}{proposal && <div className="ge-editor-proposal"><small>CURRENT OWNER CONTENT</small><blockquote>{proposal.original || '(Empty)'}</blockquote><small>AI PROPOSAL</small><p>{proposal.text}</p><small>Proposed {LANGUAGE_NAMES[proposal.language]} text</small><div className="ge-editor-actions"><button disabled={!acceptProposal(site, proposal)} onClick={() => { if (acceptProposal(site, proposal)) change((draft) => writeText(draft, proposal.language, proposal.target, proposal.text)); cancelProposal(); }}>Accept</button><button onClick={() => void suggest()}>Regenerate</button><button onClick={cancelProposal}>Cancel</button></div>{!acceptProposal(site, proposal) && <p>Text has changed. Regenerate before accepting.</p>}</div>}</div> {section.type==='opening_hours'&&<><details className="ge-editor-block" open={section.type === 'opening_hours'}><summary>Opening hours · shared</summary>{transport && <p>Edit opening hours in the business dashboard.</p>}<fieldset disabled={!!transport}>{site.shared.hours.map((hour, index) => <div className="ge-editor-hour" key={hour.day}><span>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][hour.day]}</span><input aria-label={`Opening time ${hour.day}`} type="time" disabled={hour.closed} value={hour.opens} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, hours: draft.shared.hours.map((row, i) => i === index ? { ...row, opens: event.target.value } : row) } }))} /><input aria-label={`Closing time ${hour.day}`} type="time" disabled={hour.closed} value={hour.closes} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, hours: draft.shared.hours.map((row, i) => i === index ? { ...row, closes: event.target.value } : row) } }))} /><label><input type="checkbox" aria-label={`Closed ${hour.day}`} checked={hour.closed} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, hours: draft.shared.hours.map((row, i) => i === index ? { ...row, closed: event.target.checked } : row) } }))} />Closed</label></div>)}</fieldset></details></>}{['header','footer','contact'].includes(section.type)&&<><details className="ge-editor-block"><summary>Business details · shared</summary>{transport && <p>These details come from your business. <a href={customerBackUrl ? customerBackUrl.replace('/dashboard/generated-website?', '/dashboard?section=claimed-listing&') : '/en/dashboard'} target="_blank" rel="noreferrer">Edit business details</a></p>}<fieldset disabled={!!transport}>{(['name', 'address', 'city', 'country', 'phone', 'whatsapp', 'email'] as const).map((key) => <label key={key}>{key}<input aria-label={`Shared ${key}`} value={site.shared[key]} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, [key]: event.target.value } }))} /></label>)}{(['latitude', 'longitude'] as const).map((key) => <label key={key}>{key}<input type="number" step="0.0001" value={site.shared.location[key] ?? ''} onChange={(event) => change((draft) => ({ ...draft, shared: { ...draft.shared, location: { ...draft.shared.location, [key]: Number(event.target.value) } } }))} /></label>)}</fieldset></details></>}</div>
        <div role="tabpanel" id="ge-tab-design" aria-labelledby="ge-tab-button-design" hidden={tab!=='design'}><div className="ge-editor-block"><h2>Section appearance</h2><label>Layout<select aria-label="Section layout" value={section.variant} onChange={e=>change(draft=>({...draft,sections:draft.sections.map(row=>row.id===selected?{...row,variant:e.target.value}:row)}))}>{[...new Set([section.variant, ...TEMPLATE_PRESETS.flatMap(p=>p.sections.filter(row=>row.type===section.type).map(row=>row.variant))])].map(value=><option key={value} value={value}>{value.replaceAll('-',' ')}</option>)}</select></label>{!['header','footer'].includes(section.type)&&<><label>Text alignment<select aria-label="Text alignment" value={section.appearance.align||'default'} onChange={e=>updateAppearance(e.target.value==='default'?{align:undefined}:{align:e.target.value as Appearance['align']})}>{['default','left','center','right'].map(v=><option key={v} value={v}>{v==='default'?'Template default':v}</option>)}</select></label><label>Section spacing<select aria-label="Section spacing" value={section.appearance.spacing||'default'} onChange={e=>updateAppearance(e.target.value==='default'?{spacing:undefined}:{spacing:e.target.value as Appearance['spacing']})}>{['default','compact','comfortable','generous'].map(v=><option key={v} value={v}>{v==='default'?'Template default':v}</option>)}</select></label></>}<div className="ge-editor-language-row"><label>Background<input aria-label="Section background" type="color" value={appearance.background || getPreset(site.preset).tokens.background} onChange={(event) => updateAppearance({ background: event.target.value })} /></label><label>Text colour<input aria-label="Section text colour" type="color" value={appearance.foreground || getPreset(site.preset).tokens.foreground} onChange={(event) => updateAppearance({ foreground: event.target.value })} /></label></div>{!['header','footer'].includes(section.type)&&<><label>Background image<select aria-label="Section background image" value={section.appearance.image === undefined ? 'default' : section.appearance.image === '' ? 'none' : Object.values(site.shared.media).some((media) => media.src === section.appearance.image) ? section.appearance.image : 'upload'} onChange={(event) => { if (event.target.value === 'default') { const next = { ...section.appearance }; delete next.image; change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, appearance: next } : entry) })); } else updateAppearance({ image: event.target.value === 'none' ? '' : event.target.value }); }}><option value="default">Template default</option><option value="none">No image</option>{Object.entries(site.shared.media).map(([id, media]) => <option key={id} value={media.src}>{customerBackUrl ? `Image ${Object.keys(site.shared.media).indexOf(id) + 1}` : id}</option>)}{section.appearance.image?.startsWith('data:') && <option value="upload">Uploaded image</option>}</select></label><label>Upload background<input aria-label="Upload background" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading || saving} onChange={(event) => void upload(event.target.files?.[0])} /></label><label>Overlay · {Math.round((appearance.overlay ?? .45) * 100)}%<input aria-label="Section overlay" type="range" min="0" max="1" step="0.05" value={appearance.overlay ?? .45} onChange={(event) => updateAppearance({ overlay: Number(event.target.value) })} /></label></>}<button onClick={() => change((draft) => ({ ...draft, sections: draft.sections.map((entry) => entry.id === selected ? { ...entry, appearance: {}, variant: defaults.variant } : entry) }))}>Reset section appearance</button></div></div>
        <div role="tabpanel" id="ge-tab-effects" aria-labelledby="ge-tab-button-effects" hidden={tab!=='effects'}><EffectsInspector preset={site.preset} section={section} onChange={motion=>change(draft=>({...draft,sections:draft.sections.map(row=>row.id===selected?{...row,motion}:row)}))} onReplay={()=>iframe.current?.contentWindow?.postMessage({type:'generated-engine:replay',sectionId:selected},location.origin)}/></div>
      </aside>
    </div>
    {settingsOpen&&<div className="ge-settings-layer"><section role="dialog" aria-modal="true" aria-label="Website settings" className="ge-settings-sheet" onKeyDown={event=>{if(event.key!=='Tab')return;const fields=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a,input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(node=>node.offsetParent!==null);const first=fields[0],last=fields[fields.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}}><button autoFocus onClick={()=>setSettingsOpen(false)}>Close settings</button><h2>Website settings</h2><div className="ge-editor-block"><h2>One website. Your languages.</h2><label>Website mode<select aria-label="Website mode" value={site.languages.enabled.length > 1 ? 'multi' : 'single'} onChange={(event) => { change((draft) => setLanguages(draft, draft.languages.primary, event.target.value === 'multi' ? [draft.languages.primary, WEBSITE_LANGUAGES.find((entry) => entry !== draft.languages.primary)!] : [draft.languages.primary])); setLanguage(site.languages.primary); cancelProposal(); }}><option value="single">Single language</option><option value="multi">Multilingual · up to 4</option></select></label><div className="ge-editor-language-row"><label>Source language<select disabled aria-label="Source language" value={site.languages.primary} onChange={(event) => { const next = event.target.value as Language; change((draft) => setLanguages(draft, next, draft.languages.enabled.includes(next) ? draft.languages.enabled : [next, ...draft.languages.enabled.filter((entry) => entry !== draft.languages.primary)])); setLanguage(next); cancelProposal(); }}>{WEBSITE_LANGUAGES.map((lang) => <option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}</option>)}</select></label></div>{site.languages.enabled.length > 1 && <div className="ge-editor-language-checks">{WEBSITE_LANGUAGES.map((lang) => <label key={lang}><input type="checkbox" checked={site.languages.enabled.includes(lang)} disabled={lang === site.languages.primary || (!site.languages.enabled.includes(lang) && site.languages.enabled.length >= 4)} onChange={(event) => { const enabled = event.target.checked ? [...site.languages.enabled, lang] : site.languages.enabled.filter((entry) => entry !== lang); change((draft) => setLanguages(draft, draft.languages.primary, enabled)); if (!enabled.includes(language)) setLanguage(site.languages.primary); cancelProposal(); }} />{lang.toUpperCase()}</label>)}</div>}</div> <TranslationReadiness site={site} /><div className="ge-editor-block"><h2>Translate missing text</h2><label>Target language<select aria-label="Translation target language" value={language} disabled={translating} onChange={event=>setLanguage(event.target.value as Language)}>{site.languages.enabled.map(lang=><option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}{lang===site.languages.primary?' (source)':''}</option>)}</select></label><p>{dirty?'Save your draft and language selection first.':'Existing translations and source text will be preserved.'}</p><button disabled={!transport?.translate||dirty||saving||uploading||suggesting||translating||language===site.languages.primary} onClick={()=>void translate()}>{translating?'Translating...':`Translate missing ${LANGUAGE_NAMES[language]} text`}</button><button disabled={!transport?.translate||dirty||saving||uploading||suggesting||translating||site.languages.enabled.length<2} onClick={()=>void translate(site.languages.enabled)}>Translate missing text in all website languages</button><p>Switching the preview language does not generate translations. The first button translates only the selected target; the second fills missing text in every enabled target language.</p><p role="status">{notice}</p></div><div className="ge-editor-block"><h2>Search preview / {LANGUAGE_NAMES[language]}</h2>{(['title','description'] as const).map(field=><label key={field}>SEO {field}<textarea disabled={translating} value={site.seo?.[language]?.[field] || ''} placeholder={site.seo?.[site.languages.primary]?.[field] || 'Uses page content'} onChange={event=>change(draft=>({...draft,seo:{...draft.seo,[language]:{...draft.seo?.[language],[field]:event.target.value}},translationMeta:{...draft.translationMeta,[language]:{...draft.translationMeta?.[language],[JSON.stringify(['seo',field])]:'owner-edited'}}}))}/><small>{language===site.languages.primary?'Source':!site.seo?.[language]?.[field]?.trim()?'Missing translation / using source or page content':site.translationMeta?.[language]?.[JSON.stringify(['seo',field])]==='generated'?'Generated translation':'Owner-edited translation'}</small></label>)}</div><div className="ge-editor-block"><h2>Complete missing text</h2><p className="ge-editor-hint">Imported owner text is kept. Request one missing-field proposal at a time, review it, then Accept and Save. Missing translations fall back to source text. Use Translate missing text for faithful translation.</p><button disabled={!missingTarget||suggesting||!transport} onClick={()=>{if(missingTarget){selectTarget(missingTarget);void suggest(missingTarget);}}}>Complete missing text with AI</button></div> {publication && transport && <PublicationControls publication={publication} transport={transport} revision={revision} dirty={dirty} saving={saving || uploading} customer={!!customerBackUrl} languageCount={site.languages.enabled.length} onChange={setPublication} />}</section></div>}
  </div>;
}
