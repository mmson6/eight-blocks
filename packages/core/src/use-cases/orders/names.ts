import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import type { Tx } from "../tx";
import { changed } from "./counter";
import { type Member, orderAt } from "./shop";

// A name that nobody at the counter can call out (App C.13), and one that nobody has to read there (roasters 3.6, rule 39).

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** Letters that every counter and every label printer in this country can read. */
const READABLE = /^[\p{Script=Latin}\p{M}0-9 .,'’&()-]+$/u;
export const canReadAtCounter = (name: string): boolean => READABLE.test(name.trim());

/** They have said it once, and it counts for the next orders, too. The sticker of this one says it if it is not printed yet. */
export const makeNameForCounter =
  ({ unit }: Deps) =>
  (who: Who, number: string, name: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const readable = name.trim().replace(/\s+/g, " ");
      if (!canReadAtCounter(readable)) throw new Refused("invalid_request", { field: "name" });
      const order = await tx.orders.get({ number });
      await tx.orders.nameForCounter(order.id, readable);
      if (who.kind === "user") await tx.accounts.nameForCounter(who.userId, readable);
    });

/** The number stands in its place on every screen and sticker, and one of us looks at it. */
export const makeHideName =
  ({ unit, clock }: Deps) =>
  (m: Member, number: string): Promise<void> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const order = await orderAt(tx, m, number);
      if (order.counterName === order.number) return;
      await tx.orders.hideName(order.id);
      await tx.orders.note(
        order.id,
        "counter",
        clock.now(),
        { kind: "roastery_member", userId: m.userId },
        "name_hidden",
      );
      await tx.outbox.add({ kind: "alarm", about: { what: "name_hidden", orderId: order.id } });
      await changed(tx, m, order, "name_hidden");
    });
