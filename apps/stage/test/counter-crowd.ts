import {
  answerHere,
  askLater,
  atCounter,
  backForRoast,
  endFriendLink,
  friendSays,
  getOrder,
  getPulse,
  getRoast,
  getShopOrder,
  getToday,
  greenIsHere,
  hideName,
  listShopCoffees,
  listShopOrders,
  lookAtHere,
  lookAtOtherDay,
  makeFriendLink,
  nameForCounter,
  putBatchIn,
  removeOtherDay,
  roastEarly,
  sayGotIt,
  sayHere,
  sayNewTime,
  sendTaps,
  setOtherDay,
  setShopHabits,
  shelfIsRight,
  soldOutOnce,
  sortRoast,
  takeBatchOut,
  takeOffShelf,
  tickPacked,
  undoGotIt,
  type WaitingTap,
} from "@eightblocks/contracts";
import { addDays, atLocal, localTime } from "@eightblocks/core";
import type { AtWork, Crowd, Person } from "./crowd";
import type { StageForTest } from "./harness";

// What the two apps add to the crowd of `busy.test.ts`: somebody stands at the counter, a friend picks it up, a promise that changes, a day that is
// not like the others, a list that several hands share, and taps that arrive an hour late, twice, or on the wrong day.

const ZONE = "America/Chicago";
type Todo = () => Promise<unknown>;
type NewTap = WaitingTap extends infer T ? (T extends WaitingTap ? Omit<T, "id" | "ago"> : never) : never;

