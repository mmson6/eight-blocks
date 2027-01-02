import { type Cents, cents } from "../../shared/money";
import { whatFits } from "../../wholesale/bill";
import type { Tx } from "../tx";
import type { BillPart, WholesaleBill, WholesaleCredit, WholesaleOrder } from "./book";

// What stands on a bill for businesses, and what comes off it (docs/WHOLESALE.md, part 8).

/** Nobody has paid it, and nobody is doing so right now. */
export const mayChange = (bill: WholesaleBill): boolean =>
  (bill.status === "open" || bill.status === "due") && bill.payingSince === null;

type Sum = Pick<WholesaleOrder, "shopId" | "coffee" | "tax" | "fee" | "taxFiledBy">;
/**
 * What stands on a bill, for each roaster: what went out, less what was taken off. That never goes below zero (`useCredits`). Its tax alone can:
 * something comes off that was taxed, and nothing on this bill is taxed anymore. The same is true for our commission.
 */
export function partsOf(orders: readonly Sum[], credits: readonly Sum[]): BillPart[] {
  const shops = [...new Set([...orders, ...credits].map((o) => o.shopId))];
  return shops.map((shopId): BillPart => {
    const sum = (value: (o: Sum) => number): Cents => {
      const add = (all: readonly Sum[]) => all.reduce((n, o) => n + (o.shopId === shopId ? value(o) : 0), 0);
      return cents(add(orders) - add(credits));
    };
    return {
      shopId,
      coffee: sum((o) => o.coffee),
      tax: sum((o) => o.tax),
      // As it was when they ordered. A city can change who files it.
      ourTax: sum((o) => (o.taxFiledBy === "eightblocks" ? o.tax : 0)),
      fee: sum((o) => o.fee),
      cardFee: cents(0),
    };
  });
}
export const totalOfParts = (parts: readonly Pick<BillPart, "coffee" | "tax">[]): Cents =>
  cents(parts.reduce((n, p) => n + p.coffee + p.tax, 0));

export async function billNow(
  tx: Tx,
  bill: Pick<WholesaleBill, "id">,
): Promise<{
  readonly orders: readonly WholesaleOrder[];
  readonly credits: readonly WholesaleCredit[];
  readonly parts: readonly BillPart[];
  readonly total: Cents;
}> {
  const orders = await tx.wholesale.orders({ billIds: [bill.id] });
  const credits = await tx.wholesale.credits({ billIds: [bill.id] });
  const parts = partsOf(orders, credits);
  return { orders, credits, parts, total: totalOfParts(parts) };
}

/** It is out, and nothing on it is owed. Nobody has to pay it, and nobody is reminded of it. */
export async function voidIfNothing(tx: Tx, { id }: Pick<WholesaleBill, "id">): Promise<void> {
  const bill = await tx.wholesale.bill({ id });
  if (bill?.issuedOn && (await billNow(tx, bill)).total === 0)
    await tx.wholesale.saveBill(id, { status: "void" });
}

/** Takes what is still owed to this company off a bill, as far as something of the same roaster is on it. What does not fit waits for the next one. */
export async function useCredits(tx: Tx, billId: string, companyId: string): Promise<void> {
  const { parts } = await billNow(tx, { id: billId });
  const waiting = await tx.wholesale.credits({
    waitsFor: { companyId, shopIds: parts.map((p) => p.shopId) },
  });
  const left = new Map(parts.map((p) => [p.shopId, { coffee: p.coffee, tax: p.tax }]));
  for (const c of waiting) {
    const room = left.get(c.shopId);
    const part = room && whatFits(c, room);
    if (!part) continue;
    left.set(c.shopId, { coffee: cents(room.coffee - part.coffee), tax: cents(room.tax - part.tax) });
    await tx.wholesale.useCredit(c.id, billId, part);
  }
}
/**
 * Something came off a delivery on this bill, so there is less from which older things can come off. Those for which no room is left wait for
 * the next bill again. If they stayed, nobody would ever give them back: what is paid does not go below zero.
 */
export async function makeRoom(tx: Tx, bill: Pick<WholesaleBill, "id" | "companyId">): Promise<void> {
  const { orders, credits } = await billNow(tx, bill);
  const older = credits.filter((c) => !orders.some((o) => o.id === c.orderId)).map((c) => c.id);
  if (older.length === 0) return;
  await tx.wholesale.freeCredits(older);
  await useCredits(tx, bill.id, bill.companyId);
}
