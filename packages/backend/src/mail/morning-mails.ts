import { loadMenu, loadShops, makeTx } from "@eightblocks/adapters";
import {
  canBeBought,
  forLists,
  inOrder,
  isLastRoastOf,
  localTime,
  type MenuCoffee,
  type MenuShop,
  mainSize,
  nextRoastOf,
  readyOf,
  SYSTEM,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, WriteMail } from "./mail-room";
import { inApp, inMail, linkTo, oneOrder } from "./order-mails";

// The emails of eight o'clock (`use-cases/telling/morning`). The use case chose who hears what. Here it is written, with
// what is true now.

const wordsOf = (text: string | undefined): string[] => (text ?? "").split(" ").filter(Boolean);

const pageOf = (shop: MenuShop): string => `/${shop.market.slug}/roasters/${shop.slug}`;
export const shopUrl = ({ config }: MailContext, shop: MenuShop): string => `${config.webUrl}${pageOf(shop)}`;
const pageOfCoffee = (c: MenuCoffee): string => `/${c.shop.market.slug}/coffee/${c.shop.slug}/${c.slug}`;
const coffeeUrl = ({ config }: MailContext, c: MenuCoffee, query = ""): string =>
  `${config.webUrl}${pageOfCoffee(c)}${query}`;

/** The account with this address, if there is one. News for somebody without an account is only an email. */
async function whoIs({ trx }: MailContext, email: string | undefined): Promise<string | null> {
  const user = await trx
    .selectFrom("auth_user")
    .select("id")
    .where("email", "=", (email ?? "").toLowerCase())
    .executeTakeFirst();
  return user?.id ?? null;
}

/** As many coffees as fit above the fold of a phone. */
const SHOWN = 5;

const roastDay: WriteMail = async (context, about) => {
  const { trx, now, photo } = context;
  const ids = wordsOf(about.roasts);
  if (ids.length === 0) return [];
  const rows = await trx.selectFrom("roast").select(["id", "roastery_id"]).where("id", "in", ids).execute();
  const menu = await loadMenu(trx, now, { roasteryIds: [...new Set(rows.map((r) => r.roastery_id))] });
  const roasts = ids.flatMap((id) => {
    const coffees = inOrder(
      menu
        .filter((c) => c.saleState === "on_sale" && c.shop.takesOrders)
        .filter((c) => c.roasts.some((r) => r.id === id && (r.room === null || r.room > 0)))
        .map((c) => forLists(c, null)),
    );
    const [first] = coffees;
    const roast = first?.roasts.find((r) => r.id === id);
    if (!first || !roast) return [];
    const today = localTime(now, first.shop.timeZone).day;
    const last = coffees.filter((c) => isLastRoastOf(c, id, today));
    // What ends stands first, or a long list would hide it.
    const shown = [...last, ...coffees.filter((c) => !last.includes(c))];
    return [
      {
        shop: first.shop,
        first: shown[0]?.id ?? null,
        mail: {
          shop: first.shop.name,
          roastOn: roast.roastOn,
          orderBy: roast.orderBy.toISOString(),
          timeZone: first.shop.timeZone,
          coffees: shown.slice(0, SHOWN).map((c) => ({
            name: c.name,
            detail: c.notes.join(", "),
            price: w.price(mainSize(c)?.price ?? 0),
            photo: photo(c.photos[0]?.key ?? null),
          })),
          more: Math.max(0, coffees.length - SHOWN),
          last: last.map((c) => c.name),
          url: shopUrl(context, first.shop),
        },
      },
    ];
  });
  const [one, ...others] = roasts;
  if (!one) return [];
  const today = localTime(now, one.shop.timeZone).day;
  const userId = await whoIs(context, about.to);
  return [
    {
      to: about.to ?? "",
      key: `roast_day:${about.day}`,
      timeZone: one.shop.timeZone,
      stop: { topic: "roast_days", ...(others.length === 0 ? { roasteryId: one.shop.id } : {}) },
      mail: mails.roastDay({ today, roasts: roasts.map((r) => r.mail) }),
      ...(userId
        ? {
            app: {
              userId,
              words: w.notices.roast_day({ today, roasts: roasts.map((r) => r.mail) }),
              opens: others.length === 0 ? pageOf(one.shop) : `/${one.shop.market.slug}`,
              productId: one.first,
              topic: "roast_days" as const,
              insteadOfEmail: true as const,
              until: new Date(Math.min(...roasts.map((r) => Date.parse(r.mail.orderBy)))),
            },
          }
        : {}),
    },
  ];
};

