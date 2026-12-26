import type { Member } from "../orders/shop";
import { asPerson } from "../shop/coffees";
import type { PersonHere } from "./connection-book";
import type { NumbersDeps } from "./open";
import { looking } from "./typing";

/**
 * A customer of a roaster's own store asks what is known about them, or wants to be forgotten (Web 15.7). They ask the shop, because
 * it is the shop's customer, and the shop finds the answer here. Names came in with a file or from the store itself.
 */
export function makeOwnCustomers(deps: NumbersDeps) {
  const look = looking(deps);
  return {
    /** Null: nothing. */
    known: (m: Member, email: string): Promise<PersonHere | null> =>
      look(m, ({ tx, shop }) => tx.connections.person(m.shopId, email, shop.timeZone)),
    /** The sums of the shop stay: without a name they say nothing about anybody. */
    forget: (m: Member, email: string): Promise<void> =>
      deps.unit.run(asPerson(m), (tx) => tx.connections.forgetPerson(m.shopId, email)),
  };
}
export type OwnCustomers = ReturnType<typeof makeOwnCustomers>;
