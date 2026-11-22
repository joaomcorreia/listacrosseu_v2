import type { NextConfig } from "next";
import { resolve } from 'node:path';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.platform === 'win32' ? {
    experimental: {
      // The Windows validation script also prechecks TypeScript and keeps
      // Next's build fan-out to one worker for managed local runners.
      cpus: 1,
    },
  } : {}),
  typescript: {
    // The release script runs `tsc --noEmit` first. Skipping Next's duplicate
    // worker avoids the Windows npm-child spawn EPERM while retaining a hard
    // TypeScript gate for every build.
    ignoreBuildErrors: process.env.RELEASE_BUILD_PRECHECK === '1',
  },
  turbopack: { root: resolve(__dirname, '..') },
  devIndicators: process.env.ENABLE_GENERATED_ENGINE_POC === '1' ? false : undefined,
  // Allows local E2E runs to use an isolated Next cache while another
  // developer server is running; production keeps the normal .next folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  skipTrailingSlashRedirect: process.env.NODE_ENV === "development",
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    const backendUrl = (process.env.BACKEND_URL || "http://127.0.0.1:8020").replace(/\/+$/g, "");
    return {
      afterFiles: [
        {
          source: "/api/:path*/",
          destination: `${backendUrl}/api/:path*/`,
        },
        {
          source: "/api/:path*",
          destination: `${backendUrl}/api/:path*`,
        },
        {
          source: "/media/:path*/",
          destination: `${backendUrl}/media/:path*/`,
        },
        {
          source: "/media/:path*",
          destination: `${backendUrl}/media/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
