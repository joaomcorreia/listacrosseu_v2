import OperationsBusinessApprovalsClient from "@/components/OperationsBusinessApprovalsClient";

export default async function BusinessApprovalsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsBusinessApprovalsClient lang={lang} />;
}
