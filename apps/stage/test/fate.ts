import {
  addDaysOff,
  addExtraRoast,
  deleteAccount,
  deleteDaysOff,
  doForCustomer,
  doForShop,
  endWithShop,
  getMyInvite,
  getPlace,
  getRoastDays,
  giveNotice,
  holdShop,
  openInvite,
  releaseShop,
  savePlace,
  saveRoastDay,
  saveSize,
  setOurDiscount,
  setShopPlan,
  stopOurDiscount,
  takeNoticeBack,
} from "@hereabouts/contracts";
import { localTime } from "@hereabouts/core";
import type { AtWork, Crowd, Person } from "./crowd";
import type { StageForTest } from "./harness";

// What changes in the crowd of `busy.test.ts` once in a while: a shop raises a price or closes for some days, a friend comes along,
// somebody deletes their account, a shop leaves for good, and we change what a first order gets.

export function makeFate(
  stage: StageForTest,
  {
    dice,
    ask,
    isFine,
    note,
    mike,
    join,
  }: Pick<Crowd, "dice" | "ask" | "isFine" | "note" | "mike"> & {
    /** Somebody new is in the crowd. */
    readonly join: (p: {
      readonly name: string;
      readonly email: string;
      readonly browser: Person["browser"];
    }) => void;
  },
) {
  const { db } = stage.world;
  const day = (in_ = 0) =>
    localTime(new Date(stage.outside.clock.now().getTime() + in_ * 86_400_000), "America/Chicago").day;
  let friends = 0;
  let hasLeft: string | null = null;
  /** We ended it, not the shop. */
  let isOurs = false;
  let held: string | null = null;

  async function price(w: AtWork): Promise<void> {
    const sizes = await db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "v.product_id", "v.grams", "v.price_cents", "v.grinds"])
      .where("r.slug", "=", w.shop)
      .where("p.kind", "=", "coffee")
      .where("v.grams", "is not", null)
      .orderBy("v.id")
      .execute();
    const one = dice.one(sizes);
    if (!one?.grams) return;
    await ask(w.browser, saveSize, {
      params: { shop: w.shop, id: one.product_id },
      body: {
        size: one.id,
        grams: one.grams,
        cents: Math.max(500, one.price_cents + dice.of(-300, -100, 50, 200, 500)),
        grinds: one.grinds as ("whole_bean" | "drip" | "espresso" | "french_press")[],
      },
    });
  }

  /** New opening hours, another roast day, a roast more, or open after all. */
  async function days(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    if (dice.chance(0.4)) {
      const place = await ask(w.browser, getPlace, { params });
      if (!isFine(place)) return;
      const { note: words, freeFromCents } = place.body;
      const hours = place.body.hours.map((h) => ({ ...h }));
      const one = dice.one(hours);
      if (one && dice.chance(0.5)) one.opens += one.opens % 60 === 0 ? 30 : -30;
      await ask(w.browser, savePlace, { params, body: { hours, note: words, freeFromCents } });
      return;
    }
    const plan = await ask(w.browser, getRoastDays, { params });
    if (!isFine(plan)) return;
    const [off] = plan.body.daysOff;
    const one = dice.one(plan.body.days);
    const times = one && {
      closesDaysBefore: one.closes.daysBefore,
      closesAt: dice.of(12 * 60, 18 * 60),
      pickupDaysAfter: one.pickup.daysAfter,
      pickupAt: one.pickup.at,
      maxBags: dice.of(30, 60, 100),
      coffees: one.coffees.map((c) => c.id),
    };
    if (off && dice.chance(0.5)) await ask(w.browser, deleteDaysOff, { params: { ...params, id: off.id } });
    else if (one && times && dice.chance(0.7))
      await ask(w.browser, saveRoastDay, {
        params,
        body: {
          ...times,
          id: one.id,
          weekday: one.weekday,
          everyWeeks: one.everyWeeks,
          boxesDaysAfter: one.boxes.daysAfter,
          boxesAt: one.boxes.at,
        },
      });
    else if (times)
      await ask(w.browser, addExtraRoast, { params, body: { ...times, on: day(5 + dice.upTo(9)) } });
  }

  return {
    /** For an owner, in their round. */
    async ofShop(w: AtWork): Promise<void> {
      if (!w.isOwner) return;
      if (dice.chance(0.12)) await price(w);
      if (dice.chance(0.12)) await days(w);
      if (dice.chance(0.03))
        await ask(w.browser, addDaysOff, {
          params: { shop: w.shop },
          body: { from: day(9), until: day(9 + dice.upTo(3)), reason: "Coffee fair" },
        });
      if (hasLeft === w.shop && dice.chance(0.04)) {
        // They stay after all, or we take our own letter back.
        const params = { shop: w.shop };
        const stays = await (isOurs
          ? ask(mike, doForShop, {
              params: { slug: w.shop },
              body: { what: "notice_back", because: "They have a new license." },
            })
          : ask(w.browser, takeNoticeBack, { params }));
        if (isFine(stays)) {
          note(`  ${w.shop} stays after all`);
          hasLeft = null;
        }
      } else if (hasLeft === null && dice.chance(0.02)) {
        hasLeft = w.shop;
        isOurs = false;
        const gone = await ask(w.browser, giveNotice, {
          params: { shop: w.shop },
          body: { removePage: dice.chance(0.5), sendFiles: false },
        });
        if (isFine(gone)) note(`  ${w.shop} leaves after ${gone.body.lastOrderOn}`);
      }
    },
    /** For a customer, as the last thing they do in a round. True: they are gone. */
    async ofPerson(p: Person): Promise<boolean> {
      if (p.isGuest) return false;
      if (dice.chance(0.04)) {
        const mine = await ask(p.browser, getMyInvite, {});
        const word = isFine(mine) ? mine.body.invite?.url.split("/").at(-1) : undefined;
        if (word) {
          const name = `Friend ${++friends}`;
          const friend = await stage.customer(name);
          await ask(friend.browser, openInvite, { params: { word } });
          join({ name, ...friend });
        }
      }
      if (!dice.chance(0.008)) return false;
      return isFine(await ask(p.browser, deleteAccount, { body: { because: null } }));
    },
    /** For one of us. */
    async ofUs(people: readonly Person[]): Promise<void> {
      if (held && dice.chance(0.6)) {
        await ask(mike, releaseShop, { params: { slug: held }, body: { because: "The paper is there." } });
        held = null;
      } else if (!held && dice.chance(0.04)) {
        held = dice.of("blue-door", "cedar-and-sons", "north-branch");
        await ask(mike, holdShop, { params: { slug: held }, body: { note: "We wait for a paper." } });
      }
      if (dice.chance(0.06))
        await (dice.chance(0.3)
          ? ask(mike, stopOurDiscount, {})
          : ask(mike, setOurDiscount, {
              body: {
                amountCents: 200 + 50 * dice.upTo(7),
                onlyOurCustomers: true,
                atMostOurFee: true,
                from: null,
                until: null,
              },
            }));
      if (hasLeft === null && dice.chance(0.012)) {
        hasLeft = dice.of("blue-door", "cedar-and-sons", "north-branch");
        isOurs = true;
        const atOnce = dice.chance(0.4);
        const gone = await ask(mike, endWithShop, {
          params: { slug: hasLeft },
          body: { because: "They sell what they do not roast.", atOnce },
        });
        if (isFine(gone))
          note(`  we end it with ${hasLeft} ${atOnce ? "at once" : `after ${gone.body.lastOrderOn}`}`);
      }
      if (dice.chance(0.02))
        await ask(mike, setShopPlan, {
          params: { slug: dice.of("blue-door", "cedar-and-sons", "north-branch") },
          body: { plan: "partner", from: day(1), until: null },
        });
      const p = dice.one(people.filter((x) => !x.isGuest));
      if (!p || !dice.chance(0.01)) return;
      const id = (await stage.world.personBy(p.email))?.id;
      if (id)
        await ask(mike, doForCustomer, {
          params: { id },
          body: { what: "stop", because: "Too many reports in one week." },
        });
    },
    /** This shop is not here any more when everything is over. */
    gone: () => hasLeft,
  };
}
export type Fate = ReturnType<typeof makeFate>;
