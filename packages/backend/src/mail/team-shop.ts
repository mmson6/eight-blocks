import {
  atLocal,
  cashPage,
  certificateUntil,
  incomeTaxPage,
  type OpenNumbers,
  plainDate,
  salesTaxPage,
  weekPage,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import {
  type About,
  about,
  at,
  midnight,
  nameOf,
  people,
  quietly,
  type Rest,
  shopRow,
  type WriteTeam,
} from "./team-base";

// To the team of a shop: its devices, its people, its money, and dates (docs/JOBS_AND_MESSAGES.md, part 3).

export const tabletIsSilent: WriteTeam = async (context, a) => {
  const d = await context.trx
    .selectFrom("shop_device")
    .select(["id", "roastery_id", "place", "seen_at", "signed_out_at", "is_behind"])
    .where("id", "=", a.deviceId ?? "")
    .executeTakeFirst();
  if (!d || d.signed_out_at || d.is_behind) return [];
  // It is back.
  if (d.seen_at && context.now.getTime() - d.seen_at.getTime() < 2 * 60_000) return [];
  const shop = await shopRow(context, d.roastery_id ?? undefined);
  if (!shop || a.on !== shop.today) return [];
  return [
    at(shop, {
      key: `silent:${d.id}:${a.on}`,
      kind: "tablet_silent",
      words: w.teamNotices.tablet_is_silent({ place: d.place }),
      page: "/team/devices",
      audience: "leads",
      topic: null,
      phones: { sound: "once", until: midnight(shop) },
    }),
  ];
};
export const nobodyTaps = about((_, a) => ({
  key: `nobody_taps:${a.on}`,
  kind: "nobody_taps",
  words: w.teamNotices.nobody_taps({ people: 3 }),
  page: "/team/devices",
  audience: "leads",
  topic: null,
  phones: { sound: "once" },
}));
export const isItYou: WriteTeam = async (context, a) => {
  const ask = await context.trx
    .selectFrom("its_me as i")
    .innerJoin("shop_device as d", "d.id", "i.device_id")
    .select(["i.id", "i.user_id", "i.until", "i.answer", "d.roastery_id", "d.place", "d.kind", "d.platform"])
    .where("i.id", "=", a.askId ?? "")
    .executeTakeFirst();
  if (!ask || ask.answer || ask.until <= context.now) return [];
  const shop = await shopRow(context, ask.roastery_id ?? undefined);
  if (!shop) return [];
  const device = ask.kind === "phone" ? "phone" : ask.platform === "ios" ? "iPad" : "tablet";
  return [
    at(shop, {
      key: `its_me:${ask.id}`,
      kind: "its_me",
      words: w.teamNotices.is_it_you({ place: ask.place, device }),
      audience: "counter",
      person: ask.user_id,
      topic: null,
      phones: { sound: "once", urgent: true, until: ask.until },
      data: { ask: ask.id },
      inTheList: false,
    }),
  ];
};
/** A page goes to their own phone. A file with amounts goes only to their inbox. */
export const goOnHere: WriteTeam = async (context, a) => {
  const shop = await shopRow(context, a.shopId);
  if (!shop || a.what === "file") return [];
  const device = await context.trx
    .selectFrom("shop_device")
    .select("place")
    .where("user_id", "=", a.device ?? "")
    .executeTakeFirst();
  return [
    at(shop, {
      key: `go_on:${a.userId}:${a.at}`,
      kind: "go_on",
      words: w.teamNotices.go_on_here({ place: device?.place ?? null }),
      page: a.to ?? "",
      audience: "counter",
      person: a.userId ?? "",
      topic: null,
      phones: { sound: "once", until: new Date(context.now.getTime() + 3_600_000) },
      inTheList: false,
    }),
  ];
};
export const openTheAppOnce: WriteTeam = async (context, a) => {
  const d = await context.trx
    .selectFrom("device as d")
    .innerJoin("roastery_member as m", "m.user_id", "d.user_id")
    .select(["d.id", "d.user_id", "m.roastery_id"])
    .where("d.id", "=", a.deviceId ?? "")
    .where("d.warned_at", "is not", null)
    .limit(1)
    .executeTakeFirst();
  const shop = d && (await shopRow(context, d.roastery_id));
  if (!d || !shop) return [];
  return [
    at(shop, {
      key: `open_once:${d.id}:${a.on}`,
      kind: "open_once",
      words: w.teamNotices.open_the_app_once({ shop: shop.name }),
      audience: "counter",
      person: d.user_id,
      topic: null,
      phones: { sound: "none" },
      inTheList: false,
    }),
  ];
};
export const closesEarly = about(async (shop, a, context) => {
  const d = await context.trx
    .selectFrom("other_day")
    .select(["is_closed", "opens", "closes"])
    .where("roastery_id", "=", shop.id)
    .where("day", "=", plainDate(a.on ?? shop.today))
    .executeTakeFirst();
  if (!d || a.on !== shop.today || (!d.is_closed && d.closes === null && d.opens === null)) return null;
  const { n } = await context.trx
    .selectFrom("orders as o")
    .select(people.as("n"))
    .where("o.roastery_id", "=", shop.id)
    .where("o.status", "=", "ready")
    .where("o.is_test", "=", false)
    .executeTakeFirstOrThrow();
  return {
    key: `other_hours:${a.on}:${a.at}`,
    kind: "closes_early",
    words: w.teamNotices.closes_early({
      who: (await nameOf(context, a.by)) ?? "Somebody",
      closes: d.closes === null ? null : atLocal(shop.today, d.closes, shop.timeZone).toISOString(),
      people: Number(n),
      ...shop,
    }),
    page: "/days/off",
    audience: "leads",
    topic: "happened",
    phones: { sound: "once", until: midnight(shop) },
    notFor: a.notFor ?? null,
  };
});
export const payout =
  (words: () => w.NoticeWords, isStill: (status: string) => boolean): WriteTeam =>
  async (context, a) => {
    const p = await context.trx
      .selectFrom("payout as p")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["p.id", "p.roastery_id", "p.status", "p.tries"])
      // The money of somebody who has sold the roastery goes to their bank. The team has nothing to do with it.
      .whereRef("r.stripe_account_id", "=", "p.stripe_account_id")
      .where("p.id", "=", a.payoutId ?? "")
      .executeTakeFirst();
    const shop = p && isStill(p.status) ? await shopRow(context, p.roastery_id) : null;
    return p && shop
      ? [
          at(shop, {
            key: `payout:${p.id}:${p.tries}:${p.status === "failed" ? "back" : "out"}`,
            kind: "payout",
            words: words(),
            page: `/payouts/${p.id}`,
            audience: "leads",
            topic: "payout",
            phones: quietly,
          }),
        ]
      : [];
  };
