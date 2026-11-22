'use client';

import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';

/** Shared sticky-header and back-to-top behavior for generated websites. */
export function GeneratedWebsiteStickyHeader({ children, className = '', ...props }: ComponentProps<'header'> & { children: ReactNode }) {
  return <header {...props} className={`sticky top-0 z-40 ${className}`}>{children}</header>;
}

export function GeneratedWebsiteBackToTop({ avoidEditorControls = false }: { avoidEditorControls?: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > 480);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  const returnToTop = () => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  return <button
    type="button"
    onClick={returnToTop}
    aria-label="Back to top"
    className={`fixed right-5 z-50 rounded-full border border-slate-300 bg-white/95 p-3 text-slate-800 shadow-lg backdrop-blur transition duration-200 hover:bg-slate-900 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 motion-reduce:transition-none ${avoidEditorControls ? 'bottom-28' : 'bottom-5'} ${visible ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`}
  >
    <span aria-hidden="true" className="text-lg leading-none">&#8593;</span>
  </button>;
}
