import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import {
  type BillWhole,
  type Company,
  type CompanyTyped,
  cents,
  daysBetween,
  localTime,
  type MenuShop,
  type OnTheList,
  type PlannedOrder,
  plainDate,
  type Supplier,
  type WholesaleBill,
  type WholesaleCredit,
  type WholesaleLine,
  type WholesaleOrder,
  type WholesaleRegular,
  weekday,
  wholesaleRate,
} from "@eightblocks/core";
import type { z } from "zod";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { signedIn } from "./account";
import { fileIn } from "./shelf";
import { atWork } from "./work";

// Businesses (Web 13.8 to 13.14) and their roasters (13.4 to 13.7). The use cases know who may do what; here it only gets the shape
// that a page reads. What we take stands on the pages of the roaster and never on those of the business.

type Because = z.infer<typeof c.DeclineReason>;
type Grind = "whole_bean" | "drip" | "espresso" | "french_press";
const grindOf = (g: string) => g as Grind;

const shopName = (s: MenuShop) => ({
  id: s.id,
  slug: s.slug,
  name: s.name,
  market: s.market.slug,
  timeZone: s.timeZone,
});
const shopAddress = (s: MenuShop): string | null =>
  s.street
    ? `${s.street}, ${s.town ?? ""}, ${s.region} ${s.postalCode ?? ""}`.replace(/\s+/g, " ").trim()
    : null;
const lineView = (l: WholesaleLine) => ({
  rowId: l.rowId,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  priceCents: l.price,
});
const orderView = (o: WholesaleOrder, timeZone: string) => ({
  number: o.number,
  kind: o.kind,
  status: o.status,
  lines: o.lines.map(lineView),
  coffeeCents: o.coffee,
  taxCents: o.tax,
  roastOn: o.roastOn,
  goesOutOn: o.goesOutOn,
  getsThere: o.getsThere,
  openUntil: isoOrNull(o.openUntil),
  timeZone,
  grind: grindOf(o.grind),
  event: o.event,
  words: o.words,
  tracking: o.tracking,
  outAt: isoOrNull(o.outAt),
  ended: o.ended && { by: o.ended.by, because: o.ended.because },
  createdAt: iso(o.createdAt),
});
const listView = (row: OnTheList) => ({
  rowId: row.rowId,
  name: row.name,
  isTheirs: row.isTheirs,
  priceCents: row.price,
  roasts: row.roasts.map((r) => ({ id: r.id, on: r.roastOn, orderBy: iso(r.orderBy) })),
});
const companyView = (x: Company) => ({
  name: x.name,
  kind: x.kind,
  drinkers: x.drinkers,
  sellsItOn: x.sellsItOn,
});
const creditView = (k: WholesaleCredit) => ({ coffeeCents: k.coffee, taxCents: k.tax, because: k.because });

const billView = ({ bill, parts, total, late }: Pick<BillWhole, "bill" | "parts" | "total" | "late">) => ({
  number: bill.number,
  month: bill.month,
  // One that nothing is left on is in no list.
  status: bill.status === "void" ? ("paid" as const) : bill.status,
  issuedOn: bill.issuedOn,
  dueOn: bill.dueOn,
  late,
  coffeeCents: parts.reduce((n, p) => n + p.coffee, 0),
  taxCents: parts.reduce((n, p) => n + p.tax, 0),
  totalCents: total,
  paidAt: isoOrNull(bill.paidAt),
  paidWith: bill.paidWith,
});
const itemsOf = (b: BillWhole) => {
  const nameOf = (id: string) => b.shops.find((s) => s.id === id)?.name ?? "";
  return {
    items: b.orders.map((o) => ({
      order: o.number,
      outAt: isoOrNull(o.outAt),
      shop: nameOf(o.shopId),
      lines: o.lines.map(lineView),
      coffeeCents: o.coffee,
      taxCents: o.tax,
    })),
    credits: b.credits.map((k) => ({ order: k.number, shop: nameOf(k.shopId), ...creditView(k) })),
  };
};
const isOurs = (b: WholesaleBill): boolean => b.shopId === null;

