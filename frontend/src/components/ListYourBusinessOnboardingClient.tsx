'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Building2, Search, UserRoundCheck, type LucideIcon } from 'lucide-react';
import InnerPageHero from '@/components/InnerPageHero';
import FreeBusinessOnboardingForm from '@/components/FreeBusinessOnboardingForm';
import BlogPostsSlider from '@/components/blog/BlogPostsSlider';
import BusinessCard from '@/components/BusinessCard';
import { fetchBusinesses, fetchLatestPublishedMicrosites, type Business } from '@/lib/api/listings';
import { getFreeBusinessAcquisitionCopy, getOnboardingCopy } from '@/i18n/translations';

type Context = { category?: string; city?: string; region?: string; country?: string };

const faqItems = [
  ['Is the business listing really free?', 'Yes. You can create and publish a basic business listing on ListAcrossEU for free.'],
  ['What if my business is already on ListAcrossEU?', 'Search for it first and claim the existing listing instead of creating another one. Once verified, you can update and manage it from your dashboard.'],
  ['Do I need a website?', 'No. Your ListAcrossEU listing gives your business its own public page even if you do not have a website.'],
  ['Can my business appear on Google?', 'Yes. Public ListAcrossEU business, category and location pages can appear in Google search results. Search-engine indexing and ranking are not guaranteed.'],
  ['Can ListAcrossEU send visitors to my website?', 'Yes. If your listing includes a website link, visitors who find your business on ListAcrossEU or through search engines can click through to your own website.'],
  ['What do I get by claiming my listing?', 'You can control your business information, add or update images, services and contact details, and keep your public page accurate.'],
  ['Can I update my listing later?', 'Yes. You can log into your dashboard and update your business information whenever necessary.'],
  ['Can I share my ListAcrossEU business page?', 'Yes. Your public business page has its own URL that you can share with customers. Easier sharing options are also being added.'],
  ['What is Business Website?', 'Business Website is an upcoming optional service that will let businesses create a more complete website connected to their ListAcrossEU presence. It is coming soon.'],
  ['Can I list more than one location?', 'Support for additional locations and service areas is being developed. For now, use your main business location.'],
] as const;

const benefitCards: Array<{ title: string; body: string; Icon: LucideIcon }> = [
  { title: 'Free listing', body: 'Create a basic public business presence.', Icon: BadgeCheck },
  { title: 'Relevant discovery', body: 'Appear across useful directory pages.', Icon: Search },
  { title: 'Manage your information', body: 'Keep supported listing details up to date.', Icon: UserRoundCheck },
  { title: 'No website required', body: 'Start with your List Across EU listing.', Icon: Building2 },
];

function RelatedBusinesses({ title, businesses, lang, browseAll }: { title: string; businesses: Business[]; lang: string; browseAll: string }) {
  if (!businesses.length) return null;
  return <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
<div className="flex items-end justify-between gap-4">
<h2 className="text-2xl font-black text-slate-900">{title}</h2>
<Link href={`/${lang}/search`} className="text-sm font-semibold text-blue-700 hover:underline">{browseAll}</Link>
</div>
<div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{businesses.map((business) => <BusinessCard key={business.id} business={business as any} lang={lang} />)}</div>
</section>;
}

