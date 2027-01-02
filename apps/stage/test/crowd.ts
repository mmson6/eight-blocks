import {
  acceptDispute,
  agreeWithProblem,
  answerChoice,
  answerDispute,
  answerGift,
  answerShopQuestion,
  boxDamaged,
  cancelLabel,
  cancelOrder,
  cancelRoast,
  cannotMake,
  changeOrder,
  chooseAfterStop,
  closeOurStop,
  decideReport,
  disagreeWithProblem,
  type EndpointSpec,
  fromShelf,
  getCheckout,
  getOrder,
  getOurDay,
  getOurProblem,
  getPayment,
  getRegularOrder,
  getRoast,
  getShopOrder,
  handOver,
  type InputOf,
  keepGuestPhone,
  keepPhone,
  keepTeamPhone,
  keepTurn,
  listDisputes,
  listOurProblems,
  listRegularOrders,
  listShopOrders,
  listShopProblems,
  lookAgain,
  lookAtGift,
  lookAtHandRefund,
  lookAtProblem,
  markReady,
  markRoasted,
  moveRoast,
  openCardFields,
  ProblemKind,
  pauseRegular,
  pauseShop,
  pay,
  payPostage,
  printLabels,
  putDisputeOn,
  refundByHand,
  refundOtherWay,
  reportProblem,
  resumeRegular,
  resumeShop,
  setCoffeeState,
  setReadyBags,
  settleDisagreement,
  skipTurn,
  startCheckout,
  stopBatch,
  stopRegular,
  tellAboutStop,
  turnedUp,
  undoHandOver,
  undoRoasted,
} from "@eightblocks/contracts";
import { addDays, localTime, needsUs, placeOf, regularIsOn } from "@eightblocks/core";
import { makeAround } from "./around";
import { gatherCafes } from "./cafes";
import { makeCounterCrowd } from "./counter-crowd";
import { makeFate } from "./fate";
import type { Answer, Browser, StageForTest } from "./harness";

// Many people at once for `busy.test.ts`. Each of them looks at what the API offers and then takes any of it, also what nobody
// sensible would do. They throw dice, and the same number throws them the same way.

export function diceOf(seed: number) {
  let s = seed | 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const some = <T>(list: readonly T[], n: number): T[] => {
    const rest = [...list];
    const out: T[] = [];
    while (rest.length > 0 && out.length < n) out.push(...rest.splice(Math.floor(next() * rest.length), 1));
    return out;
  };
  return {
    chance: (p: number) => next() < p,
    upTo: (n: number) => Math.floor(next() * n),
    one: <T>(list: readonly T[]): T | undefined => list[Math.floor(next() * list.length)],
    /** From a list that is never empty. */
    of: <T>(...list: readonly [T, ...T[]]): T => list[Math.floor(next() * list.length)] as T,
    some,
  };
}

export interface Person {
  readonly name: string;
  email: string;
  readonly isGuest: boolean;
  readonly browser: Browser;
  readonly card: string;
  readonly home: { readonly street: string; readonly city: string; readonly postalCode: string };
  /** Orders that they have paid. */
  readonly numbers: Set<string>;
  /** Their bank asked them something, and they have not answered. */
  readonly unsure: Set<string>;
  begun: number;
}
export interface AtWork {
  /** Both change when the shop is sold. */
  email: string;
  browser: Browser;
  readonly shop: string;
  readonly isOwner: boolean;
}

/** Cards of the fake payment company that make trouble (core/testing/fake-payments.ts). */
const CLOSED_LATER = "card_4000000000005126";
const BANK_ASKS = "card_4000002500003155";

/**
 * Some answers are for a person who types a day by hand: the shop is closed then, a roast is on it already, or it was stopped. Two regular
 * orders of the same coffee are one, whatever was pressed: the page asks whether they want more of it instead ("goes_on_already").
 */
const MAY_HEAR: Readonly<Record<string, readonly string[]>> = {
  addExtraRoast: ["there_already", "day_off"],
  moveRoast: ["roasted"],
  // The app only offers hours with an open door. The crowd says "tomorrow at 11:00 am", whatever tomorrow is.
  sayNewTime: ["closed"],
  setReadyBags: ["stopped"],
  // Their account became part of another one, and this browser does not know it yet.
  startCheckout: ["email"],
  saveRoastDay: ["there_already"],
  // Our terms name this number. It cannot change before they do.
  setCityRule: ["terms"],
  // The card pays for a regular order. And nobody loses more points than they have.
  removeCard: ["regular"],
  changePoints: ["points"],
  // Other rates for this town begin on that day already.
  lookedUpTown: ["from"],
};

