import {
  acceptInvite,
  addCoffee,
  addressWasRight,
  boxClaimAnswered,
  boxClaimSent,
  buyItAgain,
  changeCoffee,
  changeFeePlan,
  changeMany,
  changePerson,
  changePoints,
  changeRegular,
  confirmHandOver,
  countDayAgain,
  deleteCoffee,
  deleteSize,
  excuseDay,
  flipSwitch,
  getAgreement,
  getNews,
  getOrder,
  getOurFees,
  getOurPoints,
  getRegularChoices,
  getRoast,
  getRoastDays,
  getTeam,
  handOverRoastery,
  invitePerson,
  joinCustomers,
  keepCard,
  listAddresses,
  listCards,
  listLostBoxes,
  listOurProblems,
  listRegularOrders,
  listShopCoffees,
  listShopProblems,
  lookAtRegularChange,
  lookedUpTown,
  makeFriendLink,
  noteCall,
  notMyOrder,
  openBankForm,
  payRegularWith,
  placeTestOrder,
  receiptAgain,
  removeCard,
  removePerson,
  removeTestOrder,
  reopenBatch,
  reopenOurStop,
  roastTestOrder,
  saveRoastDay,
  saveSet,
  sendNews,
  setCityRule,
  setCoffeeState,
  setExtra,
  setOurPoints,
  signAgreement,
  stopForReport,
  stopRoastDay,
  takeBackOurPoints,
  takeEmailBack,
  takeFeeBack,
  takeNewsBack,
  tellAboutStop,
  tickStopStep,
  wasItAllRight,
  writeAboutOrder,
} from "@eightblocks/contracts";
import { isOnPage, localTime } from "@eightblocks/core";
import type { AtWork, Crowd, Person } from "./crowd";
import type { Browser, StageForTest } from "./harness";

// What stands around an order in the crowd of `busy.test.ts`: another email, another card, a friend who picks it up, two accounts that
// become one. A shop changes what it sells, tries a test order, and takes somebody off the team. We change rules and flip switches.

type Todo = () => Promise<unknown>;

