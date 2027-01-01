import {
  addDays,
  arrival,
  boxOf,
  boxPrice,
  localTime,
  mailTakesIt,
  OFTEN_WRONG,
  type PlainDate,
  USUAL_BOXES,
} from "@eightblocks/core";
import { boxesThatStay } from "../open-matters";
import { asSystem } from "../roles";
import { makeTx } from "../unit";
import { type At, isToShip, NOBODY, type WorkBase } from "./work-base";

// The boxes that have to leave.

/** So long somebody waits beside the printer. After that the page says that labels do not work right now. */
const LATE_LABEL_MS = 60_000;

export function boxPages(base: WorkBase) {
  const { clock, secrets, read, shopOf, lines, idsOf } = base;
  return {
    boxes: (at: At) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const all = await lines(
          trx,
          now,
          await idsOf(trx, at.shopId, ["placed", "scheduled", "roasted", "ready", "expired"], {
            get: "shipping",
          }),
        );
        const mine = all.filter((l) => isToShip(l) || l.label);
        const stay = await asSystem(trx, () => boxesThatStay(trx, at.shopId));
        const known = new Set(mine.map((l) => l.order.id));
        // Their orders are over, and the label is still on the box.
        mine.push(
          ...(await lines(
            trx,
            now,
            [...stay.keys()].filter((id) => !known.has(id)),
          )),
        );
        return asSystem(trx, async () => {
          const boxes = await trx
            .selectFrom("shipment")
            .selectAll()
            .where("order_id", "in", mine.length > 0 ? mine.map((l) => l.order.id) : [NOBODY])
            .where("status", "in", ["buying", "label"])
            .execute();
          const tx = makeTx(trx, { kind: "system" }, clock, secrets);
          const collect = await trx
            .selectFrom("carrier_pickup")
            .select(["on_date", "boxes"])
            .where("roastery_id", "=", at.shopId)
            .where("on_date", ">=", today)
            .where("cancelled_at", "is", null)
            .orderBy("on_date")
            .limit(1)
            .executeTakeFirst();
          const left = await tx.boxes.postageLeft(mine.map(({ order }) => order.id));
          // Mailed after all, or once more to another address.
          const again = new Map(
            (
              await trx
                .selectFrom("order_event")
                .select(["order_id", "note"])
                .where("order_id", "in", mine.length > 0 ? mine.map((l) => l.order.id) : [NOBODY])
                .where("note", "in", ["ship_instead", "send_again"])
                .orderBy("occurred_at")
                .execute()
            ).map((e) => [e.order_id, e.note]),
          );
          const holidays = await tx.shopping.mailHolidays(today);
          const mailDay = mailTakesIt(localTime(now, shop.timeZone), shop.mailComesAt, holidays);
          const measured = await tx.boxes.sizesOf(at.shopId);
          return {
            sizes: USUAL_BOXES.map((usual) => {
              const own = measured.find((b) => b.upToGrams === usual.upToGrams);
              return { ...(own ?? usual), isOurs: !own };
            }),
            collect: collect ? { on: collect.on_date, boxes: collect.boxes } : null,
            mail: { on: mailDay, at: shop.mailComesAt },
            weighThem:
              (await tx.boxes.correctedSince(
                at.shopId,
                new Date(now.getTime() - OFTEN_WRONG.days * 86_400_000),
              )) >= OFTEN_WRONG.boxes,
            // Nobody waits beside the printer for longer than that.
            labelsWaitSince:
              boxes
                .filter(
                  (b) => b.status === "buying" && now.getTime() - b.created_at.getTime() > LATE_LABEL_MS,
                )
                .map((b) => b.created_at)
                .sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
            boxes: mine.map((line) => {
              // With two coffees the box goes without the stopped one.
              const order = line.stays
                ? line.order
                : { ...line.order, items: line.order.items.filter((i) => !line.held.has(i.id)) };
              const box = boxes.find((b) => b.order_id === order.id) ?? null;
              const { grams, ounces } = boxOf(order.items);
              const paid = left.get(order.id) ?? 0;
              const price = boxPrice(order.shop, grams);
              const costs = paid > 0 ? paid : (price?.price ?? 0);
              const printedOn = box?.status === "label" ? localTime(box.created_at, shop.timeZone).day : null;
              const status: "none" | "buying" | "label" =
                box?.status === "buying" || box?.status === "label" ? box.status : "none";
              const pays: "customer" | "roastery" | "platform" =
                paid > 0 ? "customer" : (order.labelOn ?? order.newBag?.on ?? "roastery");
              return {
                order,
                hint:
                  stay.get(order.id) ??
                  hintFor({
                    today,
                    printedOn,
                    leavesOn: order.leavesOn,
                    because: again.get(order.id) ?? null,
                  }),
                stays: line.order.items.filter((i) => line.held.has(i.id)).map((i) => i.name),
                grams: box?.grams ?? grams,
                ounces: box?.grams ? Math.ceil(box.grams / GRAMS_PER_OUNCE) : ounces,
                cents: order.isTest ? 0 : costs,
                arrives: price && arrival(mailDay, { min: price.daysMin, max: price.daysMax }, holidays),
                paidBy: pays,
                status,
                labelUrl: box?.label_url ?? null,
                printedAt: box?.created_at ?? null,
              };
            }),
          };
        });
      }),
  };
}

const GRAMS_PER_OUNCE = 28.349523125;
/** What somebody has to know about a box before they look at the others. */
function hintFor(o: {
  readonly today: PlainDate;
  readonly printedOn: PlainDate | null;
  readonly leavesOn: PlainDate | null;
  readonly because: string | null;
}): "not_scanned" | "late" | "new_address" | "after_all" | null {
  if (o.printedOn && o.printedOn <= addDays(o.today, -2)) return "not_scanned";
  if (o.leavesOn && o.leavesOn < o.today && !o.printedOn) return "late";
  if (o.because === "send_again") return "new_address";
  return o.because === "ship_instead" ? "after_all" : null;
}