export async function gather(stage: StageForTest, seed: number, count: number) {
  const dice = diceOf(seed);
  const { db } = stage.world;
  const now = () => stage.outside.clock.now();
  /** Each call with its answer, to see that the crowd really got around. */
  const heard = new Map<string, number>();
  /** What should never happen. */
  const broke: string[] = [];
  const note = (word: string) => heard.set(word, (heard.get(word) ?? 0) + 1);

  const ask = async <const E extends EndpointSpec>(b: Browser, spec: E, input: InputOf<E>) => {
    const answer = await b.ask(spec, input);
    note(`${spec.id} ${answer.status}${answer.code ? ` ${answer.code}` : ""}`);
    // Whatever they press was offered by an answer of the API a moment ago. It may be too late for it, and never nonsense.
    const why = String(answer.details.why ?? answer.details.field);
    const isForThem = why === "goes_on_already" || MAY_HEAR[spec.id]?.includes(why);
    const isNonsense = answer.code === "invalid_request" && !isForThem;
    // The line to the payment company breaks now and then (`lineBreaks`), and we switch something off.
    const isBroken =
      answer.status >= 500 && answer.code !== "helper_silent" && answer.code !== "closed_for_a_moment";
    if (isBroken || isNonsense || answer.code === "passkey_needed")
      broke.push(
        `${spec.id} ${answer.status} ${JSON.stringify(answer.body)} to ${JSON.stringify(input).slice(0, 600)}`,
      );
    return answer;
  };
  const isFine = <T>(answer: Answer<T>): boolean => answer.status < 400;

  // ---- Who is there ---------------------------------------------------------------------------------------------------

  /** Another phone with our app on it, that lets us show notices. */
  let phones = 0;
  const phone = () => {
    const number = String(++phones).padStart(6, "0");
    const isApple = phones % 2 === 1;
    return {
      platform: isApple ? ("ios" as const) : ("android" as const),
      token: `phone-number-${number}`,
      liveToken: isApple ? `begins-on-phone-${number}` : null,
    };
  };
  const keepsTeamPhone = (b: Browser) => {
    const { platform, token } = phone();
    return ask(b, keepTeamPhone, {
      body: { platform, token, timeZone: "America/Chicago", hasWidget: dice.chance(0.5) },
    });
  };

  const people: Person[] = [];
  for (let n = 0; n < count; n++) {
    const name = `Quimby ${n}`;
    const isGuest = n % 4 === 3;
    const { email, browser } = isGuest
      ? { email: `guest${n}@example.com`, browser: stage.browser() }
      : await stage.customer(name);
    people.push({
      name,
      email,
      isGuest,
      browser,
      // One of them has a card that is closed when money should come back to it.
      card: n === 5 ? CLOSED_LATER : `card_4242${String(7_000_000_000 + n).padStart(12, "0")}`,
      home: { street: `${2700 + n} W Palmer St`, city: "Chicago", postalCode: "60647" },
      numbers: new Set(),
      unsure: new Set(),
      begun: 0,
    });
    // The others only read letters.
    if (!isGuest && n % 5 !== 4)
      await ask(browser, keepPhone, { body: { ...phone(), hasWidget: dice.chance(0.5) } });
  }
  const team: AtWork[] = [];
  for (const m of await db
    .selectFrom("roastery_member as m")
    .innerJoin("roastery as r", "r.id", "m.roastery_id")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .select(["r.slug", "u.email", "m.role"])
    .where("m.role", "in", ["owner", "manager", "staff"])
    .orderBy("u.email")
    .execute()) {
    const { person } = await stage.given.signedIn({ email: m.email });
    team.push({
      email: m.email,
      shop: m.slug,
      isOwner: m.role === "owner",
      browser: await stage.browser().signIn(person),
    });
  }
  for (const w of team) if (dice.chance(0.8)) await keepsTeamPhone(w.browser);
  const mike = await stage.us();
  const mikeId = (await stage.world.personBy("mike@eightblocks.example"))?.id ?? "";
  /** After twelve hours our own pages ask for it again. */
  const showPasskey = () => stage.world.showedPasskey(mikeId);
  const onSale = () =>
    db
      .selectFrom("product_variant as v")
      .innerJoin("product as p", "p.id", "v.product_id")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["v.id", "v.ready_quantity", "v.grinds", "r.id as shopId", "r.slug as shop"])
      .select(["p.id as product", "p.kind"])
      .where("p.status", "=", "published")
      .orderBy("v.id")
      .execute();
  const menu = await onSale();

  // ---- A customer -----------------------------------------------------------------------------------------------------

  async function buy(p: Person): Promise<void> {
    // Without an account a browser remembers its last sixteen payments (`MOST_KEPT` in routes/buying.ts).
    if (p.isGuest && ++p.begun > 16) return;
    const isGift = dice.chance(0.1);
    const isRegular = !isGift && !p.isGuest && dice.chance(0.15);
    const wanted = dice.some(menu, isGift || isRegular ? 1 : 1 + dice.upTo(3));
    const lines = wanted.map((v) => ({
      variantId: v.id,
      grind: (dice.one(v.grinds) ?? "whole_bean") as "whole_bean",
      quantity: 1 + dice.upTo(3),
      from:
        !isGift && !isRegular && v.ready_quantity > 0 && dice.chance(0.5)
          ? ("shelf" as const)
          : ("roast" as const),
      saw: null,
    }));
    const shops = [...new Set(wanted.map((v) => v.shopId))].map((roasteryId) => ({
      roasteryId,
      get: isGift || dice.chance(0.4) ? ("shipping" as const) : ("pickup" as const),
      trips: dice.of("one" as const, "two" as const),
    }));
    if (isRegular) await ask(p.browser, openCardFields, { query: {} });
    const asksFriend = isGift && dice.chance(0.6);
    const started = await ask(p.browser, startCheckout, {
      body: {
        lines,
        shops,
        email: p.isGuest ? p.email : null,
        name: p.name,
        address:
          shops.some((s) => s.get === "shipping") && !asksFriend
            ? {
                recipient: isGift ? "Rosa Lind" : p.name,
                region: "IL",
                ...p.home,
                overruled: true,
                keep: true,
              }
            : null,
        usePoints: dice.chance(0.4),
        everyWeeks: isRegular ? dice.of(1 as const, 2 as const, 4 as const) : null,
        gift: isGift
          ? { to: "Rosa Lind", note: "For you", askEmail: asksFriend ? "rosa@example.com" : null }
          : null,
      },
    });
    if (!isFine(started)) return;
    const params = { id: started.body.checkoutId };
    let totalCents = started.body.bag.totalCents;
    for (let tries = 1; tries <= 3; tries++) {
      const press = (cardToken: string) => ask(p.browser, pay, { params, body: { cardToken, totalCents } });
      const cards = [dice.chance(0.15) ? BANK_ASKS : p.card];
      // Somebody presses twice, because nothing seems to happen, or in another window with another card.
      if (dice.chance(0.25)) cards.push(dice.of(p.card, BANK_ASKS, "card_4000000000009995"));
      const answers = await Promise.all(cards.map(press));
      for (const a of answers) if (isFine(a)) note(`  the payment is ${a.body.status}`);
      const changed = answers.map((a) => a.body).find((b) => "status" in b && b.status === "changed");
      if (!changed || !("bag" in changed)) break;
      totalCents = changed.bag.totalCents;
    }
    const after = await ask(p.browser, getCheckout, { params });
    if (!isFine(after)) return;
    if (after.body.state.is !== "paid") {
      p.unsure.add(params.id);
      return;
    }
    for (const o of after.body.orders) p.numbers.add(o.number);
    if (p.isGuest && dice.chance(0.5)) await ask(p.browser, keepGuestPhone, { params, body: phone() });
  }

  /** They answered their bank, or the line broke. What became of it? */
  async function lookAgainAtPayments(p: Person): Promise<void> {
    for (const id of [...p.unsure]) {
      const seen = await ask(p.browser, getCheckout, { params: { id } });
      if (!isFine(seen)) {
        p.unsure.delete(id);
        continue;
      }
      if (["open", "paying"].includes(seen.body.state.is)) {
        // Another card, while the window of their bank is still open somewhere.
        if (dice.chance(0.3))
          await ask(p.browser, pay, {
            params: { id },
            body: { cardToken: p.card, totalCents: seen.body.totalCents },
          });
        continue;
      }
      p.unsure.delete(id);
      if (seen.body.state.is === "paid") for (const o of seen.body.orders) p.numbers.add(o.number);
    }
  }

  /** Something that is possible with an order of theirs right now. */
  async function goOn(p: Person): Promise<void> {
    const number = dice.one([...p.numbers]);
    if (!number) return;
    const seen = await ask(p.browser, getOrder, { params: { number } });
    if (!isFine(seen)) {
      // We have made one of two accounts in this very moment. Whoever sat at the other one is signed out, and what they had is with the first.
      if ([401, 404].includes(seen.status) && !p.isGuest && !(await stage.world.personBy(p.email))) return;
      broke.push(`${p.name} cannot see ${number}: ${seen.status}`);
      return;
    }
    const o = seen.body;
    for (const n of o.newBags) p.numbers.add(n.number);
    const params = { number };
    const address = { recipient: p.name, region: "IL", ...p.home, overruled: true };
    if (o.choice && dice.chance(0.7)) {
      const option = dice.one(o.choice.options);
      // Their address was wrong, so the second box costs them postage.
      const costs = option === "ship" && o.choice.kind !== "shop_closed" && o.choice.fault !== "carrier";
      if (costs && o.shipInstead)
        await ask(p.browser, payPostage, {
          params,
          body: { address, cardToken: p.card, totalCents: o.shipInstead.cents },
        });
      else if (option && !costs)
        await ask(p.browser, answerChoice, {
          params,
          body: { option, ...(option === "ship" ? { address } : {}) },
        });
      return;
    }
    const stop = o.stops.find((s) => s.choice === null);
    if (stop && dice.chance(0.7)) {
      await ask(p.browser, chooseAfterStop, {
        params: { number, id: stop.id },
        body: { option: dice.of("new_bag" as const, "refund" as const) },
      });
      return;
    }
    const report = dice.one(o.problems);
    if (report && dice.chance(0.2)) {
      const at = { params: { number, id: report.id } };
      if (report.state.is === "said_no")
        await ask(p.browser, lookAgain, {
          ...at,
          body: { note: "Please look at it once more.", photos: [] },
        });
      else await ask(p.browser, turnedUp, at);
      return;
    }
    const item = dice.one(o.items);
    const can: (() => Promise<unknown>)[] = [];
    if (o.allowed.includes("change") && item)
      can.push(() =>
        ask(p.browser, changeOrder, {
          params,
          body: { grinds: { [item.id]: (dice.one(item.grinds) ?? "whole_bean") as "whole_bean" } },
        }),
      );
    if (o.allowed.includes("change") && o.get === "shipping" && !o.gift)
      can.push(() => ask(p.browser, changeOrder, { params, body: { get: "pickup" } }));
    if (o.allowed.includes("cancel") && dice.chance(0.4))
      can.push(() => ask(p.browser, cancelOrder, { params }));
    const { shipInstead } = o;
    if (shipInstead && dice.chance(0.6))
      can.push(() =>
        ask(p.browser, payPostage, {
          params,
          body: { address, cardToken: p.card, totalCents: shipInstead.cents },
        }),
      );
    if (item && dice.chance(0.5)) {
      for (const kind of dice.some(ProblemKind.options, 6)) {
        const page = await ask(p.browser, lookAtProblem, { params, query: { kind, item: item.id } });
        if (!isFine(page) || !page.body.possible) continue;
        can.push(() =>
          ask(p.browser, reportProblem, {
            params,
            body: {
              kind,
              item: item.id,
              bags: 1 + dice.upTo(item.quantity),
              wants: dice.of("new_bag" as const, "refund" as const),
              note: "It is not as it should be.",
              // The questions that a page asks before it sends this kind.
              answers: {
                off: dice.of("too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"),
                ...(dice.chance(0.6) ? { tip: "tried" } : {}),
                looked: "yes",
              },
              photos: [],
              phone: "+13125550123",
            },
          }),
        );
        break;
      }
    }
    await dice.one(can)?.();
  }

  async function changeRegularOnes(p: Person): Promise<void> {
    if (p.isGuest) return;
    const mine = await ask(p.browser, listRegularOrders, {});
    const one = isFine(mine) ? dice.one(mine.body.regular) : undefined;
    if (!one) return;
    const params = { id: one.id };
    const page = await ask(p.browser, getRegularOrder, { params });
    const turn = isFine(page) ? dice.one(page.body.turns) : undefined;
    await dice.of<() => Promise<unknown>>(
      async () =>
        turn &&
        ask(p.browser, turn.state.is === "skipped" ? keepTurn : skipTurn, {
          params: { ...params, day: turn.day },
        }),
      async () =>
        !regularIsOn(one.state)
          ? ask(p.browser, resumeRegular, { params })
          : ask(p.browser, pauseRegular, { params, body: { weeks: dice.of(4 as const, 8 as const, null) } }),
      async () => dice.chance(0.2) && ask(p.browser, stopRegular, { params }),
    )();
  }

  /** Rosa finds the letters about her gifts. */
  async function rosaReads(): Promise<void> {
    const letters = stage.outside.mailbox.sent.filter((m) => m.to === "rosa@example.com");
    const letter = dice.one(letters);
    const token = /\/gift\/([\w.~%-]{10,})/.exec(letter?.text ?? "")?.[1];
    if (!token) return;
    const params = { token: decodeURIComponent(token) };
    const seen = await ask(stage.browser(), lookAtGift, { params });
    await ask(stage.browser(), answerGift, {
      params,
      body: {
        name: "Rosa Lind",
        address: {
          recipient: "Rosa Lind",
          street: "4200 N Lincoln Ave",
          city: "Chicago",
          region: "IL",
          postalCode: "60618",
          overruled: true,
        },
        grind: ((isFine(seen) && dice.one(seen.body.coffee.grinds)) || "whole_bean") as "whole_bean",
      },
    });
  }

  // ---- A shop ---------------------------------------------------------------------------------------------------------

  async function atTheRoaster(w: AtWork): Promise<void> {
    const { shop, browser } = w;
    const plan = await ask(browser, getRoast, { params: { shop, on: "next" } });
    if (!isFine(plan)) return;
    const roast = plan.body;
    const params = { shop, id: roast.id };
    if (roast.undoUntil && dice.chance(0.15)) {
      await ask(browser, undoRoasted, { params });
      return;
    }
    if (new Date(`${roast.on}T11:00:00Z`) <= now()) {
      const all = roast.coffees.map((c) => c.id);
      const isPart = all.length > 1 && dice.chance(0.25);
      await ask(browser, markRoasted, {
        params,
        body: isPart
          ? {
              products: dice.some(all, 1 + dice.upTo(all.length - 1)),
              others: { to: dice.of("later_today" as const, "next_roast" as const), reason: "bad_batch" },
            }
          : { products: null },
      });
      return;
    }
    if (!w.isOwner || !dice.chance(0.1)) return;
    if (dice.chance(0.25)) await ask(browser, cancelRoast, { params, body: { reason: "illness" } });
    else {
      const on = new Date(new Date(`${roast.on}T12:00:00Z`).getTime() + (1 + dice.upTo(3)) * 86_400_000);
      await ask(browser, moveRoast, {
        params,
        body: { on: on.toISOString().slice(0, 10), reason: "repair" },
      });
    }
  }

  async function atTheShelf(w: AtWork): Promise<void> {
    const { shop, browser } = w;
    const list = await ask(browser, listShopOrders, {
      params: { shop },
      query: {
        show: dice.of(
          "open" as const,
          "open" as const,
          "today" as const,
          "waiting" as const,
          "to_ship" as const,
        ),
      },
    });
    if (!isFine(list)) return;
    const { orders } = list.body;
    const roasted = orders
      .filter((l) => l.get === "pickup" && placeOf(l.state).is === "roasted")
      .map((l) => l.number);
    if (roasted.length > 1 && dice.chance(0.5)) {
      await ask(browser, markReady, { params: { shop }, body: { numbers: roasted } });
      return;
    }
    for (const { number } of dice.some(orders, 5)) {
      const params = { shop, number };
      const page = await ask(browser, getShopOrder, { params });
      if (!isFine(page)) continue;
      if (page.body.can.includes("box_damaged") && dice.chance(0.3)) {
        await ask(browser, boxDamaged, { params });
        continue;
      }
      const boxesOf = { params: { shop }, body: { boxes: [{ number }] } };
      const step = dice.one(page.body.can);
      if (step === "mark_ready")
        await ask(browser, markReady, { params: { shop }, body: { numbers: [number] } });
      if (step === "hand_over") await ask(browser, handOver, { params, body: { proof: "name" } });
      if (step === "from_shelf") await ask(browser, fromShelf, { params });
      if (step === "print_label") await ask(browser, printLabels, boxesOf);
      if (step === "undo_hand_over" && dice.chance(0.2)) await ask(browser, undoHandOver, { params });
      if (step === "cancel_label" && dice.chance(0.2)) await ask(browser, cancelLabel, { params });
      if (step === "cannot_make" && dice.chance(0.1))
        await ask(browser, cannotMake, { params, body: { reason: "green_late" } });
    }
  }

  async function atTheDesk(w: AtWork): Promise<void> {
    const { shop, browser } = w;
    const seen = await ask(browser, listShopProblems, { params: { shop } });
    if (!isFine(seen)) return;
    const question = seen.body.questions[0];
    if (question) {
      await ask(browser, answerShopQuestion, {
        params: { shop, id: question.id },
        body: { answer: dice.of("mixed_up" as const, "still_here" as const, "was_here" as const) },
      });
      return;
    }
    const problem = dice.one(seen.body.problems.filter((x) => x.place === "eightblocks"));
    if (!problem) return;
    const params = { shop, id: problem.id };
    if (dice.chance(0.5)) await ask(browser, agreeWithProblem, { params });
    else
      await ask(browser, disagreeWithProblem, {
        params,
        body: { note: "It was fine when it left.", photos: [] },
      });
  }

  /** What happens in a shop once in a while. */
  async function rarely(w: AtWork): Promise<void> {
    const { shop, browser } = w;
    const coffee = dice.one(menu.filter((v) => v.shop === shop && v.kind === "coffee"));
    if (!coffee) return;
    const today = localTime(now(), "America/Chicago").day;
    await dice.of<() => Promise<unknown>>(
      () =>
        ask(browser, setReadyBags, {
          params: { shop },
          body: { size: coffee.id, bags: dice.upTo(6), roastedOn: today },
        }),
      () =>
        ask(browser, setCoffeeState, {
          params: { shop, id: coffee.product },
          body: { state: dice.of("sold_out" as const, "on_sale" as const, "on_sale" as const) },
        }),
      async () => {
        if (!w.isOwner) return;
        await ask(browser, pauseShop, { params: { shop }, body: { until: "tomorrow" } });
        if (dice.chance(0.7)) await ask(browser, resumeShop, { params: { shop } });
      },
      async () => {
        const bag = await db
          .selectFrom("order_item as i")
          .innerJoin("orders as o", "o.id", "i.order_id")
          .innerJoin("roastery as r", "r.id", "o.roastery_id")
          .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
          .select(["v.product_id", "i.roasted_on"])
          .where("r.slug", "=", shop)
          .where("i.roasted_on", "is not", null)
          .orderBy("i.roasted_on", "desc")
          .limit(1)
          .executeTakeFirst();
        if (bag?.roasted_on && dice.chance(0.5))
          await ask(browser, stopBatch, {
            params: { shop },
            body: {
              product: bag.product_id,
              roastedOn: bag.roasted_on,
              kind: dice.of("quality" as const, "safety" as const),
              message: "This roast tastes of smoke. Please do not drink it.",
            },
          });
      },
    )();
  }

  async function work(w: AtWork): Promise<void> {
    await atTheRoaster(w);
    await atTheShelf(w);
    if (dice.chance(0.4)) await atTheDesk(w);
    if (dice.chance(0.08)) await rarely(w);
  }

  // ---- The mail, the banks, and we ---------------------------------------------------------------------------------------

  /**
   * `all`: nobody waits anymore, every box gets somewhere. Before that the mail is as untidy as the real one: it says things twice, some news
   * never reach us, a box goes with a label that was called off, and it weighs and measures.
   */
  async function mail(all: boolean): Promise<void> {
    const boxes = await db
      .selectFrom("shipment as s")
      .innerJoin("orders as o", "o.id", "s.order_id")
      .select(["o.number", "s.status", "o.arrives_until as until"])
      .where("s.status", "in", [
        "label",
        "in_transit",
        "late",
        "returning",
        ...(all ? [] : (["cancelled"] as const)),
      ])
      .where("s.tracking_number", "is not", null)
      .orderBy("s.created_at")
      .execute();
    for (const b of all ? boxes : dice.some(boxes, 8)) {
      const calledOff = b.status === "cancelled";
      if (calledOff && dice.chance(0.9)) continue;
      // Some never get back to the shop, and nobody ever hears of them again.
      if (b.status === "returning" && Number(/\d+/.exec(b.number)?.[0]) % 4 === 0) continue;
      const what =
        b.status === "label" || calledOff
          ? "scanned"
          : b.status === "returning"
            ? dice.of("returned", "returned", ...(all ? [] : ["returning" as const, "moving" as const]))
            : dice.of(
                "delivered",
                "delivered",
                "delivered",
                "delivered",
                "late",
                "returning",
                // It is back, and nobody had told us that it goes back.
                ...(dice.chance(0.3) ? ["returned" as const] : []),
              );
      const silently = !all && dice.chance(0.15);
      note(
        `the mail: ${what}${calledOff ? ", with a label that was called off" : ""}${silently ? ", unheard" : ""}`,
      );
      const wrong = (e: unknown) => {
        // "no result": the shop has cancelled this label in the same moment.
        if (!String(e).includes("no result")) broke.push(`box ${b.number}: ${String(e)}`);
      };
      await stage.given
        .box({
          number: b.number,
          what,
          silently,
          calledOff,
          ...(what === "late" && b.until ? { expectedOn: addDays(b.until, 1 + dice.upTo(3)) } : {}),
          ...(what === "returned" ? { note: "Delivered, To Original Sender" } : {}),
        })
        .catch(wrong);
      if (what === "scanned" || dice.chance(0.8)) continue;
      const more = dice.of(90, 160, 160, 0, -40);
      note(`the mail measures a box: ${more > 0 ? "more" : more < 0 ? "less" : "right after all"}`);
      await stage.given.measured({ number: b.number, more, grams: 600 }).catch(wrong);
    }
  }

  /** What we asked for has happened, and its answer gets lost on the way to us. */
  function answersGetLost(): void {
    const { labels, mailbox } = stage.outside;
    if (dice.chance(0.2)) labels.loseNextAnswer = true;
    if (dice.chance(0.2)) mailbox.loseNextAnswer = true;
  }

  /** A phone rings until one of us has called and written to everybody. So no roast stays stopped without a word. */
  async function everyStop(): Promise<void> {
    const seen = await ask(mike, listOurProblems, { query: {} });
    if (!isFine(seen)) return;
    for (const stop of seen.body.stops.filter((s) => !s.isTold))
      await ask(mike, tellAboutStop, {
        params: { id: stop.id },
        body: { message: "Please do not drink this coffee." },
      });
  }

  async function us(): Promise<void> {
    await showPasskey();
    const seen = await ask(mike, listOurProblems, { query: {} });
    if (!isFine(seen)) return;
    for (const p of dice.some(seen.body.problems, 6)) {
      const params = { id: p.id };
      if (p.state.is === "disagreed")
        await ask(mike, settleDisagreement, {
          params,
          body: { shopWasRight: dice.chance(0.5), text: "We have read both sides." },
        });
      if (needsUs(p.state)) {
        const page = await ask(mike, getOurProblem, { params });
        if (!isFine(page)) continue;
        const { could } = page.body;
        await ask(mike, decideReport, {
          params,
          body: {
            // Once the money is back only an answer is left.
            does:
              could.givenCents > 0
                ? "answered"
                : dice.of(
                    could.newBag ? ("new_bag" as const) : ("no" as const),
                    could.refundCents === null ? ("answered" as const) : ("refund" as const),
                    "no" as const,
                  ),
            pays: dice.of("roastery" as const, "platform" as const),
            answer: "We looked at it.",
          },
        });
      }
    }
    const stop = dice.one(seen.body.stops);
    if (stop && dice.chance(0.2))
      await ask(mike, closeOurStop, {
        params: { id: stop.id },
        body: { cause: "The bags were sealed wet." },
      });

    await disputes();

    // A card is closed, so somebody of us writes a check.
    const day = await ask(mike, getOurDay, {});
    if (isFine(day))
      for (const need of day.body.needs.filter((n) => n.kind === "refund_back")) {
        const page = await ask(mike, getPayment, { params: { number: need.ref } });
        if (!isFine(page)) continue;
        for (const r of page.body.cameBack)
          await ask(mike, refundOtherWay, {
            params: { id: r.id },
            body: { how: "Check 1042, mailed today" },
          });
      }

    // Somebody writes to us, and we give money back by hand.
    const number = dice.one([...(dice.one(people)?.numbers ?? [])]);
    if (number && dice.chance(0.15)) {
      const params = { number };
      const why = dice.of("shop_mistake" as const, "carrier" as const, "taste" as const, "other" as const);
      const look = await ask(mike, lookAtHandRefund, { params, body: { why } });
      if (isFine(look) && look.body.amountCents > 0)
        await ask(mike, refundByHand, {
          params,
          body: { why, amountCents: look.body.amountCents, note: "Sorry." },
        });
    }
  }

  async function disputes(): Promise<void> {
    const banks = await ask(mike, listDisputes, {});
    if (!isFine(banks)) return;
    for (const d of banks.body.disputes) {
      const params = { id: d.id };
      if (d.state.is === "open" && dice.chance(0.5))
        await (dice.chance(0.5)
          ? ask(mike, acceptDispute, { params })
          : ask(mike, answerDispute, {
              params,
              body: { text: "The coffee was handed over at the counter." },
            }));
      const order = d.orders[0];
      if ("carriedBy" in d.state && d.state.carriedBy === null && order)
        await ask(mike, putDisputeOn, {
          params,
          body: dice.chance(0.5)
            ? { on: "platform" }
            : { on: "roastery", order: order.number, because: "The wrong coffee." },
        });
    }
  }

  /** The line to the payment company breaks for a moment. Whoever is paying then hears nothing, and neither do we. */
  async function lineBreaks(): Promise<void> {
    if (!dice.chance(0.15)) return;
    const { payments } = stage.outside;
    await new Promise((done) => setTimeout(done, dice.upTo(200)));
    payments.breaks = true;
    await new Promise((done) => setTimeout(done, 5 + dice.upTo(30)));
    payments.breaks = false;
  }

  const asked = new Set<string>();
  async function goesToTheBank(): Promise<void> {
    if (!dice.chance(0.12)) return;
    const paid = await db
      .selectFrom("checkout")
      .select("stripe_payment_intent_id as id")
      .where("status", "=", "paid")
      .where("stripe_payment_intent_id", "is not", null)
      .execute();
    const id = dice.one(paid)?.id;
    if (!id || asked.has(id)) return;
    asked.add(id);
    note("a customer goes to the bank");
    stage.outside.payments.disputed(id);
  }

  async function banks(): Promise<void> {
    const { payments } = stage.outside;
    for (const id of payments.waiting())
      if (dice.chance(0.4))
        payments.finish(id, dice.of("paid" as const, "paid" as const, "declined" as const));
    for (const d of await db.selectFrom("bank_dispute").selectAll().where("status", "=", "sent").execute()) {
      if (!dice.chance(0.3)) continue;
      const how = dice.of("won" as const, "lost" as const);
      note(`the bank: ${how}`);
      payments.bankDecides(d.stripe_dispute_id, how);
    }
  }

  /** Every bank says what it thinks, we say who carries it, and nobody goes to one anymore. */
  async function lastWordOfTheBanks(): Promise<void> {
    // An answer of ours can still wait, because the line was broken.
    await stage.given.clock({ minutes: 60 });
    const open = await db
      .selectFrom("bank_dispute")
      .selectAll()
      .where("status", "in", ["open", "sent"])
      .execute();
    for (const d of open) {
      if (d.status === "open") await ask(mike, acceptDispute, { params: { id: d.id } });
      else stage.outside.payments.bankDecides(d.stripe_dispute_id, dice.of("won" as const, "lost" as const));
    }
    await stage.settle();
    await disputes();
  }

  const cafes = await gatherCafes(stage, { dice, ask, isFine, note });
  const counter = makeCounterCrowd(stage, { dice, ask, isFine, note });
  const around = makeAround(stage, { dice, ask, isFine, note, mike, people, keepsTeamPhone });
  const fate = makeFate(stage, {
    dice,
    ask,
    isFine,
    note,
    mike,
    join: (p) =>
      people.push({
        ...p,
        isGuest: false,
        card: `card_4242${String(8_000_000_000 + people.length).padStart(12, "0")}`,
        home: { street: `${3100 + people.length} W Palmer St`, city: "Chicago", postalCode: "60647" },
        numbers: new Set(),
        unsure: new Set(),
        begun: 0,
      }),
  });

  return {
    dice,
    isFine,
    note,
    people,
    team,
    mike,
    showPasskey,
    heard,
    broke,
    ask,
    /** Everybody does something in the same moment. */
    async round(): Promise<void> {
      stage.outside.payments.takesMs = dice.upTo(12);
      menu.splice(0, menu.length, ...(await onSale()));
      await Promise.all([
        ...cafes.buyers().map((goes) => goes()),
        ...people.map(async (p) => {
          await lookAgainAtPayments(p);
          await (dice.chance(0.4) ? buy(p) : goOn(p));
          await goOn(p);
          if (dice.chance(0.2)) await changeRegularOnes(p);
          await around.ofPerson(p);
          await counter.ofPerson(p);
          const isGone = await fate.ofPerson(p);
          if (isGone && people.includes(p)) people.splice(people.indexOf(p), 1);
        }),
        ...team.map(work),
        ...team.map((w) => cafes.roaster(w)),
        ...team.map((w) => fate.ofShop(w)),
        ...team.map((w) => around.ofShop(w, team)),
        ...team.map((w) => counter.ofShop(w)),
        fate.ofUs(people),
        around.ofUs(),
        lineBreaks(),
        answersGetLost(),
        rosaReads(),
        mail(false),
        us(),
        goesToTheBank(),
        banks(),
        stage.settle(),
      ]);
      await stage.settle();
    },
    gone: fate.gone,
    formerly: around.formerly,
    /** Nobody orders anymore, also not by itself. */
    async leave(): Promise<void> {
      for (const p of people.filter((x) => !x.isGuest)) {
        const mine = await ask(p.browser, listRegularOrders, {});
        if (isFine(mine))
          for (const { id } of mine.body.regular) await ask(p.browser, stopRegular, { params: { id } });
      }
      await cafes.leave();
      await around.leave();
    },
    /** Customers and shops are gone. What was promised to cafés still goes out, the mail brings what it has, and we answer. */
    lastWordOfTheBanks,
    async withoutThem(): Promise<void> {
      for (const w of team.filter((x) => x.isOwner)) await cafes.sendOut(w);
      await cafes.pay();
      await mail(true);
      await us();
      await everyStop();
      await banks();
    },
  };
}
export type Crowd = Awaited<ReturnType<typeof gather>>;
