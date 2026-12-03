"use client";

import { useEffect, useState } from "react";
import { PUBLIC_API_BASE_URL } from "@/lib/env.public";
import { DEFAULT_DIRECTORY_CARD_LAYOUTS, normalizeDirectoryCardLayouts } from "@/lib/directory-card-layout";

export function useDirectoryCardLayouts() {
  const [layouts, setLayouts] = useState(DEFAULT_DIRECTORY_CARD_LAYOUTS);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${PUBLIC_API_BASE_URL}/api/listings/directory-card-layouts/`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => { if (!controller.signal.aborted && body?.layouts) setLayouts(normalizeDirectoryCardLayouts(body.layouts)); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return layouts;
}
