import type { OrderStatus } from "../../orders/transitions";
import type { ShippingLabels } from "../../ports/shipping-labels";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Tx } from "../tx";
import type { OrderDeps } from "./customer";

// The mail was silent while somebody typed an address, so it was taken as it is (docs/FLOWS.md, part 6). A little later we look again. If
// something is wrong with it, the customer gets the question of the checkout (Web 2.10) by email, as long as nothing has left.

const FIRST_LOOK_MINUTES = 10;
/** They have not paid yet, so maybe no box goes there at all. */
const NEXT_LOOK_MINUTES = 30;
const NOTHING_HAS_LEFT: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready"];

const inMinutes = (now: Date, minutes: number): Date => new Date(now.getTime() + minutes * 60_000);

/** `about`: an order, or a checkout that is not paid yet. */
export const lookLater = (
  tx: Tx,
  about: { readonly orderId: string } | { readonly checkoutId: string },
  now: Date,
): Promise<void> =>
  tx.outbox.add(
    { kind: "check_address", about: { ...about, at: now.toISOString() } },
    inMinutes(now, FIRST_LOOK_MINUTES),
  );

/** The worker's part. A date: not now, but then. If the mail is still silent, the message is tried again like every other one. */
export const makeCheckAddressLater =
  ({ unit, clock, labels }: OrderDeps & { readonly labels: Pick<ShippingLabels, "checkAddress"> }) =>
  async (about: Readonly<Record<string, string>>): Promise<Date | null> => {
    const orders = await unit.run(SYSTEM, async (tx) => {
      if (about.orderId) return [await tx.orders.get({ id: about.orderId })];
      const { id, status } = await tx.checkouts.get(about.checkoutId ?? "");
      if (status === "open") return null;
      return status === "paid" ? tx.orders.ofCheckout(id) : [];
    });
    if (!orders) return inMinutes(clock.now(), NEXT_LOOK_MINUTES);
    await oneByOne(orders, async ({ id, shipTo, status }) => {
      if (!shipTo || !NOTHING_HAS_LEFT.includes(status)) return;
      const { says } = await labels.checkAddress(shipTo);
      if (says === "fine" || says === "nothing") return;
      await unit.run(SYSTEM, (tx) =>
        tx.outbox.add({
          kind: "email",
          email: "address_question",
          about: { orderId: id, says, at: about.at ?? "" },
        }),
      );
    });
    return null;
  };
