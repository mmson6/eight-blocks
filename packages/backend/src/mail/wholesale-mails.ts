import { makeTx, shopPeople } from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  accountNow,
  addDays,
  type BillWhole,
  type BusinessOrderNow,
  billNow,
  businessOrderIsOver,
  businessOrderIsToGo,
  businessOrderNow,
  type Company,
  certificateNow,
  certificateUntil,
  companyInviteWord,
  hasNewerCertificate,
  invoiceNow,
  isAfterLastDay,
  leftOutOf,
  localTime,
  type MenuShop,
  SYSTEM,
  stoppedIn,
  type Tx,
  type WholesaleLine,
  type WholesaleOrder,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";

// Emails about orders and bills of businesses (docs/WHOLESALE.md). Everything goes to the address that the company gave for it, also
// when nobody of it has an account here.

const TEAM = ["owner", "manager"] as const;
const txOf = ({ trx, clock, secrets }: MailContext): Tx => makeTx(trx, SYSTEM, clock, secrets);

interface Behind {
  readonly tx: Tx;
  readonly company: Company;
  readonly shop: MenuShop;
}
interface BehindOrder extends Behind {
  readonly order: WholesaleOrder;
  readonly state: BusinessOrderNow;
}

async function behind(context: MailContext, companyId: string, shopId: string): Promise<Behind | null> {
  const tx = txOf(context);
  const company = await tx.wholesale.company({ id: companyId });
  const [shop] = await tx.shopping.shops([shopId]);
  return company && shop ? { tx, company, shop } : null;
}
async function orderOf(context: MailContext, order: WholesaleOrder | null): Promise<BehindOrder | null> {
  const b = order && (await behind(context, order.companyId, order.shopId));
  return b && { ...b, order, state: businessOrderNow(order, context.now, b.shop.timeZone, "company") };
}
const orderBehind = async (context: MailContext, id: string | undefined): Promise<BehindOrder | null> =>
  orderOf(context, id ? await txOf(context).wholesale.order({ id }) : null);

/** Its own page. Somebody who has never been here gets the invitation instead, which leads there. */
async function companyFor(
  context: MailContext,
  tx: Tx,
  company: Company,
  page: string,
): Promise<mails.CompanyInMail> {
  const base = `${context.config.webUrl}${paths.business()}`;
  if ((await tx.wholesale.people(company.id)).length > 0)
    return { name: company.name, joined: true, url: `${base}/${company.slug}${page}` };
  const [invite] = await tx.wholesale.invitations(company.id);
  return {
    name: company.name,
    joined: false,
    url: invite ? `${base}/join/${context.secrets.sign(companyInviteWord(invite.id))}` : base,
  };
}

const orderIn = (
  { now, config }: MailContext,
  { order: o, company, shop }: Pick<BehindOrder, "order" | "company" | "shop">,
  side: "company" | "shop" = "company",
): mails.BusinessOrderInMail => ({
  number: o.number,
  kind: o.kind,
  lines: o.lines.map((l) => ({ name: l.name, bags: l.bags, priceCents: l.price })),
  coffeeCents: o.coffee,
  taxCents: o.tax,
  roastOn: o.roastOn,
  goesOutOn: o.goesOutOn,
  getsThere: o.getsThere,
  openUntil: o.openUntil && o.openUntil > now ? o.openUntil.toISOString() : null,
  event: o.event,
  words: o.words,
  shop: shop.name,
  company: company.name,
  timeZone: shop.timeZone,
  today: localTime(now, shop.timeZone).day,
  url:
    side === "shop"
      ? `${config.webUrl}${paths.shop(shop.slug, `wholesale/orders/${o.number}`)}`
      : `${config.webUrl}${paths.business(company.slug, `orders/${o.number}`)}`,
});

const whyOff = ({ state }: BehindOrder): string | null => (state.is === "called_off" ? state.because : null);

