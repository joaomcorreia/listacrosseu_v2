import type { AnchorHTMLAttributes, ReactNode } from "react";
import { PUBLIC_SITE_URL } from "@/lib/env.public";

const BLOCKED_SCHEMES = /^(javascript:|data:|vbscript:|file:)/i;

export function normalizeUserUrl(value: string | null | undefined): string | null {
  const raw = String(value || "").trim();
  if (!raw || BLOCKED_SCHEMES.test(raw) || /[\u0000-\u001f]/.test(raw)) return null;
  if (raw.startsWith("/") || raw.startsWith("#") || raw.startsWith("./") || raw.startsWith("../")) return raw;
  if (/^(mailto:|tel:)/i.test(raw)) return raw;
  if (/^https?:\/\//i.test(raw)) {
    try { return new URL(raw).toString(); } catch { return null; }
  }
  if (!raw.includes(":") && /^[^\s/]+(?:\/[^\s]*)?$/.test(raw)) {
    try { return new URL(`https://${raw}`).toString(); } catch { return null; }
  }
  return null;
}

export function isExternalUserUrl(value: string | null | undefined): boolean {
  const href = normalizeUserUrl(value);
  if (!href || !/^https?:/i.test(href)) return false;
  const parsed = new URL(href);
  const configuredHost = new URL(PUBLIC_SITE_URL).hostname.toLowerCase();
  const browserHost = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
  const internalHosts = new Set([configuredHost, browserHost, "listacross.eu", "www.listacross.eu", "localhost", "127.0.0.1"]);
  return !internalHosts.has(parsed.hostname.toLowerCase());
}

export function userLinkAttributes(value: string | null | undefined): { target?: "_blank"; rel?: "noopener noreferrer" } {
  return isExternalUserUrl(value) ? { target: "_blank", rel: "noopener noreferrer" } : {};
}

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href?: string | null; children: ReactNode };

export default function UserSuppliedLink({ href, children, ...props }: Props) {
  const normalized = normalizeUserUrl(href);
  if (!normalized) return null;
  return <a href={normalized} {...userLinkAttributes(normalized)} {...props}>{children}</a>;
}