export function makeAround(
  stage: StageForTest,
  {
    dice,
    ask,
    isFine,
    note,
    mike,
    people,
    keepsTeamPhone,
  }: Pick<Crowd, "dice" | "ask" | "isFine" | "note" | "mike"> & {
    readonly people: Person[];
    readonly keepsTeamPhone: (b: Browser) => Promise<unknown>;
  },
) {
  const { db } = stage.world;
  const day = (in_ = 0) =>
    localTime(new Date(stage.outside.clock.now().getTime() + in_ * 86_400_000), "America/Chicago").day;
  /** What somebody was called before. Nothing may know that either when everybody is gone. */
  const formerly = new Set<string>();
  const idOf = async (email: string) => (await stage.world.personBy(email))?.id ?? "";
  /** A link in the newest letter of this kind to this address. */
  const linkIn = async (to: string, template: string, page: string): Promise<string | undefined> => {
    const letter = (await stage.given.mails({ to })).find((m) => m.template === template);
    const link = new RegExp(`/${page}/([^\\s"?)]+)`).exec(letter?.html ?? "")?.[1];
    return link && decodeURIComponent(link);
  };

  // ---- A customer -----------------------------------------------------------------------------------------------------

  const emails = { count: 0 };
  async function anotherEmail(p: Person): Promise<void> {
    const to = `moved${++emails.count}@example.com`;
    const post = (what: string, body: Record<string, string | undefined>) =>
      p.browser.raw({ method: "POST", url: `/v1/auth/email-otp/${what}`, body });
    await post("request-email-change", { newEmail: to });
    const letter = (await stage.given.mails({ to })).find((m) => m.template === "new_email_code");
    const otp = /\d{3} \d{3}/.exec(letter?.subject ?? "")?.[0]?.replace(" ", "");
    if (!otp || (await post("change-email", { newEmail: to, otp })).statusCode !== 200) return;
    note("  another email");
    const from = p.email;
    formerly.add(from);
    p.email = to;
    if (!dice.chance(0.4)) return;
    // It was not them. The old address takes it back, and everybody is signed out.
    await stage.settle();
    const token = await linkIn(from, "email_changed", "email-back");
    if (!token || !isFine(await ask(stage.browser(), takeEmailBack, { params: { token } }))) return;
    note("  the old email again");
    formerly.add(to);
    p.email = from;
    await signIn(p);
  }
  const signIn = async (p: Person): Promise<void> => {
    if (!(await idOf(p.email))) return;
    await p.browser.signIn((await stage.given.signedIn({ email: p.email })).person);
  };

  async function anotherCard(p: Person): Promise<void> {
    const kept = await ask(p.browser, keepCard, {
      body: { cardToken: `card_4242${String(6_000_000_000 + dice.upTo(9_999_999)).padStart(12, "0")}` },
    });
    const mine = await ask(p.browser, listRegularOrders, {});
    const one = isFine(mine) ? dice.one(mine.body.regular) : undefined;
    if (one && isFine(kept) && kept.body.status === "kept")
      await ask(p.browser, payRegularWith, { params: { id: one.id }, body: { cardId: kept.body.cardId } });
    const cards = await ask(p.browser, listCards, {});
    const old = isFine(cards) && dice.chance(0.4) ? dice.one(cards.body.cards) : undefined;
    if (old) await ask(p.browser, removeCard, { params: { id: old.id } });
  }

  async function anotherRhythm(p: Person): Promise<void> {
    const mine = await ask(p.browser, listRegularOrders, {});
    const one = isFine(mine) ? dice.one(mine.body.regular) : undefined;
    if (!one) return;
    const params = { id: one.id };
    const choices = await ask(p.browser, getRegularChoices, { params });
    const where = await ask(p.browser, listAddresses, {});
    if (!isFine(choices) || !isFine(where)) return;
    const coffee = dice.one(choices.body.coffees);
    const size = dice.one(coffee?.sizes ?? []);
    const grind = dice.one(size?.grinds ?? []);
    const everyWeeks = dice.one(coffee?.rhythms ?? []);
    const get = dice.one(choices.body.ways);
    const address = where.body.addresses[0];
    if (!size || !grind || !everyWeeks || !get || (get === "shipping" && !address)) return;
    const body = {
      variantId: size.variantId,
      grind: grind as "whole_bean",
      quantity: 1 + dice.upTo(2),
      everyWeeks,
      get,
      addressId: get === "shipping" ? (address?.id ?? null) : null,
    };
    const look = await ask(p.browser, lookAtRegularChange, { params, body });
    if (isFine(look))
      await ask(p.browser, changeRegular, { params, body: { ...body, eachCents: look.body.eachCents } });
  }

  async function aroundAnOrder(p: Person): Promise<void> {
    const number = dice.one([...p.numbers]);
    if (!number) return;
    const params = { number };
    const seen = await ask(p.browser, getOrder, { params });
    if (!isFine(seen)) return;
    const o = seen.body;
    const item = dice.one(o.items);
    const report = dice.one(o.problems);
    await dice.of<Todo>(
      () => ask(p.browser, makeFriendLink, { params, body: { email: "min@example.com" } }),
      () => ask(p.browser, writeAboutOrder, { params, body: { body: "When can I come?" } }),
      async () => o.choice?.kind === "returned" && ask(p.browser, addressWasRight, { params }),
      async () =>
        item &&
        ask(p.browser, buyItAgain, {
          params,
          body: { item: item.id, again: dice.chance(0.6), because: null, note: null },
        }),
      () =>
        ask(p.browser, wasItAllRight, {
          params,
          body: { yes: dice.chance(0.4), report: report?.id ?? null, note: null },
        }),
    )();
  }

  /** A guest typed a wrong address, or somebody else reads a receipt that is not theirs. */
  async function wrongAddress(p: Person): Promise<void> {
    const paid = await db
      .selectFrom("checkout as c")
      .innerJoin("orders as o", "o.checkout_id", "c.id")
      .innerJoin("customer as k", "k.id", "c.customer_id")
      .select(["c.id", "o.number"])
      .where("k.email", "=", p.email)
      .where("c.user_id", "is", null)
      .where("c.status", "=", "paid")
      .orderBy("c.paid_at", "desc")
      .limit(1)
      .executeTakeFirst();
    if (!paid) return;
    if (dice.chance(0.6)) {
      await ask(p.browser, receiptAgain, {
        params: { id: paid.id },
        body: { email: dice.chance(0.5) ? `typed.${p.email}` : null },
      });
      return;
    }
    const token = await linkIn(p.email, "receipt", "receipt");
    if (token && isFine(await ask(stage.browser(), notMyOrder, { params: { token } })))
      note("  a receipt that was for somebody else");
  }

  // ---- A shop ---------------------------------------------------------------------------------------------------------

  const wentOut = new Map<string, { readonly email: string; readonly w: AtWork }>();
  async function shelf(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    const list = await ask(w.browser, listShopCoffees, { params });
    if (!isFine(list)) return;
    const { coffees, days } = list.body;
    const one = dice.one(coffees);
    const some = dice.some(coffees, 1 + dice.upTo(3)).map((c) => c.id);
    if (!one || some.length === 0) return;
    /** The page says first what would happen. */
    const change = async (change: ChangeOfMany) => {
      const look = await ask(w.browser, changeMany, { params, body: { ids: some, change, look: true } });
      if (isFine(look))
        await ask(w.browser, changeMany, { params, body: { ids: some, change, look: false } });
    };
    await dice.of<Todo>(
      () =>
        change({ what: "price", how: dice.of("add", "take_off"), cents: 50 + 50 * dice.upTo(4), grams: 340 }),
      () => change({ what: "days", days: dice.some(days, 1 + dice.upTo(days.length)).map((d) => d.id) }),
      () => change({ what: "on_sale", on: dice.chance(0.7) }),
      () =>
        ask(w.browser, addCoffee, {
          params,
          body: {
            name: `New ${dice.upTo(10_000)}`,
            taste: "bold_dark",
            cents: 1800 + 100 * dice.upTo(9),
            days: days.map((d) => d.id),
            publish: true,
          },
        }),
      () => ask(w.browser, deleteCoffee, { params: { ...params, id: one.id } }),
      async () => {
        const size = dice.one(one.sizes);
        if (size && one.sizes.length > 1)
          await ask(w.browser, deleteSize, { params: { ...params, id: one.id, size: size.id } });
      },
      () =>
        ask(w.browser, changeCoffee, {
          params: { ...params, id: one.id },
          body: { maxBags: dice.of(null, 4, 20), days: dice.some(days, 1).map((d) => d.id) },
        }),
      async () => {
        const about = {
          about: "just_roasted" as const,
          coffeeId: one.id,
          body: "It came out of the roaster well.",
        };
        const sent = await ask(w.browser, sendNews, { params, body: about });
        const page = isFine(sent) && dice.chance(0.3) ? await ask(w.browser, getNews, { params }) : null;
        const next = page && isFine(page) ? page.body.news.find((x) => x.waits) : null;
        if (next) await ask(w.browser, takeNewsBack, { params: { ...params, id: next.id } });
      },
      () => change({ what: "grinds", grinds: ["whole_bean", dice.of("drip" as const, "espresso" as const)] }),
      () =>
        ask(w.browser, setCoffeeState, {
          params: { ...params, id: one.id },
          body: {
            state: dice.of("season_over", "draft", "archived", "on_sale", "on_sale", "on_sale", "on_sale"),
          },
        }),
      async () => {
        const two = dice.some(
          coffees.filter((c) => c.kind === "coffee" && isOnPage(c.state)),
          2,
        );
        const items = two.flatMap((c) => {
          const grams = c.sizes[0]?.grams;
          return grams ? [{ coffee: c.id, grams }] : [];
        });
        if (items.length === 2)
          await ask(w.browser, saveSet, {
            params,
            body: { name: `Two of ours ${dice.upTo(1000)}`, items, cents: 3000, publish: true },
          });
      },
    )();
  }
  type ChangeOfMany = Parameters<typeof ask<typeof changeMany>>[2]["body"]["change"];

  async function week(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    const plan = await ask(w.browser, getRoastDays, { params });
    if (!isFine(plan)) return;
    const { days, openOn, coffees } = plan.body;
    const one = dice.one(days);
    if (days.length > 1 && one && dice.chance(0.5)) {
      await ask(w.browser, stopRoastDay, { params: { ...params, id: one.id } });
      return;
    }
    const weekday = dice.one(openOn);
    if (weekday === undefined) return;
    await ask(w.browser, saveRoastDay, {
      params,
      body: {
        weekday: (weekday + 6) % 7,
        everyWeeks: dice.of(1, 2),
        closesDaysBefore: 1,
        closesAt: 18 * 60,
        pickupDaysAfter: 1,
        pickupAt: 10 * 60,
        boxesDaysAfter: 0,
        maxBags: dice.of(20, 40),
        coffees: coffees.map((c) => c.id),
      },
    });
  }

  /** The owner tries the counter with an order that never counts. */
  async function tryIt(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    const placed = await ask(w.browser, placeTestOrder, { params });
    if (!isFine(placed)) return;
    const at = { params: { ...params, number: placed.body.number } };
    if (dice.chance(0.7)) await ask(w.browser, roastTestOrder, at);
    if (dice.chance(0.3)) await ask(w.browser, removeTestOrder, at);
  }

  async function team(w: AtWork, all: readonly AtWork[]): Promise<void> {
    const params = { shop: w.shop };
    const out = wentOut.get(w.shop);
    if (out) {
      if (!isFine(await ask(w.browser, invitePerson, { params, body: { email: out.email, role: "staff" } })))
        return;
      wentOut.delete(w.shop);
      await stage.settle();
      const link = await linkIn(out.email, "team_invite", "join");
      if (link) await ask(out.w.browser, acceptInvite, { params: { link }, body: {} });
      return;
    }
    const seen = await ask(w.browser, getTeam, { params });
    if (!isFine(seen)) return;
    const other = dice.one(seen.body.people.filter((x) => x.role !== "owner"));
    if (!other) return;
    if (dice.chance(0.6)) {
      await ask(w.browser, changePerson, {
        params: { ...params, person: other.id },
        body: { role: dice.of("manager", "staff") },
      });
      return;
    }
    const email = (
      await db.selectFrom("auth_user").select("email").where("id", "=", other.id).executeTakeFirst()
    )?.email;
    const them = all.find((x) => x.shop === w.shop && !x.isOwner && x.email === email);
    if (
      them &&
      email &&
      isFine(await ask(w.browser, removePerson, { params: { ...params, person: other.id } }))
    )
      wentOut.set(w.shop, { email, w: them });
  }

  /** The roastery is sold. The new owner signs, connects a bank, and goes on with everything that is open. */
  let sold: string | null = null;
  async function sell(w: AtWork): Promise<void> {
    if (sold) return;
    const params = { shop: w.shop };
    const email = `new.owner.of.${w.shop}@example.com`;
    if (!isFine(await ask(w.browser, handOverRoastery, { params, body: { email } }))) return;
    if (!isFine(await ask(w.browser, confirmHandOver, { params }))) return;
    sold = w.shop;
    await stage.settle();
    const link = await linkIn(email, "new_owner_invite", "join");
    const browser = await stage.browser().signIn((await stage.given.signedIn({ email })).person);
    if (!link || !isFine(await ask(browser, acceptInvite, { params: { link }, body: { name: "Lee Park" } })))
      return;
    note(`  ${w.shop} belongs to somebody else`);
    await keepsTeamPhone(browser);
    w.browser = browser;
    w.email = email;
    const a = await ask(browser, getAgreement, { params });
    if (isFine(a))
      await ask(browser, signAgreement, {
        params,
        body: {
          version: a.body.version,
          plan: a.body.offer.plan,
          name: "Lee Park",
          title: "Owner",
          agrees: true,
        },
      });
    if (isFine(await ask(browser, openBankForm, { params }))) await stage.given.shopBank({ shop: w.shop });
  }

  async function afterAStop(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    const seen = await ask(w.browser, listShopProblems, { params });
    const stop = isFine(seen) ? dice.one(seen.body.stops) : undefined;
    if (!stop) return;
    if (dice.chance(0.3)) await ask(w.browser, reopenBatch, { params: { ...params, id: stop.id } });
    else
      await ask(w.browser, tickStopStep, {
        params: { ...params, id: stop.id, step: dice.of("shelf", "own_website", "counter_sign") },
        body: { done: true, note: null },
      });
  }

  async function ownBags(w: AtWork): Promise<void> {
    const params = { shop: w.shop };
    const next = await ask(w.browser, getRoast, { params: { ...params, on: "next" } });
    const coffee = isFine(next) ? dice.one(next.body.coffees) : undefined;
    if (isFine(next) && coffee)
      await ask(w.browser, setExtra, {
        params: { ...params, id: next.body.id },
        body: { product: coffee.id, shelf: 340 * dice.upTo(6) },
      });
  }

  // ---- We -------------------------------------------------------------------------------------------------------------

  let off: "take_orders" | "take_payments" | "send_payouts" | "send_messages" | null = null;
  async function switches(): Promise<void> {
    if (off) {
      if (!dice.chance(0.6)) return;
      await ask(mike, flipSwitch, { params: { key: off }, body: { on: true, because: null } });
      off = null;
      return;
    }
    if (!dice.chance(0.05)) return;
    off = dice.of("take_orders", "take_payments", "send_payouts", "send_messages");
    await ask(mike, flipSwitch, {
      params: { key: off },
      body: { on: false, because: "We look at something." },
    });
  }

  async function rules(): Promise<void> {
    await dice.of<Todo>(
      async () => {
        const [rule, value] = dice.of(
          ["holdDays", 5 + dice.upTo(5)] as const,
          ["reportDays", 5 + dice.upTo(6)] as const,
          ["closedExtraDays", dice.upTo(4)] as const,
          ["parcelLateDays", 7 + dice.upTo(5)] as const,
          ["autoApproveCents", 1500 + 500 * dice.upTo(6)] as const,
          ["personFromReports", 2 + dice.upTo(3)] as const,
          ["batchFromReports", 2 + dice.upTo(3)] as const,
          ["answerHours", 2 + dice.upTo(5)] as const,
          ["shopAnswerHours", 12 + 12 * dice.upTo(4)] as const,
          ["bankDays", 1 + dice.upTo(4)] as const,
          ["readySaleDays", 5 + dice.upTo(8)] as const,
          ["wholesaleFirstBps", 500 + 100 * dice.upTo(6)] as const,
        );
        await ask(mike, setCityRule, { params: { slug: "chicago", rule }, body: { value } });
      },
      async () => {
        const seen = await ask(mike, getOurPoints, {});
        if (!isFine(seen)) return;
        if (seen.body.next) {
          await ask(mike, takeBackOurPoints, { body: { because: "We leave it as it is." } });
          return;
        }
        await ask(mike, setOurPoints, {
          body: {
            perDollar: 1 + dice.upTo(2),
            forADollar: dice.of(50 as const, 25 as const, 20 as const),
            months: dice.of(6, 12, 18),
            alsoWithoutFee: dice.chance(0.3),
            alsoWithDiscount: dice.chance(0.7),
            forAFriend: 50 * dice.upTo(4),
            from: null,
          },
        });
      },
      async () => {
        const seen = await ask(mike, getOurFees, {});
        const plan = isFine(seen) ? dice.one(seen.body.plans) : undefined;
        if (!plan) return;
        const { family, name, first, repeat, own } = plan;
        if (plan.coming) {
          await ask(mike, takeFeeBack, { params: { family }, body: { because: "Not this year." } });
          return;
        }
        const by = dice.of(-100, 100);
        await ask(mike, changeFeePlan, {
          params: { family },
          body: {
            name,
            rates: { first: Math.max(0, first + by), repeat: Math.max(0, repeat + by), own },
            from: null,
          },
        });
      },
      () =>
        ask(mike, lookedUpTown, {
          body: {
            region: "IL",
            town: "Chicago",
            groceries: dice.of(125, 150, 225),
            general: dice.of(1025, 1050),
            from: day(1),
            source: "https://tax.illinois.gov/rates",
          },
        }),
      () => {
        const params = { city: "chicago", day: day(-dice.upTo(3)) };
        return dice.chance(0.7)
          ? ask(mike, excuseDay, { params, body: { why: "storm", because: "Snow, and no mail." } })
          : ask(mike, countDayAgain, { params });
      },
    )();
  }

  /** The same person with two emails. Afterwards one of them is not in the crowd anymore. */
  async function twoBecomeOne(): Promise<void> {
    const [one, two] = dice.some(
      people.filter((x) => !x.isGuest),
      2,
    );
    if (!one || !two) return;
    const id = await idOf(one.email);
    if (!id) return;
    const joined = await ask(mike, joinCustomers, {
      params: { id },
      body: { email: two.email, because: "The same person, two emails" },
    });
    if (!isFine(joined)) return;
    note("  two accounts are one");
    for (const n of two.numbers) one.numbers.add(n);
    for (const c of two.unsure) one.unsure.add(c);
    formerly.add(two.email);
    formerly.add(two.name);
    formerly.add(two.home.street);
    const at = people.indexOf(two);
    if (at >= 0) people.splice(at, 1);
  }

  async function points(): Promise<void> {
    const p = dice.one(people.filter((x) => !x.isGuest));
    const id = p && (await idOf(p.email));
    if (id)
      await ask(mike, changePoints, {
        params: { id },
        body: { points: dice.of(-50, 25, 100), because: "Sorry about the wait." },
      });
  }

  async function boxes(): Promise<void> {
    const seen = await ask(mike, listLostBoxes, {});
    const box = isFine(seen) ? dice.one(seen.body.boxes) : undefined;
    if (!box || box.answer) return;
    const params = { id: box.id };
    if (box.claimed)
      await ask(mike, boxClaimAnswered, {
        params,
        body: { paidCents: dice.chance(0.6) ? box.worthCents || null : null },
      });
    else await ask(mike, boxClaimSent, { params });
  }

  async function stops(): Promise<void> {
    const seen = await ask(mike, listOurProblems, { query: {} });
    if (!isFine(seen)) return;
    const stop = dice.one(seen.body.stops);
    const report = dice.one(seen.body.problems);
    if (stop && dice.chance(0.7)) {
      const params = { id: stop.id };
      await dice.of<Todo>(
        () => ask(mike, tellAboutStop, { params, body: { message: "Please do not drink this coffee." } }),
        () => ask(mike, reopenOurStop, { params, body: { because: "The lab found nothing." } }),
        () => ask(mike, noteCall, { params, body: { who: dice.of("shop", "authority") } }),
      )();
      return;
    }
    if (report && dice.chance(0.15))
      await ask(mike, stopForReport, {
        params: { id: report.id },
        body: { kind: dice.of("quality", "safety"), message: "Something may be in this roast." },
      });
  }

  return {
    async ofPerson(p: Person): Promise<void> {
      if (dice.chance(0.15)) await aroundAnOrder(p);
      if (p.isGuest) {
        if (dice.chance(0.05)) await wrongAddress(p);
        return;
      }
      if (dice.chance(0.04)) await anotherCard(p);
      if (dice.chance(0.06)) await anotherRhythm(p);
      if (dice.chance(0.015)) await anotherEmail(p);
    },
    async ofShop(w: AtWork, all: readonly AtWork[]): Promise<void> {
      if (dice.chance(0.05)) await afterAStop(w);
      if (dice.chance(0.05)) await ownBags(w);
      if (!w.isOwner) return;
      if (dice.chance(0.08)) await shelf(w);
      if (dice.chance(0.03)) await week(w);
      if (dice.chance(0.04)) await tryIt(w);
      if (dice.chance(0.04)) await team(w, all);
      if (dice.chance(0.008)) await sell(w);
    },
    async ofUs(): Promise<void> {
      await switches();
      if (dice.chance(0.1)) await rules();
      if (dice.chance(0.04)) await twoBecomeOne();
      if (dice.chance(0.08)) await points();
      if (dice.chance(0.2)) await boxes();
      if (dice.chance(0.1)) await stops();
    },
    /** Everything is on again, and whoever was taken off a team stays away. */
    async leave(): Promise<void> {
      if (off) await ask(mike, flipSwitch, { params: { key: off }, body: { on: true, because: null } });
      off = null;
    },
    formerly,
  };
}
export type Around = ReturnType<typeof makeAround>;
