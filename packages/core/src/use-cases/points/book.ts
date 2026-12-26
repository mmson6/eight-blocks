import { type PointsPolicy, pointsOfPart } from "../../points/points";
import { type Cents, cents } from "../../shared/money";
import type { OrderRecord, Tx } from "../tx";

// What people have (docs/FLOWS.md, part 3). A list that only grows: the balance is its sum, and a mistake is another line.

export type PointsBecause =
  /** The customer has the coffee. */
  | "earn"
  /** Paid with them. */
  | "redeem"
  /** Nobody ordered for so long. */
  | "expire"
  /** One of us added or took some. */
  | "adjust"
  /** Of a bag whose money went back: the ones it had brought, and the ones it was paid with. */
  | "take_back"
  | "give_back"
  /** A friend came through their link, or they came through the link of a friend. */
  | "invite"
  | "invited";

export interface PointsBook {
  /** The rules of a moment. */
  policy(at: Date): Promise<PointsPolicy>;
  /** Whoever else wants to spend points of this person waits until this transaction is over. */
  lock(userId: string): Promise<void>;
  /** What they can spend now. Points that another open payment holds are not in it. */
  free(userId: string, withoutCheckout?: string): Promise<number>;
  /** "Pay" was pressed. Until this payment is over they belong to it. */
  hold(checkoutId: string, points: number): Promise<void>;
  add(o: {
    readonly userId: string;
    readonly points: number;
    readonly because: PointsBecause;
    readonly orderId?: string;
    readonly note?: string;
    readonly at: Date;
  }): Promise<void>;
  /** Whether the points that this order brings are there already. */
  haveArrived(orderId: string): Promise<boolean>;
  /** From now on they are, or there are none left to come. */
  arrived(orderId: string, at: Date): Promise<void>;
  /** Orders that somebody has had since before this moment, and whose points are not there yet. The oldest first. */
  toCome(hadBefore: Date): Promise<readonly PointsToCome[]>;
  /** Who has some and did not order since then, with the day of the last order. One person, or everybody. */
  sleeping(
    since: Date,
    userId?: string,
  ): Promise<readonly { readonly userId: string; readonly points: number; readonly last: Date }[]>;
  /** All that are out there, for the books. */
  everybodys(): Promise<number>;
}

export interface PointsToCome {
  readonly orderId: string;
  readonly userId: string;
  /** What stood on the page when it was paid. */
  readonly points: number;
  readonly coffee: Cents;
  /** At list price: bags of this order whose money went back. */
  readonly refunded: Cents;
}

/**
 * Money goes back for a part of an order: the points it was paid with come back, and the ones it had brought go. Says what the
 * first ones are worth in this refund, for the books.
 */
export async function pointsWithRefund(
  tx: Tx,
  paid: OrderRecord,
  part: { readonly coffee: Cents; readonly before: Cents },
  now: Date,
): Promise<Cents> {
  const share = { ...part, all: paid.coffee };
  const back = pointsOfPart(paid.points.used, share);
  const { userId } = paid.person;
  if (userId && back > 0) {
    await tx.points.add({ userId, points: back, because: "give_back", orderId: paid.id, at: now });
  }
  // Points that have not arrived yet simply never do: the job counts what was refunded.
  const gone = pointsOfPart(paid.points.brings, share);
  if (userId && gone > 0 && (await tx.points.haveArrived(paid.id))) {
    await tx.points.add({ userId, points: -gone, because: "take_back", orderId: paid.id, at: now });
  }
  return paid.points.used === 0 ? cents(0) : cents(Math.round((paid.points.cents * back) / paid.points.used));
}

/** What an order brings that somebody has now, less the bags whose money went back before. */
export const pointsThatArrive = (o: Omit<PointsToCome, "orderId" | "userId">): number =>
  o.points - pointsOfPart(o.points, { coffee: o.refunded, before: cents(0), all: o.coffee });