/** Orders close so many days before the roast, at this time. */
const closesOf = (s: Supplier) => {
  const r = s.list.flatMap((x) => x.roasts).sort((a, b) => (a.roastOn < b.roastOn ? -1 : 1))[0];
  if (!r) return null;
  const at = localTime(r.orderBy, s.shop.timeZone);
  return { daysBefore: daysBetween(at.day, r.roastOn), minutes: at.minutes };
};
const plannedView = (p: PlannedOrder) => ({
  shop: shopName(p.supplier.shop),
  roastOn: p.roast.roastOn,
  orderBy: iso(p.roast.orderBy),
  goesOutOn: p.goesOutOn,
  way: p.way,
  coffeeCents: p.coffee,
  taxCents: p.tax,
  asks: p.supplier.account?.status !== "open",
});

type Typed = Omit<c.CompanyInput, "overruled"> & {
  readonly address: { readonly unit?: string | null };
};
const typed = (b: Typed): CompanyTyped => ({
  name: b.name,
  kind: b.kind,
  drinkers: b.drinkers,
  sellsItOn: b.sellsItOn,
  address: { ...b.address, unit: b.address.unit ?? null } as CompanyTyped["address"],
  deliverNote: b.deliverNote ?? null,
  email: b.email,
  phone: b.phone ?? null,
  grind: b.grind ?? "whole_bean",
});