/** One email to the company about one of its orders. Null: it is not true anymore. */
const aboutOrder =
  (
    key: (o: WholesaleOrder, about: Readonly<Record<string, string>>) => string,
    write: (
      b: BehindOrder,
      about: Readonly<Record<string, string>>,
      o: { readonly company: mails.CompanyInMail; readonly order: mails.BusinessOrderInMail },
    ) => Promise<mails.Mail | null> | mails.Mail | null,
    o: { readonly page?: string | ((b: BehindOrder) => string); readonly atOnce?: true } = {},
  ): WriteMail =>
  async (context, about): Promise<Outgoing[]> => {
    const b = await orderBehind(context, about.orderId);
    if (!b) return [];
    const page = typeof o.page === "function" ? o.page(b) : o.page;
    const company = await companyFor(context, b.tx, b.company, page ?? `/orders/${b.order.number}`);
    const mail = await write(b, about, { company, order: orderIn(context, b) });
    if (!mail) return [];
    return [
      {
        to: b.company.email,
        key: key(b.order, about),
        timeZone: b.shop.timeZone,
        ...(o.atOnce ? { atOnce: true as const } : {}),
        mail,
      },
    ];
  };

const businessInvite: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const invite = await tx.wholesale.invitation(about.inviteId ?? "");
  const company = invite && (await tx.wholesale.company({ id: invite.companyId }));
  if (!invite || !company || invite.acceptedAt) return [];
  const [shop] = invite.fromShop ? await tx.shopping.shops([invite.fromShop]) : [];
  const by = (await tx.wholesale.people(company.id)).find((p) => p.userId === invite.invitedBy);
  return [
    {
      to: invite.email,
      key: `business_invite:${invite.id}`,
      timeZone: (await tx.wholesale.settings(company.marketId)).timeZone,
      atOnce: true,
      mail: mails.businessInvite({
        company: company.name,
        shop: shop?.name ?? null,
        person: by?.name ? w.firstName(by.name) : null,
        url: `${context.config.webUrl}${paths.businessJoin(context.secrets.sign(companyInviteWord(invite.id)))}`,
      }),
    },
  ];
};

const businessOrdered: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const numbers = (about.numbers ?? "").split(" ").filter(Boolean);
  const all: BehindOrder[] = [];
  for (const number of numbers) {
    const b = await orderOf(context, await tx.wholesale.order({ number }));
    if (b && !businessOrderIsOver(b.state)) all.push(b);
  }
  const [first] = all;
  if (!first) return [];
  return [
    {
      to: first.company.email,
      key: `business_ordered:${numbers.join("+")}:${about.changed ?? "new"}`,
      timeZone: first.shop.timeZone,
      atOnce: true,
      mail: mails.businessOrdered(
        await companyFor(
          context,
          tx,
          first.company,
          all.length === 1 ? `/orders/${first.order.number}` : "/order",
        ),
        all.map((b) => orderIn(context, b)),
        {
          changed: about.changed !== undefined,
          typed: first.order.placedBy === null,
          asks: all.filter((b) => b.state.is === "asked").map((b) => w.shortShop(b.shop.name)),
        },
      ),
    },
  ];
};

const businessAccount: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const account = await tx.wholesale.account({ id: about.accountId ?? "" });
  const b = account && (await behind(context, account.companyId, account.shopId));
  const state = account && accountNow(account);
  if (!b || !state || state.is === "asked") return [];
  const orders = (await tx.wholesale.orders({ accountId: account.id, statuses: ["placed"] })).filter(
    (o) => o.kind !== "regular",
  );
  return [
    {
      to: b.company.email,
      key: `business_account:${account.id}:${state.is}:${account.openedAt?.getTime() ?? 0}`,
      timeZone: b.shop.timeZone,
      mail: mails.businessAccount(
        await companyFor(context, tx, b.company, state.is === "open" ? "/order" : "/roasters"),
        {
          shop: b.shop.name,
          state,
          words: about.words ?? null,
          orders: state.is === "open" ? orders.map((order) => orderIn(context, { ...b, order })) : [],
        },
      ),
    },
  ];
};

