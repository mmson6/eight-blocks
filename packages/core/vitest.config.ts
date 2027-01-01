import { defineConfig } from "vitest/config";

// The rules are tested here, each on its own. Use cases are tested over HTTP on a real database (`apps/stage`,
// docs/decisions/0007), so they do not count in these numbers. `pnpm --filter @eightblocks/core coverage`.
export default defineConfig({
  test: {
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/testing/**", "src/use-cases/**", "src/ports/**", "src/**/index.ts"],
      reporter: ["text"],
      // What is reached today, rounded down. Many of the branches that are left are the second half of `list[0] ?? 0`, which
      // the compiler asks for and nobody can reach.
      thresholds: { lines: 98, functions: 96, statements: 97, branches: 89 },
    },
  },
});
