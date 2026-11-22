import PremiumPreviewClient from '@/components/premium/PremiumPreviewClient';
import type { GeneratedWebsitePage } from '@/components/premium/generated-page-schema';

export default async function PremiumPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ business?: string; page?: string; template?: string; showcase?: string; devTemplates?: string }>;
}) {
  const { lang } = await params;
  const { business, page, template, showcase, devTemplates } = await searchParams;
  const allowedPages: GeneratedWebsitePage[] = ['home', 'about', 'services', 'menu', 'gallery', 'projects', 'faq', 'contact'];
  const activePage = allowedPages.includes(page as GeneratedWebsitePage) ? page as GeneratedWebsitePage : 'home';

  const visualTemplate = template || undefined;
  const visualTemplateShowcase = showcase === 'full' ? 'full' : undefined;

  const showAllTemplates = process.env.NODE_ENV !== 'production' && devTemplates === 'all';

  return <div className="min-h-screen bg-gray-50 px-4 py-8">{business ? <PremiumPreviewClient businessId={business} lang={lang} activePage={activePage} visualTemplate={visualTemplate} visualTemplateShowcase={visualTemplateShowcase} showAllTemplates={showAllTemplates} /> : <div className="mx-auto max-w-2xl rounded-xl bg-white p-8 text-center shadow"><h1 className="text-2xl font-bold text-slate-900">Your Website</h1><p className="mt-3 text-slate-600">Open this preview from your business dashboard.</p><a className="mt-6 inline-flex rounded bg-blue-700 px-4 py-2 font-semibold text-white" href={`/${lang}/dashboard`}>Back to Listing</a></div>}</div>;
}