export default function ListYourBusinessOnboardingClient({ lang }: { lang: string }) {
  const copy = getOnboardingCopy(lang);
  const acquisitionCopy = getFreeBusinessAcquisitionCopy(lang);
  const [context, setContext] = useState<Context>({});
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [latestMicrosites, setLatestMicrosites] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setContext({ category: params.get('category') || undefined, city: params.get('city') || undefined, region: params.get('region') || undefined, country: params.get('country') || undefined });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await fetchBusinesses({ category: context.category, city: context.city, country: context.country, limit: 32 });
        if (!cancelled) setBusinesses(data.results || []);
      } catch { if (!cancelled) setBusinesses([]); } finally { if (!cancelled) setLoading(false); }
    };
    load();
    return () => { cancelled = true; };
  }, [context.category, context.city, context.country]);

  useEffect(() => {
    let cancelled = false;
    fetchLatestPublishedMicrosites(lang)
      .then((data) => { if (!cancelled) setLatestMicrosites(data.results || []); })
      .catch(() => { if (!cancelled) setLatestMicrosites([]); });
    return () => { cancelled = true; };
  }, [lang]);

  const grouped = useMemo(() => {
    const seen = new Set<number>();
    const take = (predicate: (business: Business) => boolean) => businesses.filter((business) => predicate(business) && !seen.has(business.id)).slice(0, 4).map((business) => { seen.add(business.id); return business; });
    return {
      category: take((business) => Boolean(context.category && business.category?.slug === context.category)),
      city: take((business) => Boolean(context.city && business.city?.slug === context.city)),
      region: take((business) => Boolean(context.region && (business as Business & { region?: string }).region?.toLowerCase() === context.region?.toLowerCase())),
      country: take((business) => Boolean(context.country && business.country?.slug === context.country)),
      europe: take((business) => !context.category || business.category?.slug === context.category),
    };
  }, [businesses, context]);

  const localizedFaqs = faqItems.map(([question, answer]) => ({ question, answer }));
  const faqSchema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: localizedFaqs.map(({ question, answer }) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })) };

  return <>
    <InnerPageHero variant="tall" eyebrow={copy.eyebrow} title={copy.title} description={copy.description} actions={[{ label: copy.start, href: '#list-form' }]} breadcrumbs={[{ label: copy.home, href: `/${lang}` }, { label: copy.listBusiness }]} />
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
<div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
<div>
<h2 className="text-3xl font-black text-slate-900">{copy.introTitle}</h2>
<div className="mt-5 space-y-4 text-base leading-7 text-slate-700">
{copy.intro.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
</div>
</div>
<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">{benefitCards.map(({ Icon }, index) => <div key={copy.benefits[index].title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
<Icon className="h-5 w-5 text-blue-700" strokeWidth={1.8} aria-hidden="true" />
<h3 className="mt-3 font-bold text-slate-900">{copy.benefits[index].title}</h3>
<p className="mt-2 text-sm leading-6 text-slate-600">{copy.benefits[index].body}</p>
</div>)}</div>
</div>
</section>
    <section id="list-form" className="scroll-mt-20 bg-slate-50 py-12">
<div className="border-y border-slate-200 bg-white">
<div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
<h2 className="text-3xl font-black text-slate-900">{copy.formTitle}</h2>
<p className="mt-2 max-w-2xl text-slate-600">{copy.formDescription}</p>
</div>
</div>
<div className="px-4 pt-10 sm:px-6 lg:px-8">
<FreeBusinessOnboardingForm lang={lang} />
</div>
</section>
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
<h2 className="text-3xl font-black text-slate-900">{copy.faqTitle}</h2>
<div className="mt-6 grid gap-3">{localizedFaqs.map(({ question, answer }) => <details key={question} className="rounded-xl border border-slate-200 bg-white p-5">
<summary className="cursor-pointer font-bold text-slate-900">{question}</summary>
<p className="mt-3 text-sm leading-6 text-slate-600">{answer}</p>
</details>)}</div>
<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
</section>
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-6 max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">{acquisitionCopy.howTitle}</p>
        <h2 className="mt-2 text-3xl font-black text-slate-900">{acquisitionCopy.howTitle}</h2>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {acquisitionCopy.steps.map((step, index) => (
          <article key={step.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className="text-sm font-black text-blue-700">0{index + 1}</span>
            <h3 className="mt-3 font-bold text-slate-900">{step.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
          </article>
        ))}
      </div>
    </section>
    <RelatedBusinesses lang={lang} title="Latest Published Microsites on ListAcrossEU" businesses={latestMicrosites} browseAll={copy.browseAll} />
    <BlogPostsSlider lang={lang} mode="eu" />
    <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6">
      <h2 className="text-3xl font-black text-slate-900">{acquisitionCopy.finalTitle}</h2>
      <p className="mx-auto mt-3 max-w-2xl text-slate-600">{acquisitionCopy.finalDescription}</p>
      <a href="#list-form" className="mt-6 inline-flex rounded-lg bg-blue-700 px-5 py-3 font-bold text-white shadow-sm hover:bg-blue-800">{acquisitionCopy.finalCta}</a>
    </section>
  </>;
}