const coffeeNews: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const wanted = wordsOf(about.coffees).map((x) => {
    const [how, id] = x.split(":");
    return { how: how as mails.CoffeeNews["how"], id: id ?? "" };
  });
  const menu = await loadMenu(trx, now, { productIds: wanted.map((x) => x.id) });
  const found = wanted.flatMap(({ how, id }) => {
    const coffee = menu.find((c) => c.id === id);
    return coffee && canBeBought(coffee) ? [{ how, coffee }] : [];
  });
  const [first] = found;
  if (!first) return [];
  const { timeZone } = first.coffee.shop;
  const shops = new Set(found.map((x) => x.coffee.shop.id));
  const userId = await whoIs(context, about.to);
  // For one they waited for we had promised an email. A new one at a roaster they follow may only be on the phone.
  const isOnlyNew = found.every((x) => x.how === "new");
  return [
    {
      to: about.to ?? "",
      key: `coffee_news:${about.day}`,
      ...(userId
        ? {
            app: {
              userId,
              words: w.notices.coffee_news(
                found.map(({ how, coffee: c }) => ({ name: c.name, shop: c.shop.name, how })),
              ),
              opens:
                found.length === 1
                  ? pageOfCoffee(first.coffee)
                  : shops.size === 1
                    ? pageOf(first.coffee.shop)
                    : `/${first.coffee.shop.market.slug}/coffee`,
              productId: first.coffee.id,
              topic: "new_coffee" as const,
              ...(isOnlyNew ? { insteadOfEmail: true as const } : {}),
            },
          }
        : {}),
      timeZone,
      stop: {
        topic: found.some((x) => x.how === "new") ? "new_coffee" : "tell_me_when",
        ...(shops.size === 1 ? { roasteryId: first.coffee.shop.id } : {}),
      },
      mail: mails.coffeeNews({
        today: localTime(now, timeZone).day,
        coffees: found.map(({ how, coffee: c }) => {
          const roast = nextRoastOf(c);
          return {
            name: c.name,
            shop: c.shop.name,
            how,
            roast: roast && { on: roast.roastOn, orderBy: roast.orderBy.toISOString() },
            readySince: readyOf(c),
            timeZone: c.shop.timeZone,
            url: coffeeUrl(context, c),
          };
        }),
      }),
    },
  ];
};

/** A few words of a shop to its followers (Web 13.2), or to whoever writes them, as a test. */
const shopWords: WriteMail = async (context, about) => {
  const { trx, now, photo } = context;
  const news = about.newsId
    ? await trx
        .selectFrom("announcement")
        .select(["id", "roastery_id", "about", "product_id", "body"])
        .where("id", "=", about.newsId)
        .executeTakeFirst()
    : {
        id: `test:${about.test}`,
        roastery_id: about.roasteryId ?? "",
        about: (about.about ?? "new_coffee") as keyof typeof w.NEWS_ABOUT,
        product_id: about.coffeeId || null,
        body: about.body ?? "",
      };
  const shop = news && (await loadShops(trx, now, [news.roastery_id])).get(news.roastery_id);
  if (!news || !shop?.takesOrders) return [];
  const [coffee] = news.product_id ? await loadMenu(trx, now, { productIds: [news.product_id] }) : [];
  if (news.product_id && !(coffee && canBeBought(coffee))) return [];
  const isTest = about.newsId === undefined;
  const userId = isTest ? null : await whoIs(context, about.to);
  return [
    {
      to: about.to ?? "",
      key: `shop_words:${news.id}`,
      timeZone: shop.timeZone,
      ...(userId
        ? {
            app: {
              userId,
              words: { title: w.newsTitle(news.about, shop.name), body: w.shorten(news.body, 160) },
              opens: coffee ? pageOfCoffee(coffee) : pageOf(shop),
              productId: coffee?.id ?? null,
              topic: "new_coffee" as const,
              insteadOfEmail: true as const,
            },
          }
        : {}),
      ...(isTest
        ? { atOnce: true as const }
        : { stop: { topic: "new_coffee" as const, roasteryId: shop.id } }),
      mail: mails.shopWords({
        shop: shop.name,
        about: news.about,
        body: news.body,
        coffee: coffee ? { name: coffee.name, photo: photo(coffee.photos[0]?.key ?? null) } : null,
        url: coffee ? coffeeUrl(context, coffee) : shopUrl(context, shop),
        isTest,
      }),
    },
  ];
};

