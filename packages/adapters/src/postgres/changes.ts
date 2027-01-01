/** `undefined` in a change says "leave it as it is", and Kysely skips it. True: nothing else is in it, so there is nothing to write. */
export const changesNothing = (change: object): boolean =>
  Object.values(change).every((value) => value === undefined);
