import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them with the app.
  transpilePackages: ["@hereabouts/ui", "@hereabouts/contracts", "@hereabouts/core", "@hereabouts/words"],
  // Types are checked by `pnpm typecheck` in CI, once, for the whole workspace.
  typescript: { ignoreBuildErrors: true },
  poweredByHeader: false,
  // A shop may send a list of its coffees of up to 20 MB (apps/api/src/server.ts). Next cuts longer bodies off without
  // a word, so its limit is above ours.
  experimental: { proxyClientMaxBodySize: "21mb" },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default config;