const businessAnswer: WriteMail = aboutOrder(
  (o) => `business_answer:${o.id}:${o.status}`,
  async (b, about, { company, order }) => {
    const { is } = b.state;
    if (is === "asked" || is === "called_off") return null;
    const said = is === "no_answer" ? "nothing" : is === "declined" ? "no" : "yes";
    const page =
      said === "yes" ? company : { ...company, url: company.url.replace(/\/orders\/.*$/, "/roasters") };
    return mails.businessAnswer(page, order, { said, words: about.words ?? null });
  },
);

const businessOut: WriteMail = aboutOrder(
  (o) => `business_out:${o.id}:${o.outAt?.getTime() ?? 0}`,
  async (b, _, { company, order }) => {
    // Taken back within ten minutes.
    if (b.state.is !== "went_out") return null;
    const bill = b.order.billId ? await b.tx.wholesale.bill({ id: b.order.billId }) : null;
    // A roast can be stopped in these minutes, and then "Do not serve it" is what they have to read.
    const bad = (await stoppedIn(b.tx, b.order)).map((s) => s.line);
    const lines = b.order.lines.filter((l) => !bad.includes(l));
    if (lines.length === 0) return null;
    const off = await b.tx.wholesale.credits({ orderId: b.order.id });
    const less = (what: "coffee" | "tax") => off.reduce((n, k) => n + k[what], 0);
    return mails.businessOut(
      company,
      {
        ...order,
        lines: order.lines.filter((_l, i) => !bad.includes(b.order.lines[i] as WholesaleLine)),
        coffeeCents: order.coffeeCents - less("coffee"),
        taxCents: order.taxCents - less("tax"),
      },
      { tracking: b.order.tracking, bill: bill?.number ?? null, without: bad.map((l) => l.name) },
    );
  },
);

/** At once, day and night: they may be serving it this minute. */
const businessStopped: WriteMail = aboutOrder(
  // They can have it after all, though they have read that it does not come.
  (o, about) => `business_stopped:${o.id}:${about.stopId}${about.what === "out" ? "" : ":stays"}`,
  async (b, about, { company, order }) => {
    const stop = await b.tx.stops.get(about.stopId ?? "");
    if (stop.reopenedAt) return null;
    // It had left before the stop, and another letter says so.
    if (about.what !== "out" && b.state.is === "went_out" && b.order.takenOut.length === 0) return null;
    return mails.businessStopped(company, order, {
      coffee: about.coffee ?? "",
      roastedOn: stop.roastedOn,
      safety: stop.kind === "safety",
      message: stop.message,
      // Everything else in it can be stopped as well by the time of this letter.
      what:
        about.what === "all" || (about.what === "part" && businessOrderIsOver(b.state))
          ? "all"
          : about.what === "part"
            ? "part"
            : "out",
      offCents: Number(about.cents ?? 0),
      next: about.next === "yes",
    });
  },
  { atOnce: true, page: (b) => (businessOrderIsOver(b.state) ? "/order" : `/orders/${b.order.number}`) },
);

/** The roast is fine after all, and they have put it aside. */
const businessFineAgain: WriteMail = aboutOrder(
  (o, about) => `business_fine_again:${o.id}:${about.stopId}`,
  async (b, about, { company, order }) => {
    const stop = await b.tx.stops.get(about.stopId ?? "");
    const line = b.order.lines.find((l) => l.productId === stop.productId);
    if (!line || !stop.reopenedAt) return null;
    return mails.businessFineAgain(company, order, {
      coffee: line.name,
      roastedOn: stop.roastedOn,
      safety: stop.kind === "safety",
    });
  },
  { atOnce: true },
);

const businessTakenOff: WriteMail = aboutOrder(
  (o, about) => `business_taken_off:${o.id}:${about.at}`,
  async (b, about, { company, order }) => {
    const credits = await b.tx.wholesale.credits({ orderId: b.order.id });
    const credit = credits.find((k) => k.givenAt.toISOString() === about.at);
    if (!credit) return null;
    const bill = credit.billId ? await b.tx.wholesale.bill({ id: credit.billId }) : null;
    return mails.businessTakenOff(company, order, {
      amountCents: credit.coffee + credit.tax,
      because: credit.because,
      next: about.next === "yes",
      bill: bill?.number ?? null,
    });
  },
  { page: "/invoices" },
);

