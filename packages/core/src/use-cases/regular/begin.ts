import type { Secrets } from "../../ports/secrets";
import { cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { addressKey } from "../account/learn";
import type { CheckoutRecord, OrderRecord, Tx } from "../tx";
import { planNext } from "./plan";

/**
 * The first one is paid, and with it the yes to all that follow (Web 12.6). In the transaction that places the order. The card was
 * kept with this payment, and the address when the account learned from it.
 */
export async function beginRegular(
  tx: Tx,
  secrets: Pick<Secrets, "fingerprint">,
  o: {
    readonly checkout: CheckoutRecord;
    readonly order: OrderRecord;
    readonly card: { readonly id: string; readonly brand: string; readonly last4: string };
    readonly now: Date;
  },
): Promise<void> {
  const { checkout, order, card, now } = o;
  const { regular, name, address } = checkout.wish;
  const [line] = order.items;
  const { userId, email } = checkout.person;
  if (!regular || !line || !userId || !email) return;
  const get = order.fulfillment;
  const addressId = address
    ? ((await tx.accounts.addresses(userId)).find(
        (a) => addressKey(secrets, a) === addressKey(secrets, address),
      )?.id ?? null)
    : null;
  const anchor = order.roastOn as PlainDate;
  const id = await tx.regulars.begin({
    person: { userId, email },
    shopId: order.shop.id,
    variantId: line.variantId,
    grind: line.grind,
    quantity: line.quantity,
    everyWeeks: regular.everyWeeks,
    get,
    addressId: get === "shipping" ? addressId : null,
    name,
    card,
    anchor,
    agreed: { unit: line.price, shipping: get === "shipping" ? order.shipping : cents(0) },
    terms: regular.terms,
    at: now,
  });
  // The same coffee to the same place goes on already. Then this was one order more.
  if (!id) return;
  await tx.regulars.addTurn(id, {
    plannedOn: anchor,
    status: "charged",
    because: null,
    roastId: order.roastId,
    roastOn: order.roastOn,
    chargeAt: now,
    tellAt: null,
    toldAt: now,
    checkoutId: checkout.id,
    orderId: order.id,
  });
  const r = await tx.regulars.get(id);
  if (r) await planNext(tx, r, now);
  await tx.outbox.add({
    kind: "email",
    email: "regular_started",
    about: { regularId: id, orderId: order.id },
  });
}
