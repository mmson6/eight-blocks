import type { StoreNews } from "../../ports/sales-system";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import type { Who } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import { asPerson } from "../shop/coffees";
import type { Tx } from "../tx";

const JOB: Who = { kind: "numbers" };
const US: Who = { kind: "system" };

/**
 * A customer of a roaster's own store asks what is known about them, or wants to be forgotten, and Shopify passes it on
 * (https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance). The names are the owner's, so everything here is read and
 * deleted with the rights of an owner. The sums of the shop stay: without a name they say nothing about anybody.
 */
export function makeStoreNews({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return async (news: StoreNews): Promise<void> => {
    const all = await unit.look(JOB, (tx) => tx.connections.ofStore("shopify", news.store));
    await oneByOne(all, async (c) => {
      const owner = await unit.look(US, async (tx) =>
        (await tx.team.members(c.shopId)).find((m) => m.role === "owner"),
      );
      if (!owner) return;
      const who = asPerson({ userId: owner.userId, shopId: c.shopId });
      if (news.kind === "asks") {
        await unit.run(US, (tx) =>
          tx.outbox.add({
            kind: "email",
            email: "customer_asks",
            // "to" is wiped out of the message once it has left.
            about: { shopId: c.shopId, ownerId: owner.userId, connectionId: c.id, to: news.email },
          }),
        );
        return;
      }
      await unit.run(who, async (tx) => {
        if (news.kind === "forget") return tx.connections.forgetPerson(c.shopId, news.email);
        // Also one that has ended: the names from there still stand in the numbers.
        if (c.isOpen) await tx.connections.end(c.id, clock.now());
        await tx.connections.dropKeys(c.id);
        await tx.connections.forgetPeopleOf(c);
      });
    });
  };
}
export type TellStoreNews = ReturnType<typeof makeStoreNews>;
