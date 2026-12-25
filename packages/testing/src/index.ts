// Test helpers shared by apps and adapters.
// Fakes for core ports are defined beside the ports (packages/core/src/testing) so core's own
// tests can use them without a circular dependency; they are re-exported here.

export { FakeClock, InMemoryFeePlans, seedLaunchFeePlans } from "@hereabouts/core/testing";
export {
  createMigratedDatabase,
  createTempDatabase,
  ensureApiLogin,
  MIGRATIONS_DIR,
  type TempDatabase,
} from "./temp-database";
