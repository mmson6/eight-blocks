import { defineConfig } from "vitest/config";

// Most of these make a database of their own. Five seconds are enough on a quiet computer, and too few on a busy one.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 30_000 } });
