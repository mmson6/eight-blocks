import { defineConfig } from "vitest/config";

// Each test has a database, a server and a worker of its own. Five seconds are enough on a quiet computer, and too few on a
// busy one.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 30_000 } });
