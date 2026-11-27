import type { NextConfig } from "next";
import { resolve } from "node:path";
import { resolveBackendUrl } from "./src/lib/backend-url";

const backendUrl = resolveBackendUrl();

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  env: { BACKEND_URL: backendUrl },
  reactStrictMode: true,
  ...(process.platform === "win32"
    ? {
        experimental: {
          // Bound Next worker fan-out in managed Windows environments.
          cpus: 1,
        },
      }
    : {}),
  typescript: {
    // Keep TypeScript as a separate hard gate while avoiding Next's duplicate
    // worker when the release validation script has already run tsc.
    ignoreBuildErrors: process.env.RELEASE_BUILD_PRECHECK === "1",
  },
  turbopack: { root: resolve(__dirname, "..") },
  devIndicators: process.env.ENABLE_GENERATED_ENGINE_POC === "1" ? false : undefined,
  // Local E2E runs may isolate the cache; production uses the standard path.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  skipTrailingSlashRedirect: process.env.NODE_ENV === "development",
  async redirects() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      {
        source: "/:path*",
        has: [{ type: "header", key: "host", value: "127\\.0\\.0\\.1:3012" }],
        destination: "http://localhost:3012/:path*",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    return {
      afterFiles: [
        { source: "/api/:path*/", destination: `${backendUrl}/api/:path*/` },
        { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
        { source: "/media/:path*/", destination: `${backendUrl}/media/:path*/` },
        { source: "/media/:path*", destination: `${backendUrl}/media/:path*` },
      ],
    };
  },
};

export default nextConfig;
