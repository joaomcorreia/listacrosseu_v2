import { Suspense } from 'react';
import { getNavigationLoadingCopy } from '@/i18n/translations';
import NavigationCompletion from '@/components/NavigationCompletion';

/** Static server-rendered shell: links can reveal it before React hydration. */
export default function NavigationFeedback({ lang }: { lang: string }) {
  return <>
    <div data-navigation-host hidden className="navigation-feedback" aria-hidden="true"><div className="navigation-feedback-bar" /></div>
    <div data-navigation-label hidden role="status" aria-live="polite" aria-atomic="true">{getNavigationLoadingCopy(lang)}</div>
    <style>{`
      .navigation-feedback { position:fixed; inset:0 0 auto; height:3px; z-index:1000; pointer-events:none; background:#dbeafe; overflow:hidden; }
      .navigation-feedback-bar { width:32%; height:100%; background:#2563eb; animation:navigation-travel 1.1s ease-in-out infinite; }
      .navigation-feedback-label { position:fixed; top:10px; right:12px; z-index:1000; pointer-events:none; border-radius:6px; padding:6px 10px; background:#fff; color:#1e3a8a; box-shadow:0 2px 8px #0002; font-size:13px; }
      @keyframes navigation-travel { from { transform:translateX(-100%); } to { transform:translateX(420%); } }
      @media(prefers-reduced-motion:reduce) { .navigation-feedback-bar { animation:none; width:100%; } }
    `}</style>
    <Suspense fallback={null}><NavigationCompletion /></Suspense>
  </>;
}
