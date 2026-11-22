'use client';
import { useState } from 'react';
import { LANGUAGE_NAMES, type Language } from '../model';
import { websiteLabels } from '../languages';
import { usePageNavigation } from '../PageNavigation';
import SocialLinks from '../SocialLinks';
import { Photo, type SectionProps } from './common';

export default function Header({ site, section, language, onLanguageChange }: SectionProps & { onLanguageChange: (language: Language) => void }) {
  const [open, setOpen] = useState(false);
  const labels = websiteLabels(language);
  const navigation = usePageNavigation();
  const targets = ['about', 'services', 'gallery', 'contact'];
  return <header className="ge-header"  style={{backgroundColor:section.appearance.background,color:section.appearance.foreground}}>
    <a className="ge-brand" href={navigation?.href('') || '#top'} onClick={() => setOpen(false)}>{site.shared.logo && <Photo site={{ ...site, shared: { ...site.shared, media: { logo: { src: site.shared.logo } } } }} id="logo" />}<span>{site.shared.name}</span><small>{site.shared.city} · {site.shared.country}</small></a>
    <button className="ge-menu-toggle" aria-expanded={open} aria-controls="ge-navigation" aria-label={open ? labels.closeNavigation : labels.openNavigation} onClick={() => setOpen(!open)}>{open ? '×' : '☰'}</button>
    <nav id="ge-navigation" className={open ? 'ge-nav ge-nav-open' : 'ge-nav'} aria-label={labels.navigation}>
      {navigation ? navigation.pages.filter(page=>page.type!=='service').map(page=><a key={page.path} href={navigation.href(page.path)} aria-current={navigation.current.path===page.path || (page.type==='services'&&navigation.current.type==='service') ? 'page' : undefined} onClick={()=>setOpen(false)}>{page.label}</a>) : <><a href="#top" onClick={()=>setOpen(false)}>{labels.home}</a>{targets.map(type=>site.sections.find(s=>s.type===type&&s.enabled)).filter(s=>!!s).map(s=><a key={s.id} href={`#${s.id}`} onClick={()=>setOpen(false)}>{labels[s.type as 'about'|'services'|'gallery'|'contact']}</a>)}</>}
    <SocialLinks site={site} language={language} /></nav>
    {site.languages.enabled.length > 1 && <label className="ge-language"><span className="ge-sr-only">Language</span><select aria-label="Website language" value={language} onChange={(event) => onLanguageChange(event.target.value as Language)}>{site.languages.enabled.map((lang) => <option key={lang} value={lang}>{LANGUAGE_NAMES[lang]}</option>)}</select></label>}
  </header>;
}
