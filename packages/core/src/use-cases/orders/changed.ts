import type { OrderRecord, Tx } from "../tx";
import type { Member } from "./shop";

/** Owner and manager see in "What happened" who has changed what (rule 27). */
export async function changed(
  tx: Tx,
  m: Member,
  order: Pick<OrderRecord, "id" | "number"> | null,
  what: string,
  about: Readonly<Record<string, string>> = {},
  /** As long as somebody can take it back, nobody has to hear of it. */
  at?: Date,
): Promise<void> {
  const message = {
    kind: "email",
    email: "something_changed",
    about: {
      ...about,
      shopId: m.shopId,
      what,
      by: m.userId,
      ...(order ? { orderId: order.id } : {}),
      ...(m.session ? { notFor: m.session } : {}),
      id: crypto.randomUUID(),
    },
  } as const;
  await (at ? tx.outbox.add(message, at) : tx.outbox.add(message));
}
