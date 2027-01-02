import { createHash } from "node:crypto";
import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import { done, type WaitingTap } from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import { batchPage, cents, isDevice, type Member, NotFound, plainDate, Refused } from "@eightblocks/core";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso } from "../views";
import { atWork } from "./work";

// Lists that several people of a shop share, green coffee without a price, and taps that have waited on a device without a signal.

/** Pages of the website that belong to a person and not to a shop. The app opens them signed in as well. */
const OF_A_PERSON = /^\/(account|help)(?=[/?]|$)/;

type Outcome = c.AnswerOf<typeof c.sendTaps>["taps"][number];

/** A tap of this call, and what became of it. `not`: these orders had it before, because somebody else was faster. */
interface Played {
  readonly tap: WaitingTap;
  readonly said: Outcome;
  readonly not: readonly string[];
}
/** A wrong tap, and its "Undo". */
const takesBack = (undo: WaitingTap, step: WaitingTap): boolean =>
  (undo.what === "undo_roasted" && step.what === "roasted" && step.roast === undo.roast) ||
  (undo.what === "undo_ready" &&
    step.what === "ready" &&
    step.numbers.some((n) => undo.numbers.includes(n))) ||
  (undo.what === "undo_hand_over" && step.what === "hand_over" && step.numbers.includes(undo.number));

