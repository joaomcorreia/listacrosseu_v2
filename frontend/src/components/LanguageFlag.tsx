'use client';
import { useState } from 'react';
import { getLanguageFlagUrl } from '@/lib/flag-assets';
const SUPPORTED_LANGUAGES = new Set(['en', 'pt', 'nl', 'fr', 'de', 'es']);
export default function LanguageFlag({ code, className = '' }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const language = code.toLowerCase().split('-')[0];
  const src = SUPPORTED_LANGUAGES.has(language) ? getLanguageFlagUrl(language) : undefined;
  return src && !failed ? <img src={src} alt="" aria-hidden="true" width={24} height={18} className={className} style={{ display: 'inline-block', width: 24, height: 18, objectFit: 'contain', flexShrink: 0 }} onError={() => setFailed(true)} /> : null;
}