/** What stands on a bill, as an email shows it. */
export async function billInMail(
  context: MailContext,
  tx: Tx,
  bill: BillWhole["bill"],
): Promise<mails.BillInMail | null> {
  const company = await tx.wholesale.company({ id: bill.companyId });
  if (!company) return null;
  const { orders, credits, parts, total } = await billNow(tx, bill);
  const shops = await tx.shopping.shops(parts.map((p) => p.shopId));
  const { timeZone } = await tx.wholesale.settings(company.marketId);
  const today = localTime(context.now, timeZone).day;
  const [only] = shops;
  const nameOf = (id: string) =>
    bill.shopId === null && shops.length > 1
      ? `, ${w.shortShop(shops.find((s) => s.id === id)?.name ?? "")}`
      : "";
  const offer = bill.shopId ? await tx.wholesale.offer(bill.shopId) : null;
  const state = invoiceNow(bill, today);
  return {
    number: bill.number,
    name: w.billName({ month: bill.month, state: { is: "due" }, issuedOn: bill.issuedOn }),
    totalCents: total,
    taxCents: parts.reduce((n, p) => n + p.tax, 0),
    dueOn: bill.dueOn,
    today,
    late: state.is === "late" ? state.days : 0,
    items: [
      ...orders.map((o) => ({
        label: `${o.outAt ? `${w.monthDay(localTime(o.outAt, timeZone).day)}: ` : ""}${w.poundsList(o.lines)}${nameOf(o.shopId)}`,
        amountCents: o.coffee,
      })),
      ...credits.map((k) => ({ label: `Taken off order ${k.number}`, amountCents: -k.coffee })),
    ],
    shop: bill.shopId ? (only?.name ?? "the roaster") : null,
    howToPay: offer?.howToPay ?? null,
  };
}

const businessBill: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const bill = await tx.wholesale.bill({ id: about.billId ?? "" });
  const company = bill && (await tx.wholesale.company({ id: bill.companyId }));
  if (!bill || !company) return [];
  const what = about.what as "new" | "late" | "paid" | "failed";
  const { timeZone } = await tx.wholesale.settings(company.marketId);
  const state = invoiceNow(bill, localTime(context.now, timeZone).day);
  // Paid, or taken back, since we wanted to write.
  if (what === "paid" ? state.is !== "paid" : state.is !== "due" && state.is !== "late") return [];
  const inMail = await billInMail(context, tx, bill);
  if (!inMail) return [];
  return [
    {
      to: company.email,
      key: `business_bill:${bill.id}:${what}:${about.at ?? ""}`,
      timeZone,
      mail: mails.businessBill(await companyFor(context, tx, company, `/invoices/${bill.number}`), inMail, {
        what,
        paidWith: state.is === "paid" ? state.with : null,
      }),
    },
  ];
};

// ---- to the roaster --------------------------------------------------------------------------------

async function toShop(
  context: MailContext,
  shop: MenuShop,
  key: string,
  mail: mails.Mail,
): Promise<Outgoing[]> {
  const people = await shopPeople(context.trx, shop.id, TEAM);
  return people.map((p) => ({ to: p.email, key, timeZone: shop.timeZone, mail }));
}
const pageOf = ({ config }: MailContext, shop: MenuShop, page: string): string =>
  `${config.webUrl}${paths.shop(shop.slug, "wholesale")}${page}`;

