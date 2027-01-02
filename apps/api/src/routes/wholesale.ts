import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import {
  accountNow,
  type BillWhole,
  cents,
  daysBetween,
  isOwed,
  localTime,
  type MenuShop,
  type PlannedOrder,
  plainDate,
  type Supplier,
  weekday,
} from "@eightblocks/core";
import type { z } from "zod";
import type { Open } from "../open";
import { iso, sent } from "../views";
import { signedIn } from "./account";
import { fileIn } from "./shelf";
import {
  billView,
  companyView,
  creditView,
  grindOf,
  isOurs,
  itemsOf,
  linesOf,
  lineView,
  listView,
  orderView,
  shopAddress,
  stoppedView,
  takenOutView,
  typed,
} from "./wholesale-lines";

type Because = z.infer<typeof c.DeclineReason>;

const shopName = (s: MenuShop) => ({
  id: s.id,
  slug: s.slug,
  name: s.name,
  market: s.market.slug,
  timeZone: s.timeZone,
});

/** The business can pay it here now. */
const mayPay = (b: BillWhole): boolean => isOurs(b.bill) && isOwed(b.state) && b.total > 0;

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

export function wholesaleRoutes(open: Open, app: App) {
  const { companies, wholesaleOrders: orders, wholesaleBills: bills, wholesalePages: pages } = app;
  const { businessRegulars: regulars, clock } = app;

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
        state: accountNow(a.account),
        certificate: a.certificate.state,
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
          state: s.account && accountNow(s.account),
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
      running: p.running.map((r) => ({
        ...orderView(r.order, r.shop.timeZone, "company", clock.now()),
        shop: shopName(r.shop),
      })),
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
      ...orderView(p.order, p.shop.timeZone, "company", clock.now()),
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
      regular: p.regulars.map(({ regular: r, shop, state, stillComes, soldOut, over, sellsUntil }) => ({
        id: r.id,
        shop: shopName(shop),
        everyWeeks: r.everyWeeks,
        weekday: weekday(r.anchor),
        lines: linesOf(r, p.names).map((l) => ({
          ...l,
          state: {
            is: over.includes(l.rowId)
              ? ("over" as const)
              : soldOut.includes(l.rowId)
                ? ("sold_out" as const)
                : ("here" as const),
          },
        })),
        state: sent(state),
        stillComes,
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
        mayPay: mayPay(b),
      })),
      bank: { rateBps: p.bank.rateBps, mostCents: p.bank.most },
    };
  });

  open(c.getBusinessBill, async (call) => {
    const p = await pages.invoice(signedIn(call).userId, call.params.company, call.params.number);
    const { browserKey, scriptUrl } = app.payments;
    return {
      ...billView(p),
      ...itemsOf(p),
      company: { name: p.company.name, address: p.company.address, email: p.company.email },
      shops: p.shops.map((s) => ({ ...shopName(s), address: shopAddress(s), phone: s.phone })),
      payHere: isOurs(p.bill),
      howToPay: p.howToPay,
      payment: mayPay(p) ? { browserKey, scriptUrl } : null,
      bank: { rateBps: p.bank.rateBps, mostCents: p.bank.most },
      timeZone: p.shops[0]?.timeZone ?? "UTC",
    };
  });

  open(c.payBusinessBill, async (call) => {
    const { company, number } = call.params;
    const answer = await bills.pay(signedIn(call).userId, company, number, {
      cardToken: call.body.cardToken,
      total: cents(call.body.totalCents),
      returnUrl: `${app.config.webUrl}${paths.business(company, `invoices/${number}`)}`,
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
}
