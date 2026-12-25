import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // A small test runs what a server file does. That the browser never gets it is what `next build` checks.
  resolve: { alias: { "server-only": fileURLToPath(new URL("./src/nothing.ts", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts"] },
});
