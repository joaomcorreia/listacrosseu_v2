import "server-only";
import { resolveBackendUrl } from "@/lib/backend-url";

export const INTERNAL_BACKEND_URL = resolveBackendUrl();

export const VISUAL_EDITOR_ENABLED =
  process.env.NODE_ENV === "production"
    ? process.env.PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR === "1"
    : process.env.ENABLE_VISUAL_HOMEPAGE_EDITOR === "1";