const wholesaleAsked: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const order = about.orderId ? await tx.wholesale.order({ id: about.orderId }) : null;
  const account = await tx.wholesale.account({ id: order?.accountId ?? about.accountId ?? "" });
  const b = account && (await behind(context, account.companyId, account.shopId));
  if (!b) return [];
  const state = order && businessOrderNow(order, context.now, b.shop.timeZone, "shop");
  const now = accountNow(account);
  if ((state ?? now).is !== "asked") return [];
  return toShop(
    context,
    b.shop,
    `wholesale_asked:${order?.id ?? account.id}:${order?.roastId ?? ""}`,
    mails.wholesaleAsked({
      company: b.company.name,
      kind: b.company.kind,
      drinkers: b.company.drinkers,
      isNew: now.is !== "open",
      again: about.again === "yes",
      order: order && orderIn(context, { ...b, order }, "shop"),
      words: order?.words ?? account.askedWords,
      url:
        order && !(state?.is === "asked" && state.withAccount)
          ? pageOf(context, b.shop, `/orders/${order.number}`)
          : pageOf(context, b.shop, `/accounts/${account.id}`),
    }),
  );
};

const wholesaleNotAnyMore: WriteMail = async (context, about) => {
  const b = await orderBehind(context, about.orderId);
  if (!b) return [];
  return toShop(
    context,
    b.shop,
    `wholesale_not_any_more:${b.order.id}`,
    mails.wholesaleNotAnyMore({ ...orderIn(context, b, "shop"), url: pageOf(context, b.shop, "/week") }),
  );
};

const wholesaleCertificate: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const account = await tx.wholesale.account({ id: about.accountId ?? "" });
  if (!account) return [];
  const b = await behind(context, account.companyId, account.shopId);
  if (!b?.company.certificate || b.company.certificate.key === account.certificateKey) return [];
  return toShop(
    context,
    b.shop,
    `wholesale_certificate:${account.id}:${about.at}`,
    mails.wholesaleCertificate({
      company: b.company.name,
      url: pageOf(context, b.shop, `/accounts/${account.id}`),
    }),
  );
};

const wholesaleCertificateEnds: WriteMail = async (context, about) => {
  const account = await txOf(context).wholesale.account({ id: about.accountId ?? "" });
  const b = account && (await behind(context, account.companyId, account.shopId));
  // A new one has its own day, and ends in three years.
  if (!b || !account.certificateFrom || account.certificateFrom !== account.toldEndOf) return [];
  return toShop(
    context,
    b.shop,
    `wholesale_certificate_ends:${account.id}:${account.certificateFrom}`,
    mails.wholesaleCertificateEnds({
      company: b.company.name,
      until: certificateUntil(account.certificateFrom),
      hasNewer: hasNewerCertificate(b.company, account),
      url: pageOf(context, b.shop, `/accounts/${account.id}`),
    }),
  );
};

const businessCertificateEnds: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const company = await tx.wholesale.company({ id: about.companyId ?? "" });
  if (!company) return [];
  const accounts = (await tx.wholesale.accounts({ companyId: company.id })).filter(
    (a) => a.status === "open",
  );
  const shops = await tx.shopping.shops(accounts.map((a) => a.shopId));
  const at = accounts.flatMap((a) => {
    const shop = shops.find((s) => s.id === a.shopId);
    if (!shop || !a.certificateFrom) return [];
    const today = localTime(context.now, shop.timeZone).day;
    const o = { from: a.certificateFrom, hasNewer: hasNewerCertificate(company, a) };
    const now = certificateNow(o, today);
    return now.is === "ends_soon" ? [{ shop: shop.name, until: now.until, timeZone: shop.timeZone }] : [];
  });
  const [first] = at;
  // They have sent a new one meanwhile.
  if (!first) return [];
  return [
    {
      to: company.email,
      key: `business_certificate_ends:${company.id}:${about.at}`,
      timeZone: first.timeZone,
      mail: mails.businessCertificateEnds(await companyFor(context, tx, company, "/details"), { at }),
    },
  ];
};

