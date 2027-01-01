// How a roast stands right now, for the team of its shop. It is decided here and nowhere else. The server asks for every page and sends the answer
// along (`state`). The app for roasteries asks as well, because it goes on without a signal. A roast that was called off, or has moved away, stands
// on no page. What customers read is the state of their order.

export type RoastNow<Moment = Date> =
  /** People order for it, also on its own day if orders close late. */
  | { readonly is: "open"; readonly isToday: boolean }
  /** Nobody can order for it anymore, and in a minute the regular orders are in it, too. `takesLong`: its day is here, and they still are not. */
  | { readonly is: "closing"; readonly takesLong: boolean }
  /** Its list is complete. `isOver`: its day is over, and nobody has said that it was roasted. */
  | { readonly is: "closed"; readonly isOver: boolean }
  | { readonly is: "roasted"; readonly at: Moment };

/** The regular orders come within a minute. If the payment company is silent they can take two hours, and nobody roasts that late. **(proposed)** */
const REGULAR_ORDERS_MINUTES = 10;

export function roastNow<Moment>(r: {
  readonly on: string;
  readonly today: string;
  readonly orderBy: Date;
  readonly now: Date;
  /** The regular orders are in it. */
  readonly isClosed: boolean;
  readonly roastedAt: Moment | null;
}): RoastNow<Moment> {
  if (r.roastedAt !== null) return { is: "roasted", at: r.roastedAt };
  if (r.isClosed) return { is: "closed", isOver: r.on < r.today };
  const isToday = r.on <= r.today;
  if (r.orderBy > r.now) return { is: "open", isToday };
  const waited = r.now.getTime() - r.orderBy.getTime();
  return { is: "closing", takesLong: isToday && waited >= REGULAR_ORDERS_MINUTES * 60_000 };
}

/**
 * Whether somebody can say that it is roasted. Every regular order that is not in it yet would lose its turn (`regularTurns`), so its orders are
 * closed first, and the regular ones come in. On its day nobody waits for us for long.
 */
export const canBeRoasted = (now: RoastNow<unknown>): boolean =>
  now.is === "closed" || (now.is === "closing" && now.takesLong);
