import { windowsOn } from "../../orders/hold";
import { NEW_TIME_DAYS } from "../../orders/new-times";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { MenuShop } from "../menu";
import { isOwnTest } from "../sample/shop";
import type { OrderRecord, Tx } from "../tx";
import { closeOther } from "./questions";
import { type Member, orderAt, type ShopDeps } from "./shop";

// What a shop says when nobody has pressed the button in time (roasters 2.4, 2.12), and a roast that is a day early (4.11).

const HOUR = 3_600_000;
/** "Later tonight". Whoever says it twice roasts after closing, and is asked at this hour from then on. */
const LATE_HOUR = 21;
/** After this it is too late for tonight, and we ask in the morning. */
const TOO_LATE_MINUTES = 20 * 60 + 30;
const MORNING_HOUR = 8;

export interface NewTime {
  /** All bags of this roast that are late, or only these orders. */
  readonly roastOn: PlainDate | null;
  readonly numbers: readonly string[] | null;
  readonly at: Date;
}

/** "Not yet? Tell them when." They hear of it right away, and nobody can take the money back before that hour. */
export const makeSayNewTime =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, o: NewTime): Promise<{ readonly orders: number }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const orders = await lateOnes(tx, m, o);
      const [first] = orders;
      if (!first) return { orders: 0 };
      const { shop } = first;
      const { day, minutes } = localTime(o.at, shop.timeZone);
      const today = localTime(now, shop.timeZone).day;
      if (o.at <= now || day > addDays(today, NEW_TIME_DAYS))
        throw new Refused("invalid_request", { field: "at" });
      // Nobody can come when the door is closed.
      if (!windowsOn(shop, day).some((w) => minutes >= w.opens && minutes < w.closes))
        throw new Refused("invalid_request", { field: "at", why: "closed" });
      for (const order of orders) {
        await tx.orders.promise(order.id, o.at);
        await tx.orders.note(
          order.id,
          "new_time",
          now,
          { kind: "roastery_member", userId: m.userId },
          o.at.toISOString(),
        );
        // Whoever was asked "wait, or the money back?" is asked again only if this hour passes, too.
        await closeOther(tx, order.id, "outdated", now);
        await tx.outbox.add({
          kind: "email",
          email: "new_time",
          about: { orderId: order.id, was: order.pickupFrom?.toISOString() ?? "", at: o.at.toISOString() },
        });
      }
      return { orders: orders.length };
    });

async function lateOnes(tx: Tx, m: Member, o: NewTime): Promise<OrderRecord[]> {
  const all: OrderRecord[] = [];
  if (o.numbers) for (const number of o.numbers) all.push(await orderAt(tx, m, number));
  else if (o.roastOn) {
    const roast = await tx.roasts.on(m.shopId, o.roastOn);
    if (!roast) throw new NotFound("roast");
    const orders = await tx.orders.ofRoast(roast.id, ["placed", "scheduled", "roasted"]);
    // Whoever waits for a later roast anyway ("one trip") was promised that day.
    all.push(...orders.filter((x) => x.roastId === roast.id));
  }
  return all.filter(
    (x) =>
      x.fulfillment === "pickup" && ["placed", "scheduled", "roasted"].includes(x.status) && !isOwnTest(x),
  );
}

/** "Later tonight. Ask me at 9:00 pm." */
export const makeAskLater =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, roastOn: PlainDate): Promise<{ readonly askAt: Date }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const roast = await tx.roasts.on(m.shopId, roastOn);
      if (!roast || roast.status === "roasted") throw new Refused("changed_meanwhile");
      const shop = await tx.roasts.shopOf(roast.id);
      const { day, minutes } = localTime(now, shop.timeZone);
      const askAt =
        minutes < TOO_LATE_MINUTES
          ? atLocal(day, LATE_HOUR * 60, shop.timeZone)
          : atLocal(addDays(day, 1), MORNING_HOUR * 60, shop.timeZone);
      await tx.roasts.askAgain(roast.id, askAt);
      // The second time it is a habit.
      if (!(await tx.once(`roasts_late:${m.shopId}`)) && !shop.roastsLate)
        await tx.roasts.roastsLate(m.shopId);
      return { askAt };
    });

/**
 * Thursday's coffee is roasted on Wednesday, because of a holiday or a repair. Orders close now, and the regular orders of that day come along:
 * those whose customers know the amount already. The minute job does the rest (`close_roasts`).
 */
export const makeRoastEarly =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, roastId: string): Promise<void> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const roast = await tx.roasts.get(roastId);
      if (roast.roasteryId !== m.shopId) throw new NotFound("roast");
      if (roast.status !== "open") throw new Refused("changed_meanwhile");
      if (roast.orderBy <= now) return;
      await tx.roasts.closeEarly(roastId, now);
    });

/**
 * A question to a shop waits for its answer until then: a day, and at least two hours after it opens again. Without that it would pay for a
 * question that it could not even read.
 */
export function shopAnswersBy(shop: MenuShop, now: Date, hours: number): Date {
  const day = new Date(now.getTime() + hours * HOUR);
  const opens = opensAgain(shop, now);
  const fair = new Date(opens.getTime() + 2 * HOUR);
  return fair > day ? fair : day;
}
/** Now, if it is open for two more hours. Otherwise the next time the door opens. */
function opensAgain(shop: MenuShop, now: Date): Date {
  const { day, minutes } = localTime(now, shop.timeZone);
  for (let ahead = 0; ahead <= 14; ahead++) {
    const on = addDays(day, ahead);
    for (const w of windowsOn(shop, on)) {
      if (ahead > 0 || minutes < w.opens) return atLocal(on, w.opens, shop.timeZone);
      if (minutes <= w.closes - 120) return now;
    }
  }
  return now;
}
