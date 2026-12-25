import * as fc from "fast-check";

/** The rule holds for whatever the machine makes up: `holds([fc.integer()], (n) => { … })`. */
export function holds<T extends [unknown, ...unknown[]]>(
  made: { [K in keyof T]: fc.Arbitrary<T[K]> },
  rule: (...values: T) => void,
  runs = 2_000,
): void {
  const property = fc.property(fc.tuple(...made) as unknown as fc.Arbitrary<T>, (values) => {
    rule(...values);
  });
  // A property without a promise is checked at once.
  void fc.assert(property, { numRuns: runs });
}
