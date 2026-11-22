'use client';
import { useWebsitePage } from './useWebsitePage';
import { useRef, useEffect, useMemo, useState } from 'react';
import { businessDraftTransport, draftRequest, type DraftPayload } from './draft-transport';
import { selectLanguage, writeText, type Language } from './model';
import WebsiteRenderer from './WebsiteRenderer';
import WebsiteEditor from './WebsiteEditor';

export default function BusinessWebsiteClient({ businessId, mode, customerLang, initialPage = '' }: { businessId: number; mode: 'editor' | 'preview'; customerLang?: string; initialPage?: string }) {
  const editSequence=useRef(0);
  const basePath=customerLang ? `/${customerLang}/dashboard/website/${businessId}/preview` : `/local-generated-engine/businesses/${businessId}/preview`;
  const {path,navigate,setPath}=useWebsitePage(basePath,initialPage);
  const [payload, setPayload] = useState<DraftPayload | null>(null);
  const [error, setError] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [embedded, setEmbedded] = useState(false);
  const transport = useMemo(() => businessDraftTransport(businessId, customerLang ? `/${customerLang}/dashboard/website/${businessId}/preview` : undefined), [businessId, customerLang]);
  useEffect(() => {
    let active = true;
    let authorized = false;
    const insideEditor = window.parent !== window && new URLSearchParams(location.search).get('editor') === '1';
    setEmbedded(insideEditor);
    const endpoint = `/api/dashboard/businesses/${businessId}/website/draft-v2/`;
    const authenticate = async (load: boolean) => {
      try {
        const auth = await draftRequest('/api/dashboard/auth/');
        if (!auth.authenticated) throw new Error('Sign in to view this private draft.');
        if (customerLang && load) { const options=await draftRequest(endpoint.replace('draft-v2/', 'create-v2/')); if (!options.exists) { if(active) location.replace(`/${customerLang}/dashboard/website/${businessId}/create`); return; } }
        const result: DraftPayload = await draftRequest(endpoint);
        if (!active) return;
        authorized = true;
        if (load) {
          setPayload(result);
          setLanguage(selectLanguage(result.document, new URLSearchParams(location.search).get('lang') as Language || result.document.languages.primary));
          if (insideEditor) window.parent.postMessage({ type: 'generated-engine:ready' }, location.origin);
        }
      } catch (failure) {
        authorized = false;
        if (active) { setPayload(null); setError(failure instanceof Error ? failure.message : 'Draft unavailable.'); }
      }
    };
    void authenticate(true);
    const receive = (event: MessageEvent) => {
      if (authorized && insideEditor && event.origin===location.origin && event.source===window.parent && event.data?.type==='generated-engine:replay') { window.dispatchEvent(new CustomEvent('generated-engine:replay',{detail:event.data.sectionId})); return; }
      if (!authorized || !insideEditor || event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'generated-engine:document' || event.data.site?.id !== `business-${businessId}`) return;
      if((event.data.editSequence || 0) < editSequence.current) return;
      setPayload((previous) => previous ? { ...previous, document: event.data.site } : previous);
      setLanguage(event.data.language);
      if(typeof event.data.pagePath==='string'){setPath(event.data.pagePath);}
    };
    const checkSession = () => { if (document.visibilityState === 'visible') void authenticate(false); };
    window.addEventListener('message', receive);
    window.addEventListener('focus', checkSession);
    document.addEventListener('visibilitychange', checkSession);
    return () => { active = false; window.removeEventListener('message', receive); window.removeEventListener('focus', checkSession); document.removeEventListener('visibilitychange', checkSession); };
  }, [businessId, customerLang, basePath, setPath]);
  useEffect(() => { if (payload) document.documentElement.lang = selectLanguage(payload.document, language); }, [payload, language]);
  useEffect(()=>{const restore=()=>setLanguage(new URLSearchParams(location.search).get('lang') as Language || payload?.document.languages.primary || 'en');window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);},[payload?.document.languages.primary]);
  if (!payload) return <main style={{ padding: 32 }}><h1>Private website draft</h1><p role={error ? 'alert' : 'status'}>{error || 'Loading your business draft...'}</p>{error && <a href={`/en/login?next=${encodeURIComponent(customerLang ? `/${customerLang}/dashboard/website/${businessId}/${mode}` : `/local-generated-engine/businesses/${businessId}/${mode}`)}`}>Sign in</a>}</main>;
  if (mode === 'editor') return <WebsiteEditor initial={payload.document} initialRevision={payload.revision} initiallySaved={payload.saved} initialPublication={payload.publication} loadError="" transport={transport} customerBackUrl={customerLang ? `/${customerLang}/dashboard/generated-website?business=${businessId}` : undefined} />;
  const send = (message: object) => window.parent.postMessage(message, location.origin);
  return <WebsiteRenderer basePath={basePath} pagePath={path} onNavigate={(path,url)=>{navigate(path,embedded?undefined:url);if(embedded)send({type:'generated-engine:page',pagePath:path});}} site={payload.document} language={language} onLanguageChange={(next) => { setLanguage(next); if (embedded) send({ type: 'generated-engine:language', language: next }); else { const url = new URL(location.href); url.searchParams.set('lang', next); history.replaceState(null, '', url); } }} editing={embedded ? {
    select: (target) => send({ type: 'generated-engine:select', target }),
    change: (target, value) => { const sequence=++editSequence.current; setPayload((current) => current ? { ...current, document: writeText(current.document, language, target, value) } : current); send({ type: 'generated-engine:change', target, value, language, editSequence:sequence }); },
  } : undefined} />;
}
