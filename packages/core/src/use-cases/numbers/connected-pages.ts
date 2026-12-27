import { looksLikeMoving, payeeKey, payeeName } from "../../business/connected";
import type { CostKind } from "../../business/costs";
import type { PlainDate } from "../../shared/plain-date";
import type { OpenNumbers } from "./open";

// What the pages say about connected stores, registers and banks (Web 18.6, 17.9).

/** The bank and the stores as the page of the sources shows them (Web 18.6). */
export async function connectionsOf(at: OpenNumbers) {
  const { tx, shop } = at;
  const [all, waiting, payments] = [
    await tx.connections.ofShop(shop.id),
    await tx.connections.waiting(shop.id),
    await tx.connections.payments(shop.id, "waits"),
  ];
  return all.map((c) => ({
    id: c.id,
    source: c.source,
    name: c.name,
    places: [...c.places],
    startsOn: c.startsOn,
    /** When it answered last. Null: the first reading is not through yet. */
    lastAt: c.pulledUntil,
    /** After connecting, and after connecting again: what is missing has not come in yet. */
    isReading: c.pulledUntil === null || c.readingFrom !== null || c.pulledUntil < c.connectedAt,
    trouble: c.trouble,
    /** Orders or payments that need a word of the owner. A bank has no place and no file. */
    waits:
      c.source === "bank"
        ? [
            { place: null, fileId: null, count: payments.filter((p) => p.connectionId === c.id).length },
          ].filter((w) => w.count > 0)
        : waiting
            .filter((w) => w.connectionId === c.id)
            .map((w) => ({ place: w.place, fileId: w.fileId, count: w.orders.length })),
  }));
}
export type ConnectedNow = Awaited<ReturnType<typeof connectionsOf>>[number];

/** How many payments of the bank nobody has explained yet, for the costs page. */
export const bankWaits = async ({ tx, shop }: OpenNumbers): Promise<number> =>
  (await tx.connections.payments(shop.id, "waits")).length;

/** What waits for a word of the owner (Web 17.9), with what it could be. */
export async function bankPage(at: OpenNumbers) {
  const { tx, shop, desk } = at;
  const waits = await tx.connections.payments(shop.id, "waits");
  const payees = await tx.numbers.payees(shop.id);
  const guess = (description: string): CostKind | "leave_out" | null => {
    if (looksLikeMoving(description)) return "leave_out";
    const said = ` ${payeeKey(description)} `;
    for (const [name, category] of payees) {
      const key = payeeKey(name);
      if (key.length >= 4 && said.includes(` ${key} `)) return category;
    }
    return null;
  };
  return {
    accounts: (await tx.connections.ofShop(shop.id))
      .filter((c) => c.source === "bank")
      .map((c) => ({ id: c.id, name: c.name, lastAt: c.pulledUntil })),
    payments: waits.map((p) => ({
      id: p.id,
      on: p.on,
      name: payeeName(p.description),
      description: p.description,
      cents: p.amount,
      guess: guess(p.description),
      /** The others of this payee that wait. They get the same answer. A check has no name, so it stands alone. */
      also:
        payeeKey(p.description) === ""
          ? 0
          : waits.filter((x) => x.id !== p.id && payeeKey(x.description) === payeeKey(p.description)).length,
    })),
    balance: desk.balance ? { on: desk.balance.on as PlainDate, cents: desk.balance.amount } : null,
  };
}
