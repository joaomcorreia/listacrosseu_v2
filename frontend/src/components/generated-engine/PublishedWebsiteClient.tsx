'use client';
import { useEffect, useState } from 'react';
import { selectLanguage, type Language, type Website } from './model';
import WebsiteRenderer from './WebsiteRenderer';

export default function PublishedWebsiteClient({ site, initialLanguage, basePath, pagePath = '' }: { site: Website; initialLanguage: Language; basePath: string; pagePath?: string }) {
  const [language, setLanguage] = useState(selectLanguage(site, initialLanguage));
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <WebsiteRenderer basePath={basePath} pagePath={pagePath} site={site} language={language} onLanguageChange={(next) => {
    setLanguage(next);
    const url = new URL(location.href); url.searchParams.set('lang', next);
    // Navigate to keep canonical, hreflang and metadata in sync with content.
    location.assign(url.toString());
  }} />;
}
