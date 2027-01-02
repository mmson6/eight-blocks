import path from "node:path";

/** What a run finds. Two runs at the same time (E2E_PORTS=140, see stand.ts) have a folder each: a run begins with an empty one. */
export const results = path.resolve(
  import.meta.dirname,
  `../../../test-results${process.env.E2E_PORTS ? `-${process.env.E2E_PORTS}` : ""}`,
);