export const someoneAsks: WriteTeam = async (context, a) => {
  const r = await context.trx
    .selectFrom("access_request as q")
    .select(["q.id", "q.roastery_id", "q.answered_at", "q.person_name", "q.email"])
    .where("q.claim_id", "=", a.claimId ?? "")
    .executeTakeFirst();
  const shop = r && !r.answered_at ? await shopRow(context, r.roastery_id) : null;
  return r && shop
    ? [
        at(shop, {
          key: `asks:${r.id}`,
          kind: "team",
          words: w.teamNotices.asks_to_join({ name: r.person_name || r.email }),
          page: "/team",
          audience: "owner",
          topic: null,
          phones: { sound: "none" },
          data: { request: r.id },
        }),
      ]
    : [];
};
export const wantsAnInvite: WriteTeam = async (context, a) => {
  const i = await context.trx
    .selectFrom("staff_invite")
    .select(["id", "roastery_id", "email", "accepted_at", "taken_back_at"])
    .where("id", "=", a.inviteId ?? "")
    .executeTakeFirst();
  const shop = i && !i.accepted_at && !i.taken_back_at ? await shopRow(context, i.roastery_id) : null;
  return i && shop
    ? [
        at(shop, {
          key: `invite_wanted:${i.id}:${a.day}`,
          kind: "team",
          words: w.teamNotices.wants_an_invite({ email: i.email }),
          page: "/team",
          audience: "owner",
          topic: null,
          phones: { sound: "none" },
        }),
      ]
    : [];
};
/** "It went out" was not pressed, and without it nothing stands on an invoice. The first of the day names the business. */
export const cafeForgotten: WriteTeam = async (context, a) => {
  const shop = await shopRow(context, a.roasteryId);
  if (!shop || !a.at) return [];
  const o = await context.trx
    .selectFrom("wholesale_order as o")
    .innerJoin("company as c", "c.id", "o.company_id")
    .select(["o.number", "c.name"])
    .where("o.roastery_id", "=", shop.id)
    .where("o.status", "=", "placed")
    .where("o.asked_out_at", "=", new Date(a.at))
    .orderBy("o.number")
    .executeTakeFirst();
  return o
    ? [
        at(shop, {
          key: `business_out:${shop.id}:${a.at}`,
          kind: "business",
          words: w.teamNotices.did_the_cafe_get_it({ company: o.name }),
          page: `/wholesale/orders/${o.number}`,
          audience: "leads",
          topic: "forgotten",
          phones: quietly,
        }),
      ]
    : [];
};
export const certificateEnds: WriteTeam = async (context, a) => {
  const c = await context.trx
    .selectFrom("wholesale_account as a")
    .innerJoin("company as c", "c.id", "a.company_id")
    .select(["a.id", "a.roastery_id", "a.certificate_from", "a.told_end_of", "c.name"])
    .where("a.id", "=", a.accountId ?? "")
    .executeTakeFirst();
  // A new one has its own day.
  if (!c?.certificate_from || c.certificate_from !== c.told_end_of) return [];
  const shop = await shopRow(context, c.roastery_id);
  const on = certificateUntil(c.certificate_from);
  return shop
    ? [
        at(shop, {
          key: `certificate:${c.id}:${on}`,
          kind: "business",
          words: w.teamNotices.certificate_ends({ ...shop, company: c.name, on }),
          page: `/wholesale/accounts/${c.id}`,
          audience: "leads",
          topic: "happened",
          phones: quietly,
        }),
      ]
    : [];
};
/** What only the owner's numbers know. They say it as long as it is true, like the email beside it. */
const fromNumbers =
  (
    page: (n: OpenNumbers, a: About) => Promise<Omit<Rest, "kind" | "audience" | "phones"> | null>,
    o: { readonly kind: string },
  ): WriteTeam =>
  async (context, a) => {
    const shop = await shopRow(context, a.shopId);
    if (!shop) return [];
    const one = await context.numbers({ who: { kind: "numbers" }, shopId: shop.id }, (n) => page(n, a));
    return one ? [at(shop, { ...one, kind: o.kind, audience: "leads", phones: quietly })] : [];
  };
