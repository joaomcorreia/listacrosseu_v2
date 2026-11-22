"use client";

import OperationsAreaClient from "@/components/OperationsAreaClient";

export default function OperationsDashboardClient({ lang = "en" }: { lang?: string }) {
  return <OperationsAreaClient lang={lang} />;
}