export function makeCounterCrowd(
  stage: StageForTest,
  { dice, ask, isFine, note }: Pick<Crowd, "dice" | "ask" | "isFine" | "note">,
) {
  const now = () => stage.outside.clock.now();
  const day = (in_ = 0) => addDays(localTime(now(), ZONE).day, in_);
  /** Links of friends that somebody still has, whether they lead anywhere or not. */
  const links: string[] = [];
  /** Taps that a device sends once more, because the answer was lost. */
  const sent: { readonly shop: string; readonly tap: WaitingTap }[] = [];
  let made = 0;

  // ---- A customer -----------------------------------------------------------------------------------------------------

  async function ofPerson(p: Person): Promise<void> {
    const number = dice.one([...p.numbers]);
    if (!number || dice.chance(0.4)) return;
    const params = { number };
    const seen = await ask(p.browser, getOrder, { params });
    if (!isFine(seen) || seen.body.get !== "pickup") return;
    const can = seen.body.allowed as readonly string[];
    const todo: Todo[] = [
      () => ask(p.browser, lookAtHere, { params }),
      () =>
        ask(p.browser, sayHere, {
          params,
          body: { what: dice.of("counter" as const, "not_found" as const) },
        }),
      () => ask(p.browser, sayHere, { params, body: { what: "counter" } }),
      async () => {
        const link = await ask(p.browser, makeFriendLink, { params, body: {} });
        if (isFine(link)) links.push(new URL(link.body.url).pathname.split("/").at(-1) ?? "");
      },
      () => ask(p.browser, endFriendLink, { params }),
      () => ask(p.browser, nameForCounter, { params, body: { name: dice.of("Quim", "Bea", "Zoe Lund") } }),
      () => ask(p.browser, undoGotIt, { params }),
    ];
    // Whoever has it, says so now and then. Too often would leave nothing for the shop to hand over.
    if (can.includes("say_got_it") && dice.chance(0.3)) todo.push(() => ask(p.browser, sayGotIt, { params }));
    await dice.one(todo)?.();
    const link = dice.one(links);
    if (link && dice.chance(0.2))
      await ask(stage.browser(), friendSays, {
        params: { token: link },
        body: { what: dice.of("counter" as const, "not_found" as const, "door" as const) },
      });
  }

  // ---- A shop ---------------------------------------------------------------------------------------------------------

  /** What a tablet has kept while it had no signal: some of it an hour old, some of it days. */
  async function fromTheBackRoom(w: AtWork): Promise<void> {
    const shop = { shop: w.shop };
    const plan = await ask(w.browser, getRoast, { params: { ...shop, on: "next" } });
    const list = await ask(w.browser, listShopOrders, {
      params: shop,
      query: { show: dice.of("waiting" as const, "today" as const, "open" as const) },
    });
    const number = isFine(list) ? dice.one(list.body.orders)?.number : undefined;
    const p = isFine(plan) ? plan.body : null;
    const product = p && dice.one(p.coffees.filter((c) => !c.isBlend))?.id;
    const bag = p && dice.one(p.bagsToPack);
    const wishes: NewTap[] = [];
    if (number) {
      wishes.push(
        { what: "hand_over", numbers: [number], proof: "name", code: null, idSeen: false },
        { what: "hand_over", numbers: [number], proof: "code", code: "0000", idSeen: false },
        { what: "undo_hand_over", number },
        { what: "ready", numbers: [number] },
        { what: "undo_ready", numbers: [number] },
        { what: "another_bag", number, item: null, because: "torn", fromReady: dice.chance(0.5) },
        { what: "still_here", number, because: dice.of("forgot" as const, "somebody_else" as const) },
      );
    }
    if (p && product) {
      const batch = { roast: p.id, product, number: 1 + dice.upTo(3) };
      wishes.push(
        { what: "roasted", roast: p.id, products: dice.chance(0.5) ? null : [product], on: day() },
        { what: "undo_roasted", roast: p.id },
        { what: "batch_in", ...batch, greenLb: dice.chance(0.5) ? 4.7 : null },
        { what: "batch_out", ...batch },
        { what: "weigh", ...batch, greenLb: 4.7, roastedLb: 4 - dice.upTo(2) / 2, because: null, note: null },
        { what: "sold_out", coffee: product, on: dice.chance(0.5) ? p.on : null },
        { what: "shelf_right" },
      );
    }
    if (bag)
      wishes.push({ what: "pack", bags: [{ item: bag.item, bag: bag.bag }], packed: dice.chance(0.8) });
    const taps = dice.some(wishes, 1 + dice.upTo(3)).map((t): WaitingTap => {
      made += 1;
      return {
        ...t,
        id: `7c9f7f0e-3f2a-4c56-9d0c-${String(made).padStart(12, "0")}`,
        ago: dice.of(0, 30, 600, 3_600, 6 * 3_600, 26 * 3_600, 80 * 3_600),
      } as WaitingTap;
    });
    // The answer was lost, and the same tap comes once more, maybe together with new ones.
    const again = dice.one(sent.filter((s) => s.shop === w.shop));
    const all = again && dice.chance(0.4) ? [...taps, again.tap] : taps;
    if (all.length === 0) return;
    const answer = await ask(w.browser, sendTaps, { params: shop, body: { taps: all } });
    if (!isFine(answer)) return;
    for (const t of answer.body.taps) {
      const tap = all.find((x) => x.id === t.id);
      note(`  tap ${tap?.what} ${t.state}${t.code ? ` ${t.code}` : ""}`);
      if (tap && t.state !== "again") sent.push({ shop: w.shop, tap });
    }
  }

  async function ofShop(w: AtWork): Promise<void> {
    const shop = { shop: w.shop };
    const pulse = await ask(w.browser, getPulse, { params: shop, body: { browser: { canRing: true } } });
    const here = isFine(pulse) ? dice.one(pulse.body.here) : undefined;
    const todo: Todo[] = [
      () => fromTheBackRoom(w),
      () => fromTheBackRoom(w),
      () => ask(w.browser, shelfIsRight, { params: shop }),
      () => ask(w.browser, setShopHabits, { params: shop, body: { mailComesAt: 13 * 60 } }),
      () =>
        ask(w.browser, greenIsHere, {
          params: shop,
          body: { purchase: null, lot: null, name: `Quimby lot ${made++}`, pounds: 66 },
        }),
    ];
    if (here)
      for (const answer of ["one_minute", "not_here", "here_it_is"] as const)
        todo.push(() => ask(w.browser, answerHere, { params: { ...shop, id: here.id }, body: { answer } }));

    const today = await ask(w.browser, getToday, { params: shop });
    if (isFine(today)) {
      const t = today.body;
      const gone = dice.one(t.offShelf);
      if (gone)
        todo.push(() =>
          ask(w.browser, takeOffShelf, {
            params: { ...shop, number: gone.number },
            body: { sellAgain: dice.chance(0.5) },
          }),
        );
      const late = t.late.find((l) => l.what === "ready");
      const asks = t.late.find((l) => l.what === "roast");
      // The shop needs longer. A door that is open is what the page offers.
      if (late?.roastOn)
        todo.push(() =>
          ask(w.browser, sayNewTime, {
            params: shop,
            body: {
              roastOn: late.roastOn,
              numbers: null,
              at: atLocal(day(1), 11 * 60, ZONE).toISOString(),
            },
          }),
        );
      if (asks?.roastOn)
        todo.push(() => ask(w.browser, askLater, { params: shop, body: { roastOn: asks.roastOn ?? day() } }));
    }
    const shelf = await ask(w.browser, listShopOrders, { params: shop, query: { show: "waiting" } });
    const waits = isFine(shelf) ? dice.one(shelf.body.orders) : undefined;
    if (waits && dice.chance(0.3)) {
      const params = { ...shop, number: waits.number };
      const page = await ask(w.browser, getShopOrder, { params });
      const item = isFine(page) ? (dice.one(page.body.lineItems)?.item ?? null) : null;
      todo.push(
        () =>
          ask(w.browser, atCounter, {
            params,
            body: { what: "another_bag", item, because: "wrong_grind", fromReady: dice.chance(0.5) },
          }),
        () => ask(w.browser, atCounter, { params, body: { what: "none_left", item, because: "not_found" } }),
        () => ask(w.browser, hideName, { params }),
      );
    }
    const plan = await ask(w.browser, getRoast, { params: { ...shop, on: "next" } });
    if (isFine(plan)) {
      const p = plan.body;
      const c = dice.one(p.coffees.filter((x) => !x.isBlend));
      todo.push(() =>
        ask(w.browser, sortRoast, {
          params: shop,
          body: { products: dice.some(p.coffees, p.coffees.length).map((x) => x.id) },
        }),
      );
      const bag = dice.one(p.bagsToPack);
      if (bag)
        todo.push(() =>
          ask(w.browser, tickPacked, {
            params: shop,
            body: { bags: [{ item: bag.item, bag: bag.bag }], packed: dice.chance(0.7) },
          }),
        );
      if (c) {
        const at = { ...shop, id: p.id };
        todo.push(
          () =>
            ask(w.browser, putBatchIn, {
              params: at,
              body: { product: c.id, number: 1 + dice.upTo(3), greenLb: 5 },
            }),
          () => ask(w.browser, takeBatchOut, { params: { ...at, product: c.id, batch: 1 + dice.upTo(3) } }),
        );
      }
      // One tap closes its orders, and the regular ones come along.
      if (w.isOwner && p.status === "open" && p.on === day(1) && dice.chance(0.3))
        todo.push(() => ask(w.browser, roastEarly, { params: { ...shop, id: p.id } }));
    }
    if (dice.chance(0.3)) {
      const coffees = await ask(w.browser, listShopCoffees, { params: shop });
      const c = isFine(coffees)
        ? dice.one(
            coffees.body.coffees.filter((x) => x.kind === "coffee" && x.saleState === "on_sale" && x.next),
          )
        : undefined;
      if (c) {
        const params = { ...shop, id: c.id };
        todo.push(() => ask(w.browser, c.without ? backForRoast : soldOutOnce, { params }));
      }
    }
    if (dice.chance(0.15)) {
      // Closed today, earlier tomorrow, or a side door. Never on a day of a roast: that asks first when the roast is instead.
      const on = day(dice.upTo(3));
      const params = { ...shop, day: on };
      const look = await ask(w.browser, lookAtOtherDay, { params });
      const usual = isFine(look) ? look.body.usual[0] : undefined;
      if (usual)
        todo.push(() =>
          ask(w.browser, setOtherDay, {
            params,
            body: dice.of(
              { isClosed: false, opens: null, closes: null, note: "Please use the side door." },
              { isClosed: false, opens: null, closes: usual.closes - 60, note: null },
              { isClosed: false, opens: usual.opens + 60, closes: null, note: null },
            ),
          }),
        );
      if (isFine(look) && look.body.now) todo.push(() => ask(w.browser, removeOtherDay, { params }));
    }
    for (const what of dice.some(todo, 2)) await what();
  }

  return { ofPerson, ofShop };
}
