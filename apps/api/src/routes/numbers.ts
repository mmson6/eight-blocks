import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import { done } from "@eightblocks/contracts";
import {
  aheadPage,
  alertsAbout,
  arrivedPage,
  backTo,
  bagsPage,
  bankWaits,
  beansPage,
  cashPage,
  cents,
  coffeePage,
  connectPage,
  costsPage,
  countPage,
  customersPage,
  everything,
  expensePage,
  type FarBack,
  FROM_THE_FIRST_DAY,
  firstAnswer,
  goalPage,
  greenOrderPage,
  greenPage,
  herePage,
  howPage,
  incomeTaxPage,
  localTime,
  logPage,
  lotPage,
  monthPage,
  type OpenNumbers,
  plainDate,
  Refused,
  regularPage,
  regularRowPage,
  roastingPage,
  salesPage,
  salesTaxPage,
  seasonsPage,
  shopCostsPage,
  soFarPage,
  startPage,
  weekPage,
  weekToType,
  weighPage,
  whatIfPage,
  yearFolder,
  yearPage,
} from "@eightblocks/core";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { fileIn } from "./shelf";
import { atWork } from "./work";

// The owner's numbers (Web 15 to 18, 9.3). Nothing here is logged: an amount of a shop stands only in the answer to the
// person who asked.

const money = (n: number) => cents(n);
const moneyOrNull = (n: number | null | undefined) => (n === null || n === undefined ? null : cents(n));
const day = (d: string | undefined) => (d === undefined ? null : plainDate(d));

