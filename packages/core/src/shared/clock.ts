/**
 * Port: the current time. Core never reads the machine clock itself (CLAUDE.md rule 7);
 * `pnpm lint` fails if it tries.
 * Real adapter: packages/adapters/src/system-clock.ts. Fake: packages/core/src/testing/fake-clock.ts.
 */
export interface Clock {
  now(): Date;
}
