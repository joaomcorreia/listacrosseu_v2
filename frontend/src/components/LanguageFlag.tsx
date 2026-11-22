'use client';
import { useState } from 'react';
const FLAGS: Record<string, string> = { en: '/images/flags/lang-flags/uk.png', pt: '/images/flags/lang-flags/pt.png', nl: '/images/flags/lang-flags/nl.png', fr: '/images/flags/lang-flags/fr.png', de: '/images/flags/lang-flags/de.png', es: '/images/flags/lang-flags/es.png' };
export default function LanguageFlag({ code, className = '' }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = FLAGS[code.toLowerCase().split('-')[0]];
  return src && !failed ? <img src={src} alt="" aria-hidden="true" width={24} height={18} className={className} style={{ display: 'inline-block', width: 24, height: 18, objectFit: 'contain', flexShrink: 0 }} onError={() => setFailed(true)} /> : null;
}
