import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// What can be worked out without a screen, as in both apps.
export default defineConfig({
  resolve: { alias: [{ find: /^react-native$/, replacement: here("./test/react-native.ts") }] },
  test: { include: ["*/*.test.ts"] },
});
