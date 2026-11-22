"use client";

import VisualHomepageEditor from "@/app/[lang]/admin/visual/homepage/page";
import { OperationsNavigation } from "@/components/OperationsAreaClient";
import { useParams } from "next/navigation";

export default function OperationsHomepagePage() {
  const params = useParams<{ lang: string }>();
  const lang = params.lang || "en";
  return <div className="min-h-screen bg-slate-50 p-4 sm:p-6"><div className="mx-auto max-w-[1600px]"><OperationsNavigation lang={lang} active="Homepage" /><VisualHomepageEditor /></div></div>;
}