const zoneOf = (n: OpenNumbers) => ({ timeZone: n.shop.timeZone, today: n.today });
export const weekReady = fromNumbers(
  async (n, a) => {
    const week = await weekPage(n, plainDate(a.week ?? ""));
    return week?.complete
      ? {
          key: `week:${a.week}`,
          words: w.teamNotices.week_is_ready({ things: week.steps.length }),
          page: `/review?week=${a.week}`,
          topic: "week",
        }
      : null;
  },
  { kind: "week" },
);
export const orderGreen = fromNumbers(
  async (n, a) => {
    const lotId = a.lot_id ?? "";
    // Ordered in the meantime: then there is nothing to say.
    if (n.desk.bought.some((b) => b.lotId === lotId && b.arrivedOn === null)) return null;
    const order = n.orders().find((o) => o.lines.some((l) => l.lotId === lotId));
    return order
      ? {
          key: `green:${lotId}:${a.by}`,
          words: w.teamNotices.order_green({ ...zoneOf(n), name: n.lotWord(lotId), by: order.by }),
          page: `/ahead/green/order?lot=${lotId}`,
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
export const taxDate = fromNumbers(
  async (n, a) => {
    if (a.income_due) {
      const { next } = incomeTaxPage(n);
      return next && next.dueOn === a.income_due && next.needed > 0
        ? {
            key: `income_tax:${next.dueOn}`,
            words: w.teamNotices.tax_is_due({ ...zoneOf(n), on: next.dueOn, what: "income" }),
            page: "/tax/income",
            topic: "money",
          }
        : null;
    }
    const page = await salesTaxPage(n, plainDate(a.from ?? ""));
    return page.ready && !page.filed
      ? {
          key: `sales_tax:${page.from}${a.last_day ? ":last" : ""}`,
          words: w.teamNotices.tax_is_due({ ...zoneOf(n), on: page.dueOn, what: "sales" }),
          page: `/tax?from=${page.from}`,
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
export const bankLow = fromNumbers(
  async (n, a) => {
    const page = await cashPage(n);
    return page.ready && page.now.lowest.balance < page.floor
      ? {
          key: `bank_low:${a.on}`,
          words: w.teamNotices.bank_gets_low({ ...zoneOf(n), on: page.now.lowest.on }),
          page: "/ahead/cash",
          topic: "money",
        }
      : null;
  },
  { kind: "money" },
);
/** A paper that was forwarded to the address of the shop. Somebody may have said yes to it already. */
export const invoiceCame = fromNumbers(
  async (n, a) =>
    n.desk.receipts.some((p) => p.id === a.receiptId)
      ? {
          key: `paper:${a.receiptId}`,
          words: w.teamNotices.invoice_came(),
          page: `/costs/receipts/${a.receiptId}`,
          topic: "money",
        }
      : null,
  { kind: "money" },
);