/** 5.9 for somebody who wants to hear about every new roaster. Whoever had asked for this one got it on the day. */
const roasterNearYou: WriteMail = async (context, about) => {
  const { trx, now, clock, secrets } = context;
  const id = about.roasteryId ?? "";
  const shop = (await loadShops(trx, now, [id])).get(id);
  if (!shop?.takesOrders) return [];
  const menu = await loadMenu(trx, now, { roasteryIds: [id] });
  const [next] = menu.flatMap((c) => c.roasts).sort((a, b) => a.roastOn.localeCompare(b.roastOn));
  const rules = await makeTx(trx, SYSTEM, clock, secrets).shopping.discountRules([shop.market.id], now);
  return [
    {
      to: about.to ?? "",
      key: `opened:${id}`,
      timeZone: shop.timeZone,
      stop: { topic: "openings" },
      mail: mails.roasteryOpened({
        near: true,
        shop: shop.name,
        next: next ? { roastOn: next.roastOn, orderBy: next.orderBy.toISOString() } : null,
        discountCents: rules.get(shop.market.id)?.amount ?? null,
        timeZone: shop.timeZone,
        today: localTime(now, shop.timeZone).day,
        url: shopUrl(context, shop),
      }),
    },
  ];
};

const buyItAgain: WriteMail = async (context, about) => {
  const order = await oneOrder(context, about.orderId);
  const bag = order?.bags.find((b) => b.id === about.itemId);
  if (!order?.email || !bag) return [];
  const [coffee] = await loadMenu(context.trx, context.now, { productIds: [bag.productId] });
  const size = coffee?.sizes.find((s) => s.label === bag.size) ?? (coffee && mainSize(coffee));
  const answer = (yes: "yes" | "no") => linkTo(context, order, `/again?item=${bag.id}&answer=${yes}`);
  return [
    {
      to: order.email,
      key: `buy_it_again:${bag.id}`,
      orderId: order.id,
      timeZone: order.timeZone,
      stop: { topic: "one_question" },
      ...(order.userId
        ? {
            app: {
              ...inApp(order, order.userId),
              words: w.notices.buy_it_again(bag.name),
              opens: `/orders/${order.number}/again?item=${bag.id}`,
              productId: bag.productId,
              topic: null,
            },
          }
        : {}),
      mail: mails.buyItAgain(inMail(order, context), {
        coffee: bag.name,
        photo: context.photo(bag.photoKey),
        yesUrl: await answer("yes"),
        noUrl: await answer("no"),
        again:
          coffee && size && canBeBought(coffee)
            ? {
                cents: size.price,
                url: coffeeUrl(
                  context,
                  coffee,
                  `?${new URLSearchParams({ grams: String(size.grams ?? ""), grind: bag.grind })}`,
                ),
              }
            : null,
      }),
    },
  ];
};

const wasItAllRight: WriteMail = async (context, about) => {
  const { trx } = context;
  const order = await oneOrder(context, about.orderId);
  const report = await trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status", "bags"])
    .where("id", "=", about.reportId ?? "")
    .where("order_id", "=", about.orderId ?? "")
    .executeTakeFirst();
  if (!order?.email || !report) return [];
  const bag = await trx
    .selectFrom("orders")
    .select("fulfilled_at")
    .where("replaces_report_id", "=", report.id)
    .where("status", "=", "fulfilled")
    .orderBy("fulfilled_at", "desc")
    .executeTakeFirst();
  const money = await trx
    .selectFrom("refund")
    .select("created_at")
    .where("problem_report_id", "=", report.id)
    .where("status", "in", ["sent", "arrived"])
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!bag && !money) return [];
  const answer = (yes: "yes" | "no") => linkTo(context, order, `/report/${report.id}/right?answer=${yes}`);
  return [
    {
      to: order.email,
      key: `was_it_all_right:${report.id}`,
      orderId: order.id,
      timeZone: order.timeZone,
      stop: { topic: "one_question" },
      ...(order.userId
        ? {
            app: {
              ...inApp(order, order.userId),
              words: w.notices.was_it_all_right(order.number),
              opens: `/orders/${order.number}/report/${report.id}/right`,
              topic: null,
            },
          }
        : {}),
      mail: mails.wasItRight(inMail(order, context), {
        bags: report.bags,
        kind: report.reason,
        ...(bag?.fulfilled_at
          ? { how: "new_bag", on: localTime(bag.fulfilled_at, order.timeZone).day }
          : { how: "refund", on: localTime(money?.created_at ?? context.now, order.timeZone).day }),
        yesUrl: await answer("yes"),
        noUrl: await answer("no"),
      }),
    },
  ];
};

export const morningMails = {
  roast_day: roastDay,
  coffee_news: coffeeNews,
  shop_words: shopWords,
  roaster_near_you: roasterNearYou,
  buy_it_again: buyItAgain,
  was_it_all_right: wasItAllRight,
} satisfies Record<string, WriteMail>;
