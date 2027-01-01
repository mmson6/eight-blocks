// How a roast stands right now, for the team of its shop. It is decided here and nowhere else. The server asks for every page and sends the answer
// along (`state`). The app for roasteries asks as well, because it goes on without a signal. A roast that was called off, or has moved away, stands
// on no page. What customers read is the state of their order.

export type RoastNow<Moment = Date> =
  /** People order for it, also on its own day if orders close late. */
  | { readonly is: "open"; readonly isToday: boolean }
  /** Nobody can order for it anymore, and in a minute the regular orders are in it, too. */
  | { readonly is: "closing"; readonly isToday: boolean }
  /** Its list is complete. `isOver`: its day is over, and nobody has said that it was roasted. */
  | { readonly is: "closed"; readonly isOver: boolean }
  | { readonly is: "roasted"; readonly at: Moment };

export function roastNow<Moment>(r: {
  readonly on: string;
  readonly today: string;
  readonly orderBy: Moment;
  readonly now: Moment;
  /** The regular orders are in it. */
  readonly isClosed: boolean;
  readonly roastedAt: Moment | null;
}): RoastNow<Moment> {
  if (r.roastedAt !== null) return { is: "roasted", at: r.roastedAt };
  if (r.isClosed) return { is: "closed", isOver: r.on < r.today };
  return { is: r.orderBy > r.now ? "open" : "closing", isToday: r.on <= r.today };
}

/**
 * Whether somebody can say that it is roasted. Before its orders are closed every regular order in it would lose its turn (`regularTurns`), so they
 * are closed first. On its day nobody waits for us: if the payment company is silent, the regular orders can take two hours.
 */
export const canBeRoasted = (now: RoastNow<unknown>): boolean =>
  now.is === "closed" || (now.is === "closing" && now.isToday);
