import CategoryPagesManager from "@/components/CategoryPagesManager";
export default async function CategoryPagesPage({ params }: { params: Promise<{ lang: string }> }) { const { lang } = await params; return <CategoryPagesManager lang={lang} />; }
