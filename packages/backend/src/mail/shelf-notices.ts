import { loadMenu, loadShelf, makeTx } from "@eightblocks/adapters";
import { forLists, runsOut, SYSTEM, shelfNow } from "@eightblocks/core";
import { notices } from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";

// What the shelf says at eight o'clock (App 0.8). The morning chose whom it helps (`use-cases/telling/morning`). It comes only on a
// phone, and says what is true now: somebody may have counted their cups, finished the bag, or ordered in the meantime.

async function bagOf(context: MailContext, about: Readonly<Record<string, string>>) {
  const { trx, now } = context;
  if (!about.userId) return null;
  const shelf = await loadShelf(trx, about.userId, now);
  const bag = shelf.had.find((b) => b.id === about.bag);
  const at = shelfNow({ ...shelf, bags: shelf.had });
  const is = bag && at.bags.get(bag.id);
  return bag?.state === "open" && is && is.cups > 0
    ? { userId: about.userId, to: about.to ?? "", shelf, at, bag, is }
    : null;
}

const runsOutNotice: WriteMail = async (context, about) => {
  const found = await bagOf(context, about);
  if (!found) return [];
  const { trx, now, clock, secrets } = context;
  const { shelf, at, bag, to, userId } = found;
  const { today } = shelf;
  const known = shelf.had.flatMap((b) => b.coffeeId ?? []);
  const menu = (await loadMenu(trx, now, { productIds: [...new Set(known)] })).map((c) => forLists(c, null));
  const holidays = await makeTx(trx, SYSTEM, clock, secrets).shopping.mailHolidays(today);
  const out = runsOut({ ...shelf, menu, how: { now, holidays } }, at);
  if (out?.last.id !== bag.id) return [];
  const { next, roast } = out;
  return [
    {
      to,
      key: `runs_out:${bag.id}`,
      timeZone: next.shop.timeZone,
      mail: null,
      app: {
        userId,
        words: notices.runs_out({
          coffee: out.last.name,
          on: out.on,
          today,
          other: out.same ? null : next.name,
          shop: next.shop.name,
          timeZone: next.shop.timeZone,
          roast: roast && { on: roast.roastOn, orderBy: roast.orderBy.toISOString() },
        }),
        opens: `/shelf/again/${next.shop.slug}/${next.slug}`,
        productId: out.last.coffeeId,
        topic: "runs_out",
        until: roast?.orderBy ?? null,
      },
    },
  ];
};

const atItsBest: WriteMail = async (context, about) => {
  const found = await bagOf(context, about);
  if (!found || found.is.best.from > found.shelf.today) return [];
  const { bag, is, to, userId } = found;
  return [
    {
      to,
      key: `at_its_best:${bag.id}`,
      timeZone: found.shelf.timeZone,
      mail: null,
      app: {
        userId,
        words: notices.at_its_best({ coffee: bag.name, daysOld: is.daysOld }),
        opens: `/shelf/${bag.id}`,
        productId: bag.coffeeId,
        topic: "at_its_best",
      },
    },
  ];
};

/** By the name of the message. No email belongs to them. */
export const shelfNotices = {
  runs_out: runsOutNotice,
  at_its_best: atItsBest,
} satisfies Record<string, WriteMail>;
