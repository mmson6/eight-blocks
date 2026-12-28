import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// What can be worked out without a screen. The pages themselves are looked at in a browser (apps/e2e) and on a phone (docs/MOBILE.md).
export default defineConfig({
  resolve: { alias: [{ find: /^react-native$/, replacement: here("./test/react-native.ts") }] },
  test: { include: ["src/**/*.test.ts"] },
});
