'use client';

import { Cog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getGeneratedWebsiteUiCopy } from '@/i18n/translations';

const MESSAGES = [
  'Preparing your website…',
  'Adding your business information…',
  'Building your sections…',
  'Preparing your pages…',
  'Almost ready…',
];

type Props = {
  draftReady: boolean;
  children: React.ReactNode;
  onReady?: () => void;
  lang?: string;
};

export default function GeneratedWebsiteCreationExperience({ draftReady, children, onReady, lang = 'en' }: Props) {
  const copy = getGeneratedWebsiteUiCopy(lang);
  const messages = [copy.preparingWebsite, copy.addingBusinessInfo, copy.buildingSections, copy.preparingPages, copy.almostReady];
  const [step, setStep] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (complete) return;
    const timer = window.setInterval(() => setStep((value) => Math.min(value + 1, MESSAGES.length - 1)), 650);
    return () => window.clearInterval(timer);
  }, [complete]);

  useEffect(() => {
    if (!draftReady) return;
    const timer = window.setInterval(() => setRevealed((value) => Math.min(value + 1, 10)), 180);
    return () => window.clearInterval(timer);
  }, [draftReady]);

  useEffect(() => {
    if (!draftReady || revealed < 10) return;
    const timer = window.setTimeout(() => { setComplete(true); onReady?.(); }, 250);
    return () => window.clearTimeout(timer);
  }, [draftReady, onReady, revealed]);

  if (!complete) return <section className="flex min-h-[26rem] items-center justify-center bg-slate-950 px-6 py-20 text-white" aria-live="polite"><div className="text-center"><div className="relative mx-auto h-24 w-28"><Cog className="absolute left-1 top-2 h-16 w-16 text-blue-300 generated-website-gear generated-website-gear-forward" aria-hidden="true" /><Cog className="absolute right-0 top-8 h-12 w-12 text-emerald-300 generated-website-gear generated-website-gear-reverse" aria-hidden="true" /></div><p className="mt-6 text-lg font-bold">{messages[step]}</p><p className="mt-2 text-sm text-white/60">{copy.privatePreviewPreparing}</p></div></section>;

  return <div className="generated-website-progressive-reveal">{children}<section className="mx-auto max-w-2xl px-5 py-8 text-center" role="status"><div className="rounded-2xl border border-blue-100 bg-blue-50 p-6"><h2 className="text-xl font-black text-slate-900">{copy.websiteReady}</h2><p className="mt-2 text-sm leading-6 text-slate-700">{copy.createdWebsiteNote}</p><div className="mt-4 flex flex-wrap justify-center gap-3"><button type="button" className="rounded bg-blue-700 px-4 py-2 text-sm font-bold text-white">{copy.reviewWebsite}</button><button type="button" className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700">{copy.everythingCorrect}</button></div><p className="mt-4 text-xs text-slate-500">{copy.editHighlighted}</p></div></section></div>;
}
