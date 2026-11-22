'use client';
import { useEffect, useState } from 'react';
import { websiteLabels } from './languages';
import type { Language } from './model';

export default function BackToTop({ language }: { language: Language }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const scroll = () => setVisible(window.scrollY > 400);
    scroll(); window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  return visible ? <button className="ge-back-top" aria-label={websiteLabels(language).backToTop} title={websiteLabels(language).backToTop} onClick={() => {
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    document.querySelector<HTMLElement>('.generated-engine')?.focus({ preventScroll: true });
  }}><span aria-hidden="true">↑</span></button> : null;
}
