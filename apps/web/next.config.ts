import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  // A folder with a small server in it and only the packages that it needs. It runs in the browser tests and on the internet
  // (scripts/pack.mjs, Dockerfile).
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  // The name of this release. Whoever still has a page of the last one gets the next page whole, with its own scripts.
  ...(process.env.RELEASE ? { deploymentId: process.env.RELEASE } : {}),
  // Workspace packages ship TypeScript source; Next compiles them with the app.
  transpilePackages: ["@eightblocks/ui", "@eightblocks/contracts", "@eightblocks/core", "@eightblocks/words"],
  // Types are checked by `pnpm typecheck` in CI, once, for the whole workspace.
  typescript: { ignoreBuildErrors: true },
  poweredByHeader: false,
  // A shop may send a list of its coffees of up to 20 MB (apps/api/src/server.ts). Next cuts longer bodies off without
  // a word, so its limit is above ours.
  // And it waits 30 seconds for an answer. A photo that Claude reads and a stack of labels can take longer.
  experimental: { proxyClientMaxBodySize: "21mb", proxyTimeout: 60_000 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Two years over HTTPS only. A browser ignores it on http://localhost.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // The camera reads a code at the counter, the place finds the closest roaster. Everything else stays off, and what
          // Stripe needs for Apple Pay it asks for in its own frame.
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), geolocation=(self), microphone=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), display-capture=(), browsing-topics=()",
          },
        ],
      },
    ];
  },
};

export default config;
