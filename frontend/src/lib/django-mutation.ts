import { PUBLIC_API_BASE_URL } from "@/lib/env.public";

function readCsrfCookie(): string {
  if (typeof document === "undefined") return "";
  return document.cookie
    .split(";")
    .map((value) => value.trim().split("="))
    .find(([key]) => key === "csrftoken")?.[1] || "";
}

async function ensureCsrfToken(): Promise<string> {
  const existing = readCsrfCookie();
  if (existing) return decodeURIComponent(existing);

  const response = await fetch(`${PUBLIC_API_BASE_URL}/api/admin/auth/`, {
    credentials: "include",
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({})) as { csrfToken?: string };
  const token = readCsrfCookie() || body.csrfToken || "";
  if (!token) throw new Error("Unable to obtain a CSRF token.");
  return decodeURIComponent(token);
}

/** Add Django's CSRF header while preserving cookies and multipart bodies. */
export async function djangoMutationFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-CSRFToken", await ensureCsrfToken());
  return fetch(input, {
    ...init,
    credentials: init.credentials || "include",
    headers,
  });
}