export function wholesaleRoutes(open: Open, app: App) {
  const { companies, wholesaleOrders: orders, wholesaleBills: bills, wholesalePages: pages } = app;
  const { wholesaleAccounts: accounts, businessRegulars: regulars, clock } = app;
  const linesOf = (r: WholesaleRegular, names: Readonly<Record<string, string>>) =>
    r.lines.map((l) => ({ rowId: l.rowId, name: names[l.rowId] ?? "", bags: l.bags }));
  const takenOutView = (t: WholesaleOrder["takenOut"][number]) => ({
    coffee: t.line.name,
    bags: t.line.bags,
    roastedOn: t.roastedOn,
    kind: t.kind,
  });
  const stoppedView = (s: Awaited<ReturnType<typeof pages.orderOf>>["stopped"][number]) => ({
    coffee: s.line.name,
    roastedOn: s.stop.roastedOn,
    kind: s.stop.kind,
    message: s.stop.toldAt ? s.stop.message : null,
  });

  // ---- the business -------------------------------------------------------------------------------

  open(c.listCompanies, async (call) => ({
    companies: (await companies.mine(signedIn(call).userId)).map((x) => ({ slug: x.slug, name: x.name })),
  }));
  open(c.lookAtStart, async ({ query }) => {
    const { start, from, roasters, resale } = await companies.start(
      query.market,
      query.people,
      query.zip ?? null,
    );
    return { ...start, fromCents: from, roasters, resale };
  });
  open(c.openCompany, ({ body, ...call }) =>
    companies.open(signedIn(call).userId, {
      ...typed(body),
      overruled: body.overruled,
      market: body.market,
      broughtBy: body.with,
    }),
  );
  open(c.getCompany, async (call) => {
    const me = signedIn(call);
    const p = await pages.company(me.userId, call.params.company);
    const { company } = p;
    return {
      slug: company.slug,
      today: p.today,
      details: {
        ...companyView(company),
        address: company.address,
        deliverNote: company.deliverNote,
        email: company.email,
        phone: company.phone,
        grind: grindOf(company.grind),
      },
      certificate: company.certificate && { sentAt: iso(company.certificate.sentAt) },
      resaleForm: p.resaleForm,
      people: p.people.map((x) => ({
        id: x.userId,
        email: x.email,
        name: x.name,
        isYou: x.userId === me.userId,
      })),
      invitations: p.invitations.map((i) => ({ id: i.id, email: i.email })),
      accounts: p.accounts.map((a) => ({
        shop: shopName(a.shop),
        status: a.account.status,
        pays: a.account.pays,
        payDays: a.account.payDays,
        certificate: {
          until: a.certificate.until,
          counts: a.certificate.counts,
          state: a.certificate.state,
        },
      })),
      unpaid: p.unpaid,
    };
  });
  open(c.changeCompany, async (call) => {
    const { params, body } = call;
    await companies.change(signedIn(call).userId, params.company, {
      ...typed(body),
      overruled: body.overruled,
    });
    return c.done;
  });
  open(c.sendCertificate, async (call) => {
    const { userId } = signedIn(call);
    const { id } = await app.sendPaper(call.who, "certificate", fileIn(call.request.body, "photo"));
    await companies.sendCertificate(userId, call.params.company, id);
    return c.done;
  });
  open(c.inviteColleague, async (call) => {
    await companies.invite(signedIn(call).userId, call.params.company, call.body.email);
    return c.done;
  });
  open(c.removeColleague, async (call) => {
    const { company, id } = call.params;
    const { userId } = signedIn(call);
    await (call.query.what === "person"
      ? companies.remove(userId, company, id)
      : companies.dropInvite(userId, company, id));
    return c.done;
  });
  open(c.lookAtCompanyInvite, async ({ params }) => {
    const { company, ...rest } = await companies.lookAtInvite(params.token);
    return { ...rest, company: company.name, slug: company.slug };
  });
  open(c.acceptCompanyInvite, (call) =>
    companies.accept(signedIn(call).userId, call.params.token, call.body.into),
  );

  open(c.listSuppliers, async (call) => {
    const { suppliers } = await pages.roasters(signedIn(call).userId, call.params.company);
    return {
      roasters: suppliers.map((s) => {
        const roasts = [...new Map(s.list.flatMap((x) => x.roasts).map((r) => [r.id, r])).values()].sort(
          (a, b) => (a.roastOn < b.roastOn ? -1 : 1),
        );
        return {
          shop: shopName(s.shop),
          fromCents: s.list.length > 0 ? Math.min(...s.list.map((x) => x.price)) : null,
          weekdays: [...new Set(roasts.map((r) => weekday(r.roastOn)))].sort((a, b) => a - b),
          closes: closesOf(s),
          next: s.next && {
            roastOn: s.next.roast.roastOn,
            orderBy: iso(s.next.roast.orderBy),
            goesOutOn: s.next.goesOutOn,
          },
          way: s.way,
          deliversMiles: s.offer.deliversMiles,
          miles: s.miles,
          status: s.account?.status ?? null,
          samples: s.offer.samples && s.account?.status !== "open" && !s.hadSample,
          coffees: s.list.map((x) => ({ rowId: x.rowId, name: x.name, priceCents: x.price })),
        };
      }),
    };
  });
  open(c.getOrderSheet, async (call) => {
    const p = await pages.sheet(signedIn(call).userId, call.params.company);
    return {
      today: p.today,
      timeZone: p.timeZone,
      coffees: p.suppliers.flatMap((s) =>
        s.way === null
          ? []
          : s.list
              .filter((x) => x.roasts.length > 0)
              .map((x) => ({
                ...listView(x),
                shop: shopName(s.shop),
                usual: p.usual.has(x.rowId),
                way: s.way as NonNullable<typeof s.way>,
              })),
      ),
      last: p.last,
      running: p.running.map((r) => ({ ...orderView(r.order, r.shop.timeZone), shop: shopName(r.shop) })),
      unpaid: p.unpaid,
    };
  });
  open(c.priceSheet, async (call) => {
    const planned = await pages.price(signedIn(call).userId, call.params.company, call.body.lines);
    const taxCents = planned.reduce((n, p) => n + p.tax, 0);
    return {
      orders: planned.map(plannedView),
      taxCents,
      totalCents: planned.reduce((n, p) => n + p.coffee, 0) + taxCents,
    };
  });
  open(c.placeBusinessOrder, async (call) => ({
    orders: [
      ...(await orders.place(signedIn(call).userId, call.params.company, {
        lines: call.body.lines,
        total: cents(call.body.totalCents),
        words: call.body.words,
      })),
    ],
  }));
  open(c.getBusinessOrder, async (call) => {
    const p = await pages.order(signedIn(call).userId, call.params.company, call.params.number);
    return {
      ...orderView(p.order, p.shop.timeZone),
      shop: shopName(p.shop),
      today: localTime(clock.now(), p.shop.timeZone).day,
      bill: p.bill,
      credits: p.credits.map(creditView),
      stopped: p.stopped.map(stoppedView),
      takenOut: p.order.takenOut.map(takenOutView),
      mayCancel: p.mayCancel,
      mayChange: p.mayChange,
      list: p.list.map(listView),
      shipTo: p.order.shipTo,
    };
  });
  open(c.changeBusinessOrder, async (call) => {
    const { company, number } = call.params;
    await orders.change(signedIn(call).userId, company, number, call.body.lines);
    return c.done;
  });
  open(c.cancelBusinessOrder, async (call) => {
    await orders.cancel(signedIn(call).userId, call.params.company, call.params.number);
    return c.done;
  });
  open(c.askForSample, async (call) => ({
    number: await orders.sample(signedIn(call).userId, call.params.company, call.body),
  }));
  open(c.suggestForEvent, async (call) => {
    const { query } = call;
    const today = localTime(clock.now(), "UTC").day;
    const p = await orders.suggest(signedIn(call).userId, call.params.company, {
      on: query.on ? plainDate(query.on) : null,
      people: query.people ?? 0,
      ...(query.shopId ? { shopId: query.shopId } : {}),
    });
    const zone = p.chosen?.shop.timeZone;
    const here = zone ? localTime(clock.now(), zone).day : today;
    return {
      today: here,
      roasters: p.suppliers.map((s) => shopName(s.shop)),
      shopId: p.chosen?.shop.id ?? null,
      bags: p.bags,
      plan: p.plan && {
        lines: p.plan.order.lines.map(lineView),
        roastOn: p.plan.order.roast.roastOn,
        askBy: p.plan.askBy,
        goesOutOn: p.plan.order.goesOutOn,
        way: p.plan.order.way,
        coffeeCents: p.plan.order.coffee,
        taxCents: p.plan.order.tax,
        isLate: here > p.plan.askBy,
      },
      askFrom: p.askFrom,
    };
  });
  open(c.askForEvent, async (call) => ({
    number: await orders.askForEvent(signedIn(call).userId, call.params.company, {
      ...call.body,
      on: plainDate(call.body.on),
    }),
  }));

  open(c.listBusinessRegulars, async (call) => {
    const p = await pages.regulars(signedIn(call).userId, call.params.company);
    return {
      today: p.today,
      regular: p.regulars.map(({ regular: r, shop, next, mayChangeNext, soldOut, over, sellsUntil }) => ({
        id: r.id,
        shop: shopName(shop),
        everyWeeks: r.everyWeeks,
        weekday: weekday(r.anchor),
        lines: linesOf(r, p.names).map((l) => ({
          ...l,
          state: over.includes(l.rowId)
            ? ("over" as const)
            : soldOut.includes(l.rowId)
              ? ("sold_out" as const)
              : ("here" as const),
        })),
        paused: r.status === "paused" ? { until: r.pausedUntil } : null,
        next: next && orderView(next, shop.timeZone),
        mayChangeNext,
        sellsUntil,
      })),
      roasters: p.suppliers.map((s) => ({ shop: shopName(s.shop), coffees: s.list.map(listView) })),
      unpaid: p.unpaid,
    };
  });
  open(c.beginBusinessRegular, async (call) => ({
    id: await regulars.begin(signedIn(call).userId, call.params.company, call.body.shopId, {
      lines: call.body.lines,
      everyWeeks: call.body.everyWeeks,
      firstOn: plainDate(call.body.firstOn),
    }),
  }));
  open(c.changeBusinessRegular, async (call) => {
    await regulars.change(signedIn(call).userId, call.params.company, call.params.id, {
      ...call.body,
      firstOn: plainDate(call.body.firstOn),
    });
    return c.done;
  });
  open(c.setBusinessRegular, async (call) => {
    const { userId } = signedIn(call);
    const { company, id } = call.params;
    const { body } = call;
    if (body.to === "pause")
      await regulars.pause(userId, company, id, body.until ? plainDate(body.until) : null);
    if (body.to === "go_on") await regulars.goOn(userId, company, id);
    if (body.to === "stop") await regulars.stop(userId, company, id);
    return c.done;
  });

  open(c.listBusinessBills, async (call) => {
    const p = await pages.invoices(signedIn(call).userId, call.params.company);
    return {
      bills: p.bills.map((b) => ({
        ...billView(b),
        shops: b.shops.map((s) => s.name),
        payHere: isOurs(b.bill),
      })),
      bank: { rateBps: p.bank.rateBps, mostCents: p.bank.most },
    };
  });
  open(c.getBusinessBill, async (call) => {
    const p = await pages.invoice(signedIn(call).userId, call.params.company, call.params.number);
    const { browserKey, scriptUrl } = app.payments;
    const canPay = isOurs(p.bill) && (p.bill.status === "open" || p.bill.status === "due") && p.total > 0;
    return {
      ...billView(p),
      ...itemsOf(p),
      company: { name: p.company.name, address: p.company.address, email: p.company.email },
      shops: p.shops.map((s) => ({ ...shopName(s), address: shopAddress(s), phone: s.phone })),
      payHere: isOurs(p.bill),
      howToPay: p.howToPay,
      payment: canPay ? { browserKey, scriptUrl } : null,
      bank: { rateBps: p.bank.rateBps, mostCents: p.bank.most },
      timeZone: p.shops[0]?.timeZone ?? "UTC",
    };
  });
  open(c.payBusinessBill, async (call) => {
    const { company, number } = call.params;
    const answer = await bills.pay(signedIn(call).userId, company, number, {
      cardToken: call.body.cardToken,
      total: cents(call.body.totalCents),
      returnUrl: `${app.config.webUrl}/business/${company}/invoices/${number}`,
    });
    return answer.status === "declined"
      ? { status: "declined" as const, because: answer.because as Because }
      : answer.status === "bank_asks"
        ? answer
        : { status: answer.status };
  });
  open(c.saidBillSent, async (call) => {
    await bills.saysSent(signedIn(call).userId, call.params.company, call.params.number);
    return c.done;
  });

  // ---- the roaster --------------------------------------------------------------------------------

  type Seen = { readonly order: WholesaleOrder; readonly company: Company };
  const forShop =
    (timeZone: string, statusOf: (id: string) => c.BusinessAccounts["accounts"][number]["status"] | null) =>
    ({ order, company }: Seen) => ({
      ...orderView(order, timeZone),
      company: { ...companyView(company), accountId: order.accountId, status: statusOf(order.accountId) },
    });

  open(c.listBusinessAccounts, async (call) => {
    const p = await pages.accounts(atWork(call).at.shopId);
    const view = forShop(
      p.shop.timeZone,
      (id) => p.accounts.find((a) => a.account.id === id)?.account.status ?? null,
    );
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
        status: a.account.status,
        broughtBy: a.account.broughtBy,
        pays: a.account.pays,
        payDays: a.account.payDays,
        usual: a.usual,
        owesCents: a.owes,
        newCertificate: a.certificate.isNew,
      })),
      asks: p.asks.map(view),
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
      status: a.status,
      broughtBy: a.broughtBy,
      rate: { nowBps: now, later: firstUntil && later !== now ? { from: firstUntil, bps: later } : null },
      pays: a.pays,
      payDays: a.payDays,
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
        until: p.certificate.until,
        counts: p.certificate.counts,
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
      orders: p.orders.map((o) => orderView(o, p.shop.timeZone)),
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
    const view = forShop(p.shop.timeZone, () => null);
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
      ...forShop(p.shop.timeZone, () => p.account.status)(p),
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
      mayGoOut: p.mayGoOut,
      undoUntil: isoOrNull(p.undoUntil),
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

  const shopBill = (b: BillWhole & { readonly mayRemind: boolean }) => ({
    ...billView(b),
    company: b.company.name,
    payHere: isOurs(b.bill),
    mayRemind: b.mayRemind,
    remindedAt: isoOrNull(b.bill.remindedAt),
  });
  open(c.listWholesaleBills, async (call) => {
    const p = await pages.billsOf(atWork(call).at.shopId);
    return { today: p.today, bills: p.bills.map(shopBill) };
  });
  open(c.getWholesaleBill, async (call) => {
    const p = await pages.billOf(atWork(call).at.shopId, call.params.number);
    const [part] = p.parts;
    const isPaidHere = isOurs(p.bill) && p.bill.status === "paid" && part;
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