export function numbersRoutes(open: Open, app: App) {
  const { numbersTyping: typing, numbersGreen: green, numbersPaying: paying, numbersSending: sending } = app;
  /** One page, read as the person who asks. */
  const look = <T>(
    call: Pick<Entered, "me" | "shop" | "who" | "us">,
    page: (at: OpenNumbers) => Promise<T> | T,
    far?: FarBack,
  ): Promise<T> => {
    const { at } = atWork(call);
    return app.lookAtNumbers({ who: at.who, shopId: at.shopId }, page, far);
  };
  /** Who said that a delivery is here: people by their first name, tablets by their place. */
  /** Who typed it, by first name. We look at the numbers when an owner asks us to, and never at who does what in a shop. */
  const namesFor = async (
    call: Parameters<typeof look>[0],
    rows: readonly { readonly saidBy?: string | null | undefined }[],
  ): Promise<ReadonlyMap<string, string>> => {
    const { at } = atWork(call);
    const ids = rows.flatMap((b) => (b.saidBy ? [b.saidBy] : []));
    return at.isUs || ids.length === 0 ? new Map() : app.pages.work.namesOf(at, ids);
  };

  // ---- the review

  open(c.getWeek, (call) =>
    look(call, async (at) => ({ start: startPage(at), page: await weekPage(at, day(call.query.week)) })),
  );
  open(c.getWeekSoFar, async (call) => {
    const { at } = atWork(call);
    const [week, payouts] = await Promise.all([look(call, soFarPage), app.pages.money.list(at, null)]);
    const { asOf, trouble, ...page } = week;
    const { next } = payouts;
    return {
      ...page,
      asOf: isoOrNull(asOf),
      trouble: trouble ? { ...trouble, since: iso(trouble.since) } : null,
      places: page.places.map((p) => ({ ...p })),
      payout: next.amount > 0 ? { on: next.on, cents: next.amount } : null,
      papers: await look(call, (n) => n.desk.receipts.length),
    };
  });
  open(c.getSharedWeek, async (call) => {
    const { at } = atWork(call);
    const found = await app.pages.numbers.sharedWeek(at);
    return {
      page: found ? c.WeekPage.parse(found.numbers) : null,
      prepared: found ? localTime(found.preparedAt, found.timeZone).day : null,
    };
  });
  open(c.getHow, (call) => look(call, (at) => howPage(at, day(call.query.week))));
  open(c.getMonth, (call) => look(call, (at) => ({ page: monthPage(at, call.query.month ?? null) })));
  open(c.getSales, (call) =>
    look(call, async (at) => ({ page: await salesPage(at, Number(call.query.weeks ?? 13) as 13 | 26 | 52) })),
  );
  open(c.getCoffeeNumbers, async (call) => {
    const { photo, ...page } = await look(call, (at) => coffeePage(at, call.params.id));
    return { ...page, photo: photo ? { url: `${app.config.filesUrl}/${photo}`, alt: page.name } : null };
  });
  open(c.getBags, (call) => look(call, bagsPage));
  open(c.getRegulars, (call) => look(call, customersPage));
  open(c.listOwnCustomers, async (call) => ({ people: await sending.ownCustomers(atWork(call).member) }));
  open(c.getRegular, (call) => sending.lookAtRegular(atWork(call).member, call.params.person));
  open(c.writeToRegular, async (call) => {
    await sending.writeToRegular(atWork(call).member, call.params.person, call.body);
    return done;
  });
  open(c.getHere, (call) => look(call, herePage));
  open(c.getGoal, (call) => look(call, goalPage));
  open(c.setGoal, async (call) => {
    const { goal } = call.body;
    await typing.goal(atWork(call).member, goal && { amount: money(goal.cents), by: plainDate(goal.by) });
    return done;
  });
  open(c.answerStep, async (call) => {
    const { showAgainOn, ...step } = call.body;
    await typing.step(atWork(call).member, {
      ...step,
      showAgainOn: showAgainOn ? plainDate(showAgainOn) : null,
    });
    return done;
  });
  open(c.saveWeekNote, (call) =>
    typing.saveNote(atWork(call).member, { ...call.body, on: plainDate(call.body.on) }),
  );
  open(c.deleteWeekNote, async (call) => {
    await typing.deleteNote(atWork(call).member, call.params.id);
    return done;
  });
  open(c.saveMonthNote, async (call) => {
    const { wentWell, toChange } = call.body;
    await typing.monthNote(atWork(call).member, call.params.month, {
      wentWell: wentWell || null,
      toChange: toChange || null,
    });
    return done;
  });
  open(c.listReaders, async (call) => ({ people: await sending.shareWith(atWork(call).member) }));
  open(c.shareNumbers, async (call) => {
    await sending.share(atWork(call).member, call.body);
    return done;
  });

  // ---- the plan

  open(c.getAhead, (call) => look(call, aheadPage));
  open(c.makeCalendar, (call) => sending.calendar(atWork(call).member));
  open(c.readCalendar, async (call) => {
    const plan = await sending.calendarDays(call.params.token);
    return { ...plan, at: plan.at.toISOString() };
  });
  open(c.getRoasting, (call) => look(call, roastingPage));
  open(c.tryEvent, async (call) => {
    const { from, until, ...e } = call.body;
    return {
      effect: await green.effectOf(atWork(call).member, {
        ...e,
        from: plainDate(from),
        until: until ? plainDate(until) : null,
      }),
    };
  });
  open(c.saveEvent, (call) => {
    const { from, until, ...e } = call.body;
    return green.saveEvent(atWork(call).member, {
      ...e,
      from: plainDate(from),
      until: until ? plainDate(until) : null,
    });
  });
  open(c.deleteEvent, async (call) => {
    await green.deleteEvent(atWork(call).member, call.params.id);
    return done;
  });
  open(c.getCash, (call) => look(call, cashPage));
  open(c.setBalance, async (call) => {
    await typing.balance(atWork(call).member, money(call.body.cents));
    return done;
  });
  open(c.getWhatIf, (call) => look(call, whatIfPage));
  open(c.getSeasons, (call) => look(call, seasonsPage));

  // ---- green and the roaster

  open(c.getGreen, async (call) => {
    const { withoutPrice, ...page } = await look(call, greenPage);
    const names = await namesFor(call, withoutPrice);
    return {
      ...page,
      withoutPrice: withoutPrice.map(({ saidBy, ...w }) => ({ ...w, by: names.get(saidBy ?? "") ?? null })),
    };
  });
  open(c.getGreenOrder, (call) => {
    const { supplier, lot, bags } = call.query;
    const chosen = Object.fromEntries(
      (bags ?? "")
        .split(",")
        .map((b) => b.split(":"))
        .flatMap(([id, n]) => (id && Number(n) > 0 ? [[id, Number(n)] as const] : [])),
    );
    return look(call, (at) =>
      greenOrderPage(at, { supplierId: supplier ?? null, lotId: lot ?? null, bags: chosen }),
    );
  });
  open(c.greenOrdered, async (call) => {
    await green.ordered(atWork(call).member, { ...call.body, arrives: plainDate(call.body.arrives) });
    return done;
  });
  open(c.greenNotComing, async (call) => {
    await green.notComing(atWork(call).member, call.params.id);
    return done;
  });
  open(c.getArrived, async (call) => {
    const { lots, ...page } = await look(call, arrivedPage);
    const names = await namesFor(
      call,
      lots.flatMap((l) => (l.waits ? [l.waits] : [])),
    );
    const waitsOf = (w: NonNullable<(typeof lots)[number]["waits"]>) => {
      const { saidBy, ...rest } = w;
      return { ...rest, by: names.get(saidBy ?? "") ?? null };
    };
    return { ...page, lots: lots.map((l) => ({ ...l, waits: l.waits && waitsOf(l.waits) })) };
  });
  open(c.greenArrived, (call) => {
    const { centsPerLb, deliveryCents, on, name, supplierName, ...a } = call.body;
    return green.arrived(atWork(call).member, {
      ...a,
      ...(name ? { name } : {}),
      ...(supplierName ? { supplierName } : {}),
      centsPerLb: money(centsPerLb),
      delivery: money(deliveryCents),
      on: plainDate(on),
    });
  });
  open(c.getGreenCount, (call) => look(call, (at) => countPage(at, atWork(call).at.role !== "staff")));
  open(c.countGreen, async (call) => {
    await green.count(atWork(call).member, call.body.counts);
    return done;
  });
  open(c.getLot, (call) => look(call, (at) => lotPage(at, call.params.id)));
  open(c.saveLot, async (call) => {
    await green.saveLot(atWork(call).member, call.params.id, call.body);
    return done;
  });
  open(c.getRoastLog, (call) => look(call, (at) => logPage(at, call.query.coffee ?? null)));
  open(c.getScale, (call) => look(call, weighPage));
  open(c.weighBatch, (call) => green.weigh(atWork(call).member, call.body));
  open(c.noteBatch, async (call) => {
    await green.noteBatch(atWork(call).member, call.params.id, call.body.note);
    return done;
  });

  // ---- costs

  open(c.getCosts, (call) =>
    look(call, async (at) => ({
      ...costsPage(at, call.query.month ?? null),
      bankWaits: await bankWaits(at),
    })),
  );
  open(c.getCost, (call) => look(call, (at) => expensePage(at, call.params.id)));
  open(c.saveCost, (call) => {
    const { cents: amount, interestCents, paidOn, every, ...e } = call.body;
    return paying.saveExpense(atWork(call).member, {
      ...e,
      amount: money(amount),
      interest: moneyOrNull(interestCents),
      paidOn: plainDate(paidOn),
      every: every ?? null,
    });
  });
  open(c.deleteCost, async (call) => {
    await paying.deleteExpense(atWork(call).member, call.params.id);
    return done;
  });
  open(c.getRegularCosts, (call) => look(call, regularPage));
  open(c.getRegularCost, (call) => look(call, (at) => regularRowPage(at, call.params.id)));
  open(c.saveRegularCost, (call) => {
    const { cents: amount, nextOn, endedOn, ...r } = call.body;
    return paying.saveRegular(atWork(call).member, {
      ...r,
      amount: money(amount),
      nextOn: plainDate(nextOn),
      endedOn: endedOn ? plainDate(endedOn) : null,
    });
  });
  open(c.deleteRegularCost, async (call) => {
    await paying.deleteRegular(atWork(call).member, call.params.id);
    return done;
  });
  const paper = async (
    call: Parameters<typeof atWork>[0] & {
      readonly who: Entered["who"];
      readonly request: { readonly body: unknown };
    },
  ) => app.sendPaper(call.who, "receipt", fileIn(call.request.body, "photo"), atWork(call).at.shopId);
  open(c.sendNumbersPaper, async (call) => ({ id: (await paper(call)).id }));
  open(c.sendReceipt, async (call) => paying.sendReceipt(atWork(call).member, (await paper(call)).id));
  open(c.getReceipt, async (call) => {
    const { key, ...r } = await paying.lookAtReceipt(atWork(call).member, call.params.id);
    return { ...r, url: await app.files.link(key) };
  });
  open(c.attachReceipt, async (call) => {
    await paying.attachReceipt(atWork(call).member, call.params.id, call.body.costId);
    return done;
  });
  open(c.receiptIsNoCost, async (call) => {
    await paying.notACost(atWork(call).member, call.params.id);
    return done;
  });

  // ---- tax

  open(c.getSalesTax, (call) => look(call, (at) => salesTaxPage(at, day(call.query.from))));
  open(c.taxFiled, (call) => {
    const { from, filedOn, paidCents, confirmation } = call.body;
    return paying.filed(atWork(call).member, {
      from: plainDate(from),
      filedOn: plainDate(filedOn),
      paid: moneyOrNull(paidCents),
      confirmation,
    });
  });
  open(c.saveBuyer, (call) => {
    const { certificateFrom, uploadId, ...b } = call.body;
    return paying.saveBuyer(atWork(call).member, {
      ...b,
      id: b.id ?? "",
      certificateFrom: certificateFrom ? plainDate(certificateFrom) : null,
      uploadId: uploadId ?? null,
    });
  });
  open(c.deleteBuyer, async (call) => {
    await paying.deleteBuyer(atWork(call).member, call.params.id);
    return done;
  });
  open(c.getBuyerPaper, async (call) => {
    const key = await paying.buyerPaper(atWork(call).member, call.params.id);
    if (!key) throw new Refused("not_found");
    return { url: await app.files.link(key) };
  });
  open(c.setBought, async (call) => {
    const { period, cents: amount } = call.body;
    await paying.boughtBy(atWork(call).member, call.params.id, plainDate(period), money(amount));
    return done;
  });
  open(c.getIncomeTax, (call) => look(call, incomeTaxPage));
  open(c.putAside, async (call) => {
    await paying.putAside(atWork(call).member, money(call.body.cents));
    return done;
  });
  open(c.paidIncomeTax, async (call) => {
    const { dueOn, on, cents: amount } = call.body;
    await paying.paidIncomeTax(atWork(call).member, {
      dueOn: plainDate(dueOn),
      on: plainDate(on),
      paid: money(amount),
    });
    return done;
  });
  open(c.getYear, (call) => {
    const year = call.query.year ?? null;
    return look(call, (at) => yearPage(at, year), year === null ? undefined : backTo(year));
  });
  open(c.getYearFolder, (call) =>
    look(call, (at) => yearFolder(at, call.params.year), backTo(call.params.year)),
  );
  open(c.getEverything, (call) =>
    look(call, (at) => everything(at, atWork(call).at.role !== "accountant"), FROM_THE_FIRST_DAY),
  );
  open(c.saveYear, async (call) => {
    const { miles, homeOffice } = call.body;
    await paying.year(atWork(call).member, call.params.year, {
      ...(miles === undefined ? {} : { miles }),
      ...(homeOffice === undefined ? {} : { homeOffice }),
    });
    return done;
  });
  open(c.countBags, async (call) => {
    await paying.countShelf(atWork(call).member, call.params.year, call.body.counts);
    return done;
  });

  // ---- the set-up

  open(c.getStart, (call) => look(call, startPage));
  open(c.getFirstAnswer, (call) => look(call, (at) => ({ answer: firstAnswer(at) })));
  open(c.getBeans, (call) => look(call, beansPage));
  open(c.saveBeans, async (call) => {
    const { coffees, lots, packaging } = call.body;
    await typing.beans(atWork(call).member, {
      coffees: coffees.map(({ id, lossBps, centsPerLb }) => ({
        id,
        ...(lossBps === undefined ? {} : { lossBps }),
        ...(centsPerLb === undefined ? {} : { centsPerLb: money(centsPerLb) }),
      })),
      lots: lots.map((l) => ({ id: l.id, centsPerLb: money(l.centsPerLb) })),
      packaging: packaging.map((p) => ({ grams: p.grams, cents: money(p.cents) })),
    });
    return done;
  });
  open(c.saveBlend, async (call) => {
    await typing.blend(atWork(call).member, call.params.id, call.body.parts);
    return done;
  });
  open(c.getShopCosts, (call) => look(call, shopCostsPage));
  open(c.saveShopCosts, async (call) => {
    await typing.shopCosts(
      atWork(call).member,
      call.body.rows.map((r) => ({ ...r, cents: moneyOrNull(r.cents) })),
    );
    return done;
  });
  open(c.getTypedWeek, (call) =>
    look(call, (at) => weekToType(at, call.query.week ? plainDate(call.query.week) : undefined)),
  );
  open(c.saveTypedWeek, async (call) => {
    const { places, drinks, goods, balance, note, notSoldLb, sellsDrinks, drinksCostBps, sure } = call.body;
    await typing.week(atWork(call).member, {
      week: plainDate(call.params.week),
      places: Object.fromEntries(Object.entries(places).map(([p, n]) => [p, moneyOrNull(n)])),
      drinks: moneyOrNull(drinks),
      goods: moneyOrNull(goods),
      balance: moneyOrNull(balance),
      note: note ?? null,
      notSoldLb: notSoldLb ?? null,
      sure: sure ?? false,
      ...(sellsDrinks === undefined ? {} : { sellsDrinks }),
      ...(drinksCostBps === undefined ? {} : { drinksCostBps }),
    });
    return done;
  });
  open(c.soldNothing, async (call) => {
    const { place, week, days } = call.body;
    if (!week && !days) throw new Refused("invalid_request", { field: "days" });
    await typing.soldNothing(
      atWork(call).member,
      week ? { place, week: plainDate(week) } : { place, days: (days ?? []).map(plainDate) },
    );
    return done;
  });
  open(c.getSources, async (call) => {
    const { costsDomain } = app.config.mail;
    const { letInUntil, connected, ...s } = await look(call, async (at) => ({
      ...(await connectPage(at)),
      costsAddress: costsDomain ? `${at.shop.slug}@${costsDomain}` : null,
    }));
    return {
      ...s,
      connected: connected.map((x) => ({
        ...x,
        lastAt: isoOrNull(x.lastAt),
        trouble: x.trouble && { why: x.trouble.why, since: x.trouble.since.toISOString() },
      })),
      canConnect: app.connections.works(),
      letInUntil: isoOrNull(letInUntil),
    };
  });
  open(c.saveRates, async (call) => {
    const { counter, website, box, freePostage, wholesale } = call.body;
    await typing.rates(atWork(call).member, {
      counter: { rateBps: counter.rateBps, fixed: money(counter.fixed) },
      website: { rateBps: website.rateBps, fixed: money(website.fixed) },
      box: money(box),
      freePostage: money(freePostage),
      ...(wholesale
        ? {
            wholesale: {
              centsPerLb: moneyOrNull(wholesale.centsPerLb),
              bagLb: wholesale.bagLb,
              bagCents: moneyOrNull(wholesale.bagCents),
            },
          }
        : {}),
    });
    return done;
  });
  open(c.saveNumbersSetting, async (call) => {
    const { cashFloor, incomeTaxBps, salesTaxEvery } = call.body;
    await typing.setting(atWork(call).member, {
      ...(cashFloor === undefined ? {} : { cashFloor: money(cashFloor) }),
      ...(incomeTaxBps === undefined ? {} : { incomeTaxBps }),
      ...(salesTaxEvery === undefined ? {} : { salesTaxEvery }),
    });
    return done;
  });
  open(c.letUsLook, async (call) => ({
    until: isoOrNull((await typing.letLook(atWork(call).member, call.body.yes)).until),
  }));
  open(c.getAlertsAbout, (call) => look(call, alertsAbout));

  // ---- files

  open(c.sendNumbersFile, (call) => {
    const { kind, place, name } = call.query;
    return sending.sendFile(atWork(call).member, {
      kind,
      place: place ?? null,
      name,
      bytes: fileIn(call.request.body, "file"),
    });
  });
  open(c.getNumbersFile, (call) => sending.lookAtFile(atWork(call).member, call.params.id));
  open(c.setFileColumns, async (call) => {
    await sending.setFileColumns(atWork(call).member, call.params.id, call.body.columns);
    return done;
  });
  open(c.bringFile, (call) => sending.bringFile(atWork(call).member, call.params.id, call.body));
  open(c.dropFile, async (call) => {
    await sending.dropFile(atWork(call).member, call.params.id);
    return done;
  });
}
