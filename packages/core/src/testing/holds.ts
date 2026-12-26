import * as fc from "fast-check";

/**
 * The rule holds for whatever the machine makes up: `await holds([fc.integer()], (n) => { … })`. Wait for it: a rule that is broken
 * comes back as a promise that fails, and a test that does not wait would pass.
 */
export async function holds<T extends [unknown, ...unknown[]]>(
  made: { [K in keyof T]: fc.Arbitrary<T[K]> },
  rule: (...values: T) => void,
  runs = 2_000,
): Promise<void> {
  const property = fc.property(fc.tuple(...made) as unknown as fc.Arbitrary<T>, (values) => {
    rule(...values);
  });
  await fc.assert(property, { numRuns: runs });
}
