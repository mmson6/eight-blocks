// Test helpers shared by apps and adapters.
// Fakes for core ports are defined beside the ports (packages/core/src/testing) so core's own
// tests can use them without a circular dependency; they are re-exported here.

export * from "@eightblocks/core/testing";
export { type Line, openLine } from "./line";
export { isPage } from "./pages";
export {
  createFilledDatabase,
  createMigratedDatabase,
  createTempDatabase,
  ensureApiLogin,
  MIGRATIONS_DIR,
  type TempDatabase,
} from "./temp-database";
