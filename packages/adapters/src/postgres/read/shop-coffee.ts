import {
  addDays,
  arrival,
  type BrewWay,
  bestDays,
  boxPrice,
  canBeBought,
  closeInTaste,
  forLists,
  type InList,
  inOrder,
  KNOWN_DAYS,
  mainSize,
  NotFound,
  nextOpenDay,
  nextRoastOf,
  openDaysOf,
  opensNext,
  openToday,
  type PlainDate,
  readyOf,
  rhythmsFor,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadMenu } from "../menu";
import { stepsFrom } from "../stores/catalog";
import { shoppingStore } from "../stores/shopping";
import { makeTx } from "../unit";
import { day, inPublic, iso, type ShopBase, warningsOf } from "./shop-base";
import { tasteAnswers } from "./taste";

// One coffee.

/** Recipes that fit an answer to "How do you make coffee?". */
const WAYS: Readonly<Record<BrewWay, readonly string[]>> = {
  pour_over: ["v60", "chemex", "drip"],
  espresso: ["espresso"],
  french_press: ["french_press"],
  cold_brew: ["cold_brew"],
};
export function coffeePages(base: ShopBase) {
  const {
    now,
    clock,
    secrets,
    fileUrl,
    open,
    marketOf,
    marketName,
    areaOf,
    menuOf,
    look,
    card,
    firstOrderAt,
    sellerOf,
    shopName,
  } = base;
  return {
    coffee: (
      who: Who,
      shopSlug: string,
      coffeeSlug: string,
      near: string | undefined,
      email: string | null,
    ) =>
      open(who, async (trx) => {
        const row = await trx
          .selectFrom("product as p")
          .innerJoin("roastery as r", "r.id", "p.roastery_id")
          .where((e) => e.or([e("r.slug", "=", shopSlug), sql<boolean>`r.id::text = ${shopSlug}`]))
          .where("p.slug", "=", coffeeSlug)
          .where("p.status", "!=", "draft")
          .where("r.status", "in", ["active", "paused", "offboarded"])
          .select(["p.id", "r.market_id"])
          .executeTakeFirst();
        if (!row) throw new NotFound("coffee");
        const [menuCoffee] = await loadMenu(trx, now(), { productIds: [row.id] });
        if (!menuCoffee) throw new NotFound("coffee");
        const market = await marketOf(trx, menuCoffee.shop.market.slug);
        const place = await areaOf(trx, market, near);
        const from = place?.at ?? null;
        const c = forLists(menuCoffee, from);
        const { shop } = c;
        const warnings = await warningsOf(trx, shop.id, shop.timeZone, now());
        const menu = await menuOf(trx, { market, from, who, looksAt: shop.id });
        const others = inOrder(menu.filter((x) => x.id !== c.id));
        const here = others.filter((x) => x.shop.id === shop.id);

        const readyOn = readyOf(c);
        const roast = nextRoastOf(c);
        const full = c.roasts.find((r) => r.room !== null && r.room <= 0);
        const box = shop.ships ? boxPrice(shop, mainSize(c)?.grams ?? 340) : null;

        return {
          id: c.id,
          slug: c.slug,
          name: c.name,
          market: marketName(market),
          shop: {
            ...shopName(shop),
            timeZone: shop.timeZone,
            miles: c.miles,
            hours: [...shop.hours],
            pickup: shop.pickup,
            ships: shop.ships,
            shipsTo: [...shop.market.shipsTo],
            open: shop.takesOrders,
            backOn: shop.pausedUntil,
          },
          taste: c.taste,
          roastLevel: c.roastLevel,
          notes: [...c.notes],
          description: c.description,
          origin: c.origin,
          producer: c.producer,
          process: c.process,
          variety: c.variety,
          grownAt: c.grownAt,
          decaf: c.decaf,
          organic: c.organic,
          ingredients: c.ingredients,
          allergens: c.allergens,
          photos: c.photos.map((p) => ({ url: fileUrl(p.key), alt: p.alt })),
          look: look(c),
          warnings: warnings.filter((x) => x.productId === c.id).map(inPublic),
          set: c.parts.map(({ slug, name, grams }) => ({ slug, name, grams })),
          sizes: c.sizes
            .filter((s) => s.available || s.shelf !== null)
            .map((s) => ({
              variantId: s.variantId,
              label: s.label,
              grams: s.grams,
              priceCents: s.price,
              grinds: [...s.grinds],
              ready: shop.takesOrders ? (s.shelf?.roastedOn ?? null) : null,
              fromRoast: s.available && roast !== null,
            })),
          problem: whyNobodyBuysIt(c),
          ready: readyOn && (await readyBag(trx, c, readyOn, box)),
          roast: roast && {
            on: roast.roastOn,
            orderBy: iso(roast.orderBy),
            pickupFrom: iso(roast.pickupFrom),
            best: bestDays(c, roast.roastOn),
            insteadOf: full && full.roastOn < roast.roastOn ? full.roastOn : null,
          },
          regularly: await comesRegularly(trx, c, who),
          shippingCents: box?.price ?? null,
          freeShippingFromCents: shop.ships ? shop.freeShippingFrom : null,
          firstOrderCents: await firstOrderAt(trx, who, email, shop),
          brews: await brewsOf(trx, c.id, who),
          more: here.slice(0, 4).map(card),
          coffeesHere: here.length + (canBeBought(c) ? 1 : 0),
          similar: closeInTaste(
            c,
            others.filter((x) => x.shop.id !== shop.id || !canBeBought(c)),
          )
            .slice(0, 4)
            .map(card),
          seller: await sellerOf(trx, shop.id),
        };
      }),
  };

  /** A bag that is there: when somebody can have it, and how long it is good. */
  async function readyBag(
    trx: Scoped,
    c: InList,
    roastedOn: PlainDate,
    box: NonNullable<ReturnType<typeof boxPrice>> | null,
  ) {
    const { shop } = c;
    const today = day(now(), shop.timeZone);
    const tomorrow = addDays(today, 1);
    const open = openDaysOf(shop);
    const leavesOn = open.weekdays.length > 0 ? nextOpenDay(tomorrow, open) : tomorrow;
    const holidays = await shoppingStore(trx, now, secrets).mailHolidays(today);
    const doors = openToday(shop, now());
    return {
      roastedOn,
      pickupFrom: shop.pickup ? iso(opensNext(shop, now())) : null,
      pickupUntil: shop.pickup && doors && !doors.afterBreak ? iso(doors.until) : null,
      best: bestDays(c, roastedOn),
      ships: box && {
        leavesOn,
        arrives: arrival(leavesOn, { min: box.daysMin, max: box.daysMax }, holidays),
      },
    };
  }

  /** Every two or four weeks. Somebody who leaves in three weeks promises nothing for the weeks after that. */
  async function comesRegularly(trx: Scoped, c: InList, who: Who): Promise<boolean> {
    const isSold = c.saleState !== "season_over" && c.sizes.some((s) => s.available);
    if (!c.shop.takesOrders || !isSold) return false;
    const from = addDays(day(now(), c.shop.timeZone), KNOWN_DAYS);
    return (
      rhythmsFor(c.roasts, from).length > 0 &&
      (await makeTx(trx, who, clock, secrets).notices.lastOrderOn(c.shop.id)) === null
    );
  }

  async function brewsOf(trx: Scoped, productId: string, who: Who) {
    const rows = await trx
      .selectFrom("brew_recipe")
      .selectAll()
      .where("product_id", "=", productId)
      .orderBy(sql`case method when 'v60' then 0 when 'espresso' then 1 when 'drip' then 2 else 3 end`)
      .execute();
    // Whoever told us how they make coffee sees that one first.
    const brew = who.kind === "user" ? (await tasteAnswers(trx, who.userId)).brew : null;
    const mine = (method: string) => (brew !== null && WAYS[brew].includes(method) ? 0 : 1);
    return [...rows]
      .sort((a, b) => mine(a.method) - mine(b.method))
      .map((r) => ({
        method: r.method,
        coffeeGrams: Number(r.coffee_g),
        waterGrams: r.water_g,
        waterCelsius: r.water_c === null ? null : Number(r.water_c),
        grind: r.grind,
        steps: [...stepsFrom(r.steps)],
      }));
  }
}

function whyNobodyBuysIt(c: InList): "gone" | "shop_away" | "season_over" | "sold_out" | null {
  if (c.status !== "published" || c.shop.status === "offboarded") return "gone";
  if (!c.shop.takesOrders) return "shop_away";
  if (readyOf(c) !== null) return null;
  if (c.saleState === "season_over") return "season_over";
  return nextRoastOf(c) === null ? "sold_out" : null;
}
