import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import {
  accountNow,
  type BillWhole,
  type Company,
  cents,
  plainDate,
  type WholesaleOrder,
  wholesaleRate,
} from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import {
  billView,
  companyView,
  creditView,
  grindOf,
  isOurs,
  itemsOf,
  linesOf,
  listView,
  orderView,
  shopAddress,
  stoppedView,
  takenOutView,
  typed,
} from "./wholesale-lines";
import { atWork } from "./work";

// The roaster of a business: its accounts, its prices, and the bags of a week (Web 13.4 to 13.7). What we take stands here, and never on the pages of the business.

export function wholesaleShopRoutes(open: Open, app: App) {
  const { wholesaleOrders: orders, wholesaleBills: bills, wholesalePages: pages } = app;
  const { wholesaleAccounts: accounts, clock } = app;

  type Seen = { readonly order: WholesaleOrder; readonly company: Company };

  const forShop =
    (timeZone: string) =>
    ({ order, company }: Seen) => ({
      ...orderView(order, timeZone, "shop", clock.now()),
      company: { ...companyView(company), accountId: order.accountId },
    });

  const shopBill = (b: BillWhole & { readonly mayRemind: boolean }) => ({
    ...billView(b),
    company: b.company.name,
    payHere: isOurs(b.bill),
    mayRemind: b.mayRemind,
    remindedAt: isoOrNull(b.bill.remindedAt),
  });

  open(c.listBusinessAccounts, async (call) => {
    const p = await pages.accounts(atWork(call).at.shopId);
    return {
      today: p.today,
      offer: p.offer && {
        takesNew: p.offer.takesNew,
        deliversMiles: p.offer.deliversMiles,
        ships: p.offer.ships,
        pickup: p.offer.pickup,
        samples: p.offer.samples,
        howToPay: p.offer.howToPay,
        rates: p.offer.rates,
      },
      ratesNow: p.ratesNow,
      accounts: p.accounts.map((a) => ({
        ...companyView(a.company),
        id: a.account.id,
        state: accountNow(a.account),
        broughtBy: a.account.broughtBy,
        usual: a.usual,
        owesCents: a.owes,
        newCertificate: a.certificate.isNew,
      })),
      asks: p.asks.map(forShop(p.shop.timeZone)),
    };
  });

  open(c.saveWholesaleOffer, async (call) => {
    const { agreesTo, ...offer } = call.body;
    await accounts.saveOffer(atWork(call).member, offer, agreesTo);
    return c.done;
  });

  open(c.addBusinessAccount, async (call) => {
    const { body } = call;
    return {
      id: await accounts.add(atWork(call).member, {
        ...typed(body),
        pays: body.pays,
        payDays: body.payDays,
        certificateFrom: body.certificateFrom ? plainDate(body.certificateFrom) : null,
        note: body.note,
      }),
    };
  });

  open(c.getBusinessAccount, async (call) => {
    const p = await pages.account(atWork(call).at.shopId, call.params.id);
    const { account: a, company: x } = p;
    const { firstUntil } = a.rates;
    const now = wholesaleRate(a.broughtBy, a.rates, p.today);
    const later = firstUntil ? wholesaleRate(a.broughtBy, a.rates, firstUntil) : now;
    return {
      id: a.id,
      today: p.today,
      state: accountNow(a),
      broughtBy: a.broughtBy,
      rate: { nowBps: now, later: firstUntil && later !== now ? { from: firstUntil, bps: later } : null },
      company: {
        ...companyView(x),
        address: x.address,
        deliverNote: x.deliverNote,
        email: x.email,
        phone: x.phone,
        grind: grindOf(x.grind),
        joined: p.joined,
      },
      way: p.way,
      miles: p.miles,
      askedWords: a.askedWords,
      askedAt: iso(a.askedAt),
      certificate: {
        from: p.certificate.from,
        state: p.certificate.state,
        isNew: p.certificate.isNew,
        url: p.certificate.key ? await app.files.link(p.certificate.key) : null,
      },
      note: a.note,
      usual: p.usual,
      regular: p.regulars.map((r) => ({
        everyWeeks: r.everyWeeks,
        paused: r.status === "paused",
        lines: linesOf(r, p.names),
      })),
      list: p.list.map(listView),
      orders: p.orders.map((o) => orderView(o, p.shop.timeZone, "shop", clock.now())),
      bills: p.bills.map((b) => ({ ...billView(b), payHere: isOurs(b.bill) })),
      timeZone: p.shop.timeZone,
    };
  });

  open(c.answerBusinessAccount, async (call) => {
    const { body } = call;
    await accounts.answer(
      atWork(call).member,
      call.params.id,
      body.say === "yes" ? { yes: { pays: body.pays, payDays: body.payDays } } : { no: body.words },
    );
    return c.done;
  });

  open(c.changeBusinessAccount, async (call) => {
    const { body } = call;
    await accounts.change(atWork(call).member, call.params.id, {
      pays: body.pays,
      payDays: body.payDays,
      certificateFrom: body.certificateFrom ? plainDate(body.certificateFrom) : null,
      note: body.note,
    });
    return c.done;
  });

  open(c.closeBusinessAccount, async (call) => {
    const { member } = atWork(call);
    await (call.body.to === "closed"
      ? accounts.close(member, call.params.id)
      : accounts.openAgain(member, call.params.id));
    return c.done;
  });

  open(c.getWholesalePrices, async (call) => {
    const p = await pages.prices(atWork(call).at.shopId);
    return {
      today: p.today,
      contact: { address: shopAddress(p.shop), phone: p.shop.phone },
      offer: p.offer,
      rows: p.rows.map((r) => ({
        id: r.id,
        name: r.name,
        priceCents: r.price,
        onlyFor: r.onlyFor,
        isGone: r.isGone,
        notes: [...r.notes],
        roastLevel: r.roastLevel,
        decaf: r.decaf,
      })),
      accounts: p.accounts,
      own: p.own.map((o) => ({ accountId: o.accountId, rowId: o.rowId, priceCents: o.price })),
      more: p.more,
    };
  });

  open(c.saveWholesalePrices, async (call) => {
    await accounts.savePrices(
      atWork(call).member,
      call.body.prices.map((p) => ({
        rowId: p.rowId,
        accountId: p.accountId,
        price: p.priceCents === null ? null : cents(p.priceCents),
      })),
    );
    return c.done;
  });

  open(c.addWholesaleCoffee, async (call) => {
    const { body } = call;
    const price = cents(body.priceCents);
    return {
      id: await accounts.addCoffee(
        atWork(call).member,
        body.what === "coffee"
          ? { productId: body.coffeeId, price }
          : { name: body.name, accountId: body.accountId, price },
      ),
    };
  });

  open(c.removeWholesaleCoffee, async (call) => {
    await accounts.removeCoffee(atWork(call).member, call.params.id);
    return c.done;
  });

  open(c.getWholesaleWeek, async (call) => {
    const { from } = call.query;
    const p = await pages.week(atWork(call).at.shopId, from ? plainDate(from) : null);
    const view = forShop(p.shop.timeZone);
    return {
      today: p.today,
      monday: p.monday,
      orders: p.orders.map(view),
      asks: p.asks.map(view),
      timeZone: p.shop.timeZone,
    };
  });

  open(c.getWholesaleOrder, async (call) => {
    const p = await pages.orderOf(atWork(call).at.shopId, call.params.number);
    const { order: o, company } = p;
    return {
      ...forShop(p.shop.timeZone)(p),
      today: p.today,
      shipTo: o.shipTo,
      deliverNote: company.deliverNote,
      email: company.email,
      phone: company.phone,
      typed: o.kind === "order" && o.placedBy === null,
      bill: p.bill?.number ?? null,
      credits: p.credits.map(creditView),
      stopped: p.stopped.map(stoppedView),
      takenOut: p.order.takenOut.map(takenOutView),
      opensAccount: p.account.status !== "open" && o.kind === "event",
      list: p.list.map(listView),
    };
  });

  open(c.typeWholesaleOrder, async (call) => ({
    numbers: (await orders.type(atWork(call).member, call.params.id, call.body.lines)).map((o) => o.number),
  }));

  open(c.answerWholesaleOrder, async (call) => {
    const { yes, bags, words } = call.body;
    await orders.answer(atWork(call).member, call.params.number, { yes, words, ...(bags ? { bags } : {}) });
    return c.done;
  });

  open(c.wholesaleWentOut, async (call) => {
    await bills.wentOut(atWork(call).member, call.body.numbers, call.body.tracking);
    return c.done;
  });

  open(c.wholesaleNotOut, async (call) => {
    await bills.notOut(atWork(call).member, call.params.number);
    return c.done;
  });

  open(c.callOffWholesaleOrder, async (call) => {
    await orders.callOff(atWork(call).member, call.params.number, call.body.words);
    return c.done;
  });

  open(c.takeOffWholesale, async (call) => {
    await bills.takeOff(atWork(call).member, call.params.number, {
      coffee: cents(call.body.coffeeCents),
      because: call.body.words,
    });
    return c.done;
  });

  open(c.listWholesaleBills, async (call) => {
    const p = await pages.billsOf(atWork(call).at.shopId);
    return { today: p.today, bills: p.bills.map(shopBill) };
  });

  open(c.getWholesaleBill, async (call) => {
    const p = await pages.billOf(atWork(call).at.shopId, call.params.number);
    const [part] = p.parts;
    const isPaidHere = isOurs(p.bill) && p.state.is === "paid" && part;
    return {
      ...shopBill(p),
      ...itemsOf(p),
      today: p.today,
      timeZone: p.shop.timeZone,
      shop: { name: p.shop.name, address: shopAddress(p.shop), phone: p.shop.phone },
      address: p.company.address,
      email: p.company.email,
      howToPay: p.howToPay,
      gets: isPaidHere
        ? {
            feeCents: part.fee,
            cardFeeCents: part.cardFee,
            amountCents: part.coffee - part.fee - part.cardFee,
          }
        : null,
    };
  });

  open(c.setWholesaleBill, async (call) => {
    const { member } = atWork(call);
    const { number } = call.params;
    const { what } = call.body;
    if (what === "arrived") await bills.arrived(member, number);
    if (what === "not_arrived") await bills.notArrived(member, number);
    if (what === "remind") await bills.remind(member, number);
    return c.done;
  });
}
