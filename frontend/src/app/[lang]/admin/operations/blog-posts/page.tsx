import OperationsBlogPostsClient from '@/components/OperationsBlogPostsClient';

export default async function BlogPostsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsBlogPostsClient lang={lang} />;
}
