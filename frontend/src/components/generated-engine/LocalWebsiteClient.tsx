'use client';
import { useWebsitePage } from './useWebsitePage';
import { useRef, useEffect, useState } from 'react';
import fixture from './demo.json';
import { selectLanguage, writeText, type Language, type Website } from './model';
import WebsiteRenderer from './WebsiteRenderer';
import WebsiteEditor from './WebsiteEditor';

export default function LocalWebsiteClient({ mode, initialPage = '' }: { mode: 'editor' | 'preview'; initialPage?: string }) {
  const editSequence=useRef(0);
  const basePath='/local-generated-engine/preview';
  const {path,navigate,setPath}=useWebsitePage(basePath,initialPage);
  const [site, setSite] = useState<Website>(fixture as Website);
  const [revision, setRevision] = useState('');
  const [error, setError] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const insideEditor = window.parent !== window && new URLSearchParams(window.location.search).get('editor') === '1';
    setEmbedded(insideEditor);
    const requested = new URLSearchParams(window.location.search).get('lang') as Language || 'en';
    let active = true;
    if (!insideEditor) {
      fetch('/local-generated-engine/api/document', { cache: 'no-store' }).then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.detail || 'Could not load the local draft.');
        if (active) { setSite(payload.document); setRevision(payload.revision); setLanguage(selectLanguage(payload.document, requested)); }
      }).catch((failure: Error) => { if (active) setError(failure.message); });
    }
    const receive = (event: MessageEvent) => {
      if (insideEditor && event.origin===location.origin && event.source===window.parent && event.data?.type==='generated-engine:replay') { window.dispatchEvent(new CustomEvent('generated-engine:replay',{detail:event.data.sectionId})); return; }
      if (!insideEditor || event.origin !== window.location.origin || event.source !== window.parent || event.data?.type !== 'generated-engine:document') return;
      if((event.data.editSequence || 0) < editSequence.current) return;
      setSite(event.data.site); setLanguage(event.data.language);
      if(typeof event.data.pagePath==='string'){setPath(event.data.pagePath);}
    };
    window.addEventListener('message', receive);
    if (insideEditor) window.parent.postMessage({ type: 'generated-engine:ready' }, window.location.origin);
    return () => { active = false; window.removeEventListener('message', receive); };
  }, [setPath]);
  useEffect(() => { document.documentElement.lang = selectLanguage(site, language); }, [site, language]);
  useEffect(()=>{const restore=()=>setLanguage(new URLSearchParams(location.search).get('lang') as Language || site.languages.primary);window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);},[site.languages.primary]);
  if (mode === 'editor') return <WebsiteEditor initial={site} initialRevision={revision} loadError={error} />;
  const send = (payload: object) => window.parent.postMessage(payload, window.location.origin);
  return <>{error && <p role="alert" style={{ padding: 20 }}>Local sample shown. {error}</p>}<WebsiteRenderer basePath={basePath} pagePath={path} onNavigate={(path,url)=>{navigate(path,embedded?undefined:url);if(embedded)send({type:'generated-engine:page',pagePath:path});}} site={site} language={language} onLanguageChange={(next) => { setLanguage(next); if (embedded) send({ type: 'generated-engine:language', language: next }); else { const url = new URL(window.location.href); url.searchParams.set('lang', next); window.history.replaceState(null, '', url); } }} editing={embedded ? {
    select: (target) => send({ type: 'generated-engine:select', target }),
    change: (target, value) => { const sequence=++editSequence.current; setSite((current) => writeText(current, language, target, value)); send({ type: 'generated-engine:change', target, value, language, editSequence:sequence }); },
  } : undefined} /></>;
}
