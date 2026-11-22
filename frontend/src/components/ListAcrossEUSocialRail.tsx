"use client";

import { useEffect, useState } from "react";
import { browserResource } from "@/lib/browser-resource";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";

type SocialNetwork = { network: string; label: string; url: string; enabled: boolean; order: number };
const marks: Record<string, string> = { facebook: "f", instagram: "◎", linkedin: "in", youtube: "▶", x: "𝕏" };

const getNetworks = browserResource(async (): Promise<{ networks?: SocialNetwork[] }> => {
  const response = await fetch(`${PUBLIC_API_BASE_URL}/api/site/social-networks/`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Social networks unavailable');
  return response.json();
});

export default function ListAcrossEUSocialRail() {
  const [networks, setNetworks] = useState<SocialNetwork[]>([]);
  useEffect(() => {
    let active = true;
    getNetworks()
      .then((body: { networks?: SocialNetwork[] }) => { if (active) setNetworks((body.networks || []).filter((item) => item.enabled && /^https?:\/\//i.test(item.url))); })
      .catch(() => { if (active) setNetworks([]); });
    return () => { active = false; };
  }, []);
  if (!networks.length) return null;
  return <aside aria-label="ListAcrossEU social networks" className="fixed right-0 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-1 rounded-l-lg border border-r-0 border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur md:flex">{networks.map((item) => <a key={item.network} href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.label} className="group flex min-h-11 items-center overflow-hidden rounded-md text-slate-700 transition-colors hover:bg-blue-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center text-lg font-bold">{marks[item.network] || item.label.slice(0, 1)}</span><span className="max-w-0 whitespace-nowrap pr-0 text-xs font-semibold opacity-0 transition-all duration-200 group-hover:max-w-28 group-hover:pr-3 group-hover:opacity-100 group-focus-visible:max-w-28 group-focus-visible:pr-3 group-focus-visible:opacity-100">{item.label}</span></a>)}</aside>;
}
