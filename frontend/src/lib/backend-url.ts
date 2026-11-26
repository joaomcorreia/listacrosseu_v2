type BackendUrlEnvironment = Record<string, string | undefined>;

const LOCAL_BACKEND_URL = "http://127.0.0.1:9052";

export function resolveBackendUrl(
  env: BackendUrlEnvironment = process.env,
): string {
  const configured = env.BACKEND_URL?.trim();
  if (configured) return configured.replace(/\/+$/g, "");

  if (env.NODE_ENV !== "production") return LOCAL_BACKEND_URL;
  throw new Error("BACKEND_URL must be configured for production.");
}