const wholesaleMoney: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const bill = await tx.wholesale.bill({ id: about.billId ?? "" });
  if (!bill?.shopId) return [];
  const b = await behind(context, bill.companyId, bill.shopId);
  const today = b && localTime(context.now, b.shop.timeZone).day;
  if (!b || !today || invoiceNow(bill, today).is !== "on_its_way") return [];
  const { total } = await billNow(tx, bill);
  return toShop(
    context,
    b.shop,
    `wholesale_money:${bill.id}:${about.at}`,
    mails.wholesaleMoney({
      company: b.company.name,
      number: bill.number,
      totalCents: total,
      url: pageOf(context, b.shop, `/invoices/${bill.number}`),
    }),
  );
};

const wholesaleForgotten: WriteMail = async (context, about) => {
  const tx = txOf(context);
  const shopId = about.roasteryId ?? "";
  const waiting = (await tx.wholesale.orders({ shopId, statuses: ["placed"] })).filter(
    (o) => o.askedOutAt !== null,
  );
  const known = (await Promise.all(waiting.map((o) => orderOf(context, o)))).flatMap((b) => (b ? [b] : []));
  const [first] = known;
  // Somebody has pressed it meanwhile.
  if (!first) return [];
  return toShop(
    context,
    first.shop,
    `wholesale_forgotten:${shopId}:${about.at}`,
    mails.wholesaleForgotten({
      orders: known.map((b) => orderIn(context, b, "shop")),
      url: `${context.config.webUrl}${paths.shop(first.shop.slug)}`,
    }),
  );
};

export const wholesaleMails = {
  business_invite: businessInvite,
  business_ordered: businessOrdered,
  business_account: businessAccount,
  business_answer: businessAnswer,
  business_moved: aboutOrder(
    (o, about) => `business_moved:${o.id}:${about.at}`,
    (b, about, { company, order }) =>
      businessOrderIsToGo(b.state)
        ? mails.businessMoved(company, order, {
            was: about.was || null,
            what: about.what === "pickup" ? "pickup" : "roast",
          })
        : null,
  ),
  business_called_off: aboutOrder(
    (o) => `business_called_off:${o.id}`,
    (b, _, { company, order }) =>
      b.state.is === "called_off"
        ? mails.businessCalledOff(company, order, {
            because: b.state.because,
            byShop: b.state.by === "roastery",
          })
        : null,
    { page: (b) => (whyOff(b) === "gone" ? "/regular" : "/order") },
  ),
  business_out: businessOut,
  business_soon: aboutOrder(
    (o) => `business_soon:${o.id}`,
    async (b, _, { company, order }) => {
      if (!businessOrderIsToGo(b.state)) return null;
      const regular = b.order.regularId ? await b.tx.wholesale.regular(b.order.regularId) : null;
      const lastDay = await b.tx.notices.lastOrderOn(b.order.shopId);
      const after = b.order.plannedOn && regular && addDays(b.order.plannedOn, 7 * regular.everyWeeks);
      const isLast = after && isAfterLastDay(lastDay, { day: after, closes: null }, b.shop.timeZone);
      return mails.businessSoon(company, order, {
        missing: regular ? await leftOutOf(b.tx, regular, b.order) : [],
        lastDay: isLast ? lastDay : null,
      });
    },
    { page: "/regular" },
  ),
  business_skipped: aboutOrder(
    (o) => `business_skipped:${o.id}`,
    (b, _, { company, order }) =>
      mails.businessSkipped(company, order, {
        plannedOn: b.order.plannedOn ?? order.today,
        because: whyOff(b),
      }),
    { page: (b) => (whyOff(b) === "gone" ? "/regular" : "/order") },
  ),
  business_stopped: businessStopped,
  business_fine_again: businessFineAgain,
  business_taken_off: businessTakenOff,
  business_bill: businessBill,
  business_certificate_ends: businessCertificateEnds,
  wholesale_asked: wholesaleAsked,
  wholesale_not_any_more: wholesaleNotAnyMore,
  wholesale_certificate: wholesaleCertificate,
  wholesale_certificate_ends: wholesaleCertificateEnds,
  wholesale_money: wholesaleMoney,
  wholesale_forgotten: wholesaleForgotten,
} satisfies Record<string, WriteMail>;
