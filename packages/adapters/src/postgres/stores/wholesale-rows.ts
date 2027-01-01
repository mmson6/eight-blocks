import type { Scoped } from "../actor";

/** Only what somebody named: `undefined` leaves a column as it is. */
export const only = <T extends Record<string, unknown>>(
  set: T,
): Partial<{ [K in keyof T]: Exclude<T[K], undefined> }> =>
  Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) as never;
/** What several of them ask for: the orders of cafés and offices with their lines, and locks. */
export const wholesaleRows = (trx: Scoped) => {
  /**
   * Accounts, orders, regular orders and bills belong to a company, and whoever changes one of them holds the company first. So two
   * changes for the same business come one after the other, and never wait for each other in a circle.
   */
  async function hold<R extends { readonly company_id: string }>(
    find: () => Promise<R | undefined>,
  ): Promise<R | undefined> {
    const seen = await find();
    if (!seen) return undefined;
    await trx.selectFrom("company").select("id").where("id", "=", seen.company_id).forNoKeyUpdate().execute();
    // As it is now: it can have changed while we waited, and two companies can have become one.
    const now = await find();
    return now && now.company_id !== seen.company_id ? hold(find) : now;
  }
  return { hold };
};
