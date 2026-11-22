"use client";

import Link from "@/components/NavigationLink";
import { useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";

type DirectoryLanding = {
  key: string;
  type: "category" | "country-category" | "city-category";
  title: string;
  url: string;
  country?: { name: string } | null;
  city?: { name: string } | null;
  category: { name: string };
  matching_business_count: number;
  customized: boolean;
  edit_url: string;
};

export default function DirectoryLandingPagesSection({ lang }: { lang: string }) {
  const [items, setItems] = useState<DirectoryLanding[]>([]);
  useEffect(() => {
    fetch(`${PUBLIC_API_BASE_URL}/api/admin/landing-pages/workspace/?lang=${lang}`, { credentials: "include" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setItems(data?.directory_pages || []))
      .catch(() => setItems([]));
  }, [lang]);

  return (
    <section className="mx-auto mt-6 max-w-[1600px] rounded-lg border bg-white p-5 text-slate-900 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Directory landing pages</h2>
          <p className="text-sm text-slate-600">Live category and country-category pages from populated directory data. CMS records are created only when a page is customized.</p>
        </div>
        <span className="text-sm text-slate-500">{items.length} available</span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-2">Page / URL</th><th className="p-2">Type</th><th className="p-2">Country / city</th><th className="p-2">Category</th><th className="p-2">Matches</th><th className="p-2">CMS</th><th className="p-2">Actions</th></tr></thead>
          <tbody>{items.map((item) => <tr key={item.key} className="border-b"><td className="p-2"><b>{item.title}</b><div className="text-xs text-slate-500">{item.url}</div></td><td className="p-2">{item.type === "country-category" ? "Country + Category" : item.type === "city-category" ? "City + Category" : "Category"}</td><td className="p-2">{item.country?.name || "Europe"}{item.city ? ` / ${item.city.name}` : ""}</td><td className="p-2">{item.category.name}</td><td className="p-2">{item.matching_business_count.toLocaleString()}</td><td className="p-2">{item.customized ? "Customized" : "Default"}</td><td className="p-2"><Link href={item.edit_url} className="mr-3 text-blue-700 underline">Edit</Link><Link target="_blank" href={item.url} className="text-blue-700 underline">Preview</Link></td></tr>)}</tbody>
        </table>
        {!items.length && <p className="p-6 text-center text-slate-500">No populated directory combinations found.</p>}
      </div>
    </section>
  );
}
