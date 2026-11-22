import LandingPagesManager from "@/components/UnifiedLandingPagesManager";
export default async function LandingPagesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <LandingPagesManager lang={lang} />;
}
