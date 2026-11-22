'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { businessDraftTransport, draftRequest, type DraftPayload } from './draft-transport';
import { getPreset, TEMPLATE_PRESETS } from './presets';
import { applyPreset, type Website } from './model';
import { LANGUAGE_NAMES } from './languages';
import PublicationControls from './PublicationControls';
import TranslationReadiness from './TranslationReadiness';
import './creation.css';

type Summary={exists:boolean;name:string;recommended_preset:string;source_summary:Record<string,boolean|number>};
export default function DashboardWebsiteHub({businessId,lang}:{businessId:number;lang:string}) {
  const [summary,setSummary]=useState<Summary|null>(null),[payload,setPayload]=useState<DraftPayload|null>(null),[error,setError]=useState(''),[switching,setSwitching]=useState('');
  const generation=useRef(0);
  const base=`/${lang}/dashboard/website/${businessId}`;
  const refresh=useCallback(async()=>{
    const attempt=++generation.current;
    setError('');setSummary(null);setPayload(null);
    try {const info=await draftRequest(`/api/dashboard/businesses/${businessId}/website/create-v2/`);const draft=info.exists?await draftRequest(`/api/dashboard/businesses/${businessId}/website/draft-v2/`):null;if(attempt===generation.current){setPayload(draft);setSummary(info);}}
    catch(reason){if(attempt===generation.current)setError(reason instanceof Error?reason.message:'Unable to load this website.');}
  },[businessId]);
  useEffect(()=>{void refresh();const focus=()=>void refresh();window.addEventListener('focus',focus);return()=>{generation.current++;window.removeEventListener('focus',focus);};},[refresh]);
  const selectTemplate = async (id:string) => {
    if (!payload || payload.document.preset === id || switching) return;
    setSwitching(id); setError('');
    try {
      const next = applyPreset(payload.document as Website, getPreset(id));
      const saved = await draftRequest(`/api/dashboard/businesses/${businessId}/website/draft-v2/`, { method:'PUT', headers:{'Content-Type':'application/json','If-Match':payload.revision}, body:JSON.stringify(next) });
      setPayload(saved as DraftPayload);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to switch template.'); }
    finally { setSwitching(''); }
  };
  const templateCards = <section className="gw-template-library" aria-label="Website templates"><h2>Choose your template</h2><p>Your business content stays the same when you switch design.</p><div className="gw-templates">{TEMPLATE_PRESETS.map((preset,index)=>{const selected=payload?.document.preset===preset.id;return <article className={`gw-template ${selected?'gw-template-selected':''}`} key={preset.id}><div className={`gw-mini gw-mini-${index}`} style={{background:preset.tokens.background,color:preset.tokens.foreground}} aria-hidden="true"><small>{summary?.name || 'Your business'}</small><div><b>{['Good food. Good company.','Made for your business.','Expertise you can trust.','Every detail matters.','Ready for the road.','Help for your home.','Your next project.','Considered care.','Time for yourself.','A little everyday pleasure.','A different dining experience.','Big flavour. Your way.','Clarity for your next step.','Ideas take shape.','Find something you love.','A place to pause.','Move your way.','A considered cut.','Here for your community.','Local thinking. Fresh perspective.'][index]}</b><i /></div><span>About / What we offer</span></div><strong>{preset.name}</strong>{selected&&<span aria-label="Selected template">Currently selected</span>}{payload?<button type="button" disabled={selected||Boolean(switching)} onClick={()=>void selectTemplate(preset.id)}>{switching===preset.id?'Applying…':selected?'Selected':'Use this template'}</button>:<a className="gw-primary" href={`${base}/create?template=${encodeURIComponent(preset.id)}`}>Use this template</a>}</article>;})}</div></section>;
  return <section className="gw-flow" aria-label="Business Website"><p className="gw-kicker">ListAcrossEU / Website</p><h1>Business Website</h1>{error?<div role="alert"><p>{error}</p><button onClick={()=>void refresh()}>Try again</button></div>:!summary?<p role="status">Loading your website…</p>:<>
    <h2>{summary.name}</h2>{templateCards}{!payload?<><p>Create a website using the information already in your ListAcrossEU listing.</p><p>Recommended: <strong>{getPreset(summary.recommended_preset).name}</strong></p><p>Your business details, descriptions, services, hours and available images will be reused. You can edit your website independently afterwards.</p><a className="gw-primary" href={`${base}/create`}>Create Website</a><div className="gw-plans"><div><h3>Website — 1 Language</h3><strong>€9.95 + VAT/month</strong></div><div><h3>Website — Up to 4 Languages</h3><strong>€14.95 + VAT/month</strong></div></div><p>Launch prices. Payments are not yet active.</p></>:<>
    <dl className="gw-facts"><div><dt>Status</dt><dd>{payload.publication?.status==='published'?'Published':payload.publication?.status==='unpublished'?'Unpublished':'Draft'}</dd></div><div><dt>Template</dt><dd>{getPreset(payload.document.preset).name}</dd></div><div><dt>Languages</dt><dd>{payload.document.languages.enabled.map(code=>LANGUAGE_NAMES[code]).join(', ')}</dd></div><div><dt>Primary language</dt><dd>{LANGUAGE_NAMES[payload.document.languages.primary]}</dd></div><div><dt>Last saved</dt><dd>{payload.publication?.draft_modified_at?new Date(payload.publication.draft_modified_at).toLocaleString():'Saved'}</dd></div>{payload.publication?.published_at&&<div><dt>Last published</dt><dd>{new Date(payload.publication.published_at).toLocaleString()}</dd></div>}</dl>
    <div className="gw-actions"><a className="gw-primary" href={`${base}/editor`}>Edit Website</a><a href={`${base}/preview`} target="_blank" rel="noreferrer">Preview</a></div>
    <TranslationReadiness site={payload.document}/>{payload.publication&&<PublicationControls customer publication={payload.publication} transport={businessDraftTransport(businessId,`${base}/preview`)} revision={payload.revision} dirty={false} saving={false} languageCount={payload.document.languages.enabled.length} onChange={publication=>setPayload({...payload,publication})}/>}</>}
  </>}</section>;
}