export function handRoutes(open: Open, app: App) {
  const { work } = app.pages;
  const { hands, numbersGreen: green } = app;
  const when = (ago: number | undefined) => (ago ? { ago } : {});

  open(c.tickPacked, async (call) => {
    const { bags, packed, ago } = call.body;
    const list = bags.map((b) => ({ itemId: b.item, bag: b.bag }));
    await hands.tick(atWork(call).member, list, packed, when(ago));
    return done;
  });
  open(c.sortRoast, async (call) => {
    await hands.sortRoast(atWork(call).member, call.body.products);
    return done;
  });
  open(c.notePrinted, async (call) => {
    await hands.printed(atWork(call).member, call.body.what);
    return done;
  });

  open(c.setShopHabits, async (call) => {
    const { mailComesAt, stickerWithAddress } = call.body;
    await hands.habits(atWork(call).member, {
      ...(mailComesAt === undefined ? {} : { mailComesAt }),
      ...(stickerWithAddress === undefined ? {} : { stickerWithAddress }),
    });
    return done;
  });

  open(c.shelfIsRight, async (call) => {
    await hands.counted(atWork(call).member);
    return done;
  });

  // ---- The roast log ----

  open(c.getBatch, async (call) => {
    const { at } = atWork(call);
    const b = await app.lookAtNumbers({ who: at.who, shopId: at.shopId }, (n) =>
      batchPage(n, call.params.id),
    );
    const { isToday, by, ...page } = b;
    const [people, names] = await Promise.all([work.whoGot(at, b.coffeeId, b.on), work.namesOf(at, [by])]);
    return {
      ...page,
      by: names.get(by) ?? null,
      people,
      mayWeighAgain: at.can.staff && (isToday || at.can.manager),
    };
  });
  open(c.changeBatch, async (call) => {
    const { at, member } = atWork(call);
    const { greenLb, roastedLb, because, note } = call.body;
    return green.changeBatch(
      member,
      call.params.id,
      {
        ...(greenLb === undefined ? {} : { greenLb }),
        ...(roastedLb === undefined ? {} : { roastedLb }),
        ...(because === undefined ? {} : { because }),
        ...(note === undefined ? {} : { note }),
      },
      { leads: at.can.manager },
    );
  });

  // ---- Coffees and green coffee ----

  open(c.soldOutOnce, (call) => hands.soldOutOnce(atWork(call).member, call.params.id));
  open(c.backForRoast, async (call) => {
    await hands.backForIt(atWork(call).member, call.params.id);
    return done;
  });
  open(c.getGreenHere, async (call) => {
    const g = await work.green(atWork(call).at);
    return {
      today: g.today,
      waits: g.waits.map(({ lotId, ...w }) => ({ ...w, lot: lotId })),
      lots: g.lots,
      arrivedToday: g.arrivedToday,
    };
  });
  open(c.greenIsHere, async (call) => {
    const { purchase, lot, name, pounds, ago } = call.body;
    await green.isHere(atWork(call).member, { purchaseId: purchase, lotId: lot, name, pounds }, when(ago));
    return done;
  });
  open(c.correctArrived, (call) => {
    const { pounds, centsPerLb, deliveryCents } = call.body;
    return green.correctArrived(atWork(call).member, call.params.id, {
      pounds,
      centsPerLb: cents(centsPerLb),
      delivery: cents(deliveryCents),
    });
  });

  // ---- Small things ----

  open(c.getShopCode, async (call) => {
    const { at } = atWork(call);
    const name = await work.code(at);
    const leads = at.can.manager;
    return {
      url: name && `${app.config.webUrl}${paths.shopCode(name)}?qr`,
      scans: leads && name ? (await app.pages.shopTools.links(at)).scans : null,
    };
  });
  open(c.makeWebLink, async (call) => {
    const { at, member } = atWork(call);
    if (!call.me) throw new Refused("sign_in");
    const { to, ours } = call.body;
    // A tablet of the shop has no account, and nobody signs in there to theirs.
    if (ours && (isDevice(call.me.userId) || !OF_A_PERSON.test(to))) throw new NotFound("page");
    const shop = await work.shopNow(at);
    const { token, until } = await app.webLinks.make({
      userId: member.userId,
      sessionId: call.me.sessionId,
      path: ours ? to : `${paths.shop(shop.slug)}${to === "/" ? "" : to}`,
      // On a tablet of the shop the page ends with "It is me".
      endsAt: isDevice(call.me.userId) ? await app.shopDevices.actsUntil(call.me.userId) : null,
    });
    return { url: `${app.config.webUrl}/v1/auth/open/${token}`, until: iso(until) };
  });

  open(c.sendToMe, async (call) => {
    const { member } = atWork(call);
    const device = call.me?.userId ?? "";
    // On their own phone everything opens right there. And without "It is me" nobody knows whose it is.
    if (!isDevice(device)) throw new NotFound("page");
    if (isDevice(member.userId)) throw new Refused("its_me_needed");
    await app.webLinks.sendTo(member, { ...call.body, deviceId: device });
    return done;
  });

  // ---- Taps that have waited ----

  /** It counts once, whoever else had handed over the same bag. Returns those. */
  async function handOver(
    m: Member,
    t: Extract<WaitingTap, { what: "hand_over" }>,
  ): Promise<readonly string[]> {
    const { proof, code, idSeen, ago } = t;
    return app.handOverMany(m, t.numbers, { proof, code, idSeen, at: null, unchecked: true, ago });
  }

  /**
   * "All of them are here", and one was cancelled in the meantime. The others count all the same. It is a "no" only if none of them does. Returns
   * those that do not.
   */
  async function each(
    numbers: readonly string[],
    does: (number: string) => Promise<void>,
  ): Promise<readonly string[]> {
    const no: string[] = [];
    for (const number of numbers)
      try {
        await does(number);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        no.push(number);
        if (no.length === numbers.length) throw error;
      }
    return no;
  }

  /** What each of the others does. A refusal is an answer, too: somebody else was faster. `step`: the one that an undo takes back, if it came with it. */
  async function play(
    m: Member,
    t: Exclude<WaitingTap, { what: "hand_over" | "ready" }>,
    step: Played | undefined,
  ): Promise<void> {
    const at = { ago: t.ago, withItsStep: step?.said.state === "done" };
    // Its step did nothing here. What stands there is from somebody else, so it stays.
    const isNotOurs = (number: string) => step?.not.includes(number) === true;
    if (step?.said.state === "no" || step?.said.state === "late") throw new Refused("too_late");
    switch (t.what) {
      case "undo_hand_over":
        if (isNotOurs(t.number)) throw new Refused("too_late");
        return app.undoHandOver(m, t.number, at);
      case "undo_ready":
        await each(t.numbers, (number) => {
          if (isNotOurs(number)) throw new Refused("too_late");
          return app.undoReady(m, number, at);
        });
        return;
      case "roasted":
        await app.roasted(m, t.roast, t.products, { on: plainDate(t.on), ...at });
        return;
      case "undo_roasted":
        return app.undoRoasted(m, t.roast, at);
      case "pack":
        return hands.tick(
          m,
          t.bags.map((b) => ({ itemId: b.item, bag: b.bag })),
          t.packed,
          at,
        );
      case "batch_in": {
        const batch = { roastId: t.roast, productId: t.product, number: t.number, greenLb: t.greenLb };
        return hands.putIn(m, batch, at);
      }
      case "batch_out":
        return hands.takeOut(m, { roastId: t.roast, productId: t.product, number: t.number });
      case "weigh": {
        const { greenLb, roastedLb, number, note, because } = t;
        if (t.roast) {
          const theirs = { roastId: t.roast, productId: t.product, number, greenLb, roastedLb };
          if (await hands.weighForCafe(m, theirs, at)) return;
        }
        const batch = { coffeeId: t.product, roastId: t.roast, number, greenLb, roastedLb, note };
        const { id } = await green.weigh(m, batch, at);
        if (because) await green.changeBatch(m, id, { because }, { leads: true });
        return;
      }
      case "another_bag":
      case "still_here": {
        const { number, id: _, ...said } = t;
        return app.atCounter(m, number, "item" in said ? { ...said, itemId: said.item } : said, at);
      }
      case "shelf_right":
        return hands.counted(m, at);
      case "ready_bags":
        await app.setReadyBags(m, {
          sizeId: t.size,
          bags: t.bags,
          saw: t.saw,
          roastedOn: plainDate(t.roastedOn),
        });
        return;
      case "count_green":
        return green.count(
          m,
          t.counts.map((x) => ({ lotId: x.lot, pounds: x.pounds })),
          at,
        );
      case "green_here":
        await green.isHere(m, { purchaseId: t.purchase, lotId: t.lot, name: t.name, pounds: t.pounds }, at);
        return;
      case "went_out":
        return app.wholesaleBills.wentOut(m, t.numbers, t.tracking || null, at);
      case "sold_out":
        if (t.on) await hands.soldOutOnce(m, t.coffee, plainDate(t.on));
        else await app.setCoffeeState(m, t.coffee, "sold_out");
        return;
    }
  }

  /** The same tap twice counts once, also when the answer was lost on its way back. */
  async function once(
    m: Member,
    shop: NonNullable<Entered["shop"]>,
    t: WaitingTap,
    step: Played | undefined,
  ): Promise<Played> {
    const now = app.clock.now();
    const say = (
      state: Outcome["state"],
      code: string | null = null,
      not: readonly string[] = [],
    ): Played => ({ tap: t, said: { id: t.id, state, code }, not });
    // Both wait, or the undo would come first and find nothing.
    if (step?.said.state === "again") return say("again");
    // This tablet was signed out. What was tapped before that still counts.
    if (shop.wasUntil && now.getTime() - t.ago * 1000 > shop.wasUntil.getTime())
      return say("no", "signed_out");
    const key = `tap:${shop.id}:${t.id}`;
    // `ago` is another one with each try, and only the phone itself sends `at`.
    const hash = createHash("sha256")
      .update(JSON.stringify({ ...t, ago: 0, at: undefined }))
      .digest("hex");
    // The tap belongs to the shop. On a tablet somebody else may have said "It is me" in between.
    const begun = await app.onceStore.begin(key, shop.id, hash, now);
    if (begun.state === "done") {
      const { state, code } = begun.answer as Outcome;
      // A "no" stays a "no", also when its first answer was lost on the way.
      return say(state === "done" ? "known" : state, code);
    }
    if (begun.state === "busy") return say("again");
    if (begun.state === "other") return say("no", "invalid_request");
    try {
      let not: readonly string[] = [];
      if (t.what === "hand_over") not = await handOver(m, t);
      else if (t.what === "ready")
        not = await each(t.numbers, (number) => app.markReady(m, number, { ago: t.ago }));
      else await play(m, t, step);
      const isTwice = t.what === "hand_over" && not.length > 0;
      const answer = say("done", isTwice ? "twice" : null, not);
      await app.onceStore.finish(key, answer.said);
      return answer;
    } catch (error) {
      if (error instanceof Refused) {
        const isOld = error.code === "too_late" && error.details.why === "too_old";
        const answer = say(isOld ? "late" : "no", error.code);
        await app.onceStore.finish(key, answer.said);
        return answer;
      }
      // A mistake of ours, or the database was busy. The device keeps it and tries once more.
      await app.onceStore.forget(key);
      await app.noteMistake({ side: "api", place: `tap ${t.what}`, trace: t.id }, error);
      return say("again");
    }
  }

  open(c.sendTaps, async (call) => {
    const { member } = atWork(call);
    if (!call.shop) throw new Refused("sign_in");
    const played: Played[] = [];
    const now = app.clock.now().getTime();
    const all = call.body.taps.map((t) =>
      t.at ? { ...t, ago: Math.max(0, (now - Date.parse(t.at)) / 1000) } : t,
    );
    // The oldest one first, whatever the order in which they come.
    for (const t of all.sort((a, b) => b.ago - a.ago)) {
      const step = played.findLast((p) => takesBack(t, p.tap));
      played.push(await once(member, call.shop, t, step));
    }
    return { taps: played.map((p) => p.said) };
  });
}
