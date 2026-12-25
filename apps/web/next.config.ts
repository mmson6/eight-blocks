import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them with the app.
  transpilePackages: ["@hereabouts/ui", "@hereabouts/contracts"],
  // Types are checked by `pnpm typecheck` in CI, once, for the whole workspace.
  typescript: { ignoreBuildErrors: true },
  poweredByHeader: false,
};

export default config;
