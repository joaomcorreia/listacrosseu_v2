import OperationsAreaClient from "@/components/OperationsAreaClient";

export default async function OperationsUsersPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <OperationsAreaClient lang={lang} title="Users" description="Registered users and their persisted business relationships." />;
}
