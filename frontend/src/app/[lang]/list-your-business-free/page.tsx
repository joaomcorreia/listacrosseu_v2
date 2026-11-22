import Layout from '@/components/Layout';
import ListYourBusinessOnboardingClient from '@/components/ListYourBusinessOnboardingClient';
import { generateSEO } from '@/lib/seo';
import { fetchDirectorySEO } from '@/lib/directory-content';
import { localizedPath } from '@/lib/localized-routes';

const acquisitionSeo: Record<string, { title: string; description: string }> = {
  en: { title: 'List Your Business for Free', description: 'Add your business to ListAcrossEU with a free public listing, then claim and manage it when you are ready.' },
  pt: { title: 'Publique a sua empresa gratuitamente', description: 'Adicione a sua empresa ao ListAcrossEU com uma ficha pública gratuita e gira-a quando estiver preparado.' },
  nl: { title: 'Registreer uw bedrijf gratis', description: 'Voeg uw bedrijf gratis toe aan ListAcrossEU en beheer uw openbare vermelding wanneer u klaar bent.' },
  fr: { title: 'Ajoutez votre entreprise gratuitement', description: 'Ajoutez gratuitement votre entreprise à ListAcrossEU, puis gérez votre fiche publique quand vous êtes prêt.' },
  de: { title: 'Unternehmen kostenlos eintragen', description: 'Tragen Sie Ihr Unternehmen kostenlos bei ListAcrossEU ein und verwalten Sie Ihren öffentlichen Eintrag, sobald Sie bereit sind.' },
  es: { title: 'Publica tu empresa gratis', description: 'Añade tu empresa gratis a ListAcrossEU y gestiona tu ficha pública cuando estés preparado.' },
};

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const cms = await fetchDirectorySEO('landing', 'list-your-business-free');
  const seo = acquisitionSeo[lang] || acquisitionSeo.en;
  const cmsTitle = lang === 'en' ? cms?.seo_title : undefined;
  const cmsDescription = lang === 'en' ? cms?.meta_description : undefined;
  return generateSEO({ title: cmsTitle || seo.title, description: cmsDescription || seo.description, canonical: localizedPath(lang, 'list_business_free') }, lang);
}

export default async function ListYourBusinessFreePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return (
    <Layout showBlogSlider={false}>
      <ListYourBusinessOnboardingClient lang={lang} />
    </Layout>
  );
}
