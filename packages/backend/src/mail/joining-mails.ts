import {
  cameToNothing,
  IS_INVOICE,
  loadMenu,
  loadShops,
  loadTypedIn,
  makeTx,
  shopPeople,
} from "@eightblocks/adapters";
import { paths } from "@eightblocks/contracts/paths";
import {
  addDays,
  atLocal,
  CLAIM_CODE_MINUTES,
  claimNumbers,
  DETAILS_ANSWER_DAYS,
  feesToSign,
  LEADS,
  lastPayoutDay,
  leavesNow,
  licenseOf,
  linkOf,
  localTime,
  OUR_TIME_ZONE,
  type PlainDate,
  PREPARED_DAYS,
  plainDate,
  preparedLink,
  type SetupRecord,
  stateOfPrepared,
  type TeamRole,
  weekPaidIn,
} from "@eightblocks/core";
import * as mails from "@eightblocks/emails";
import * as w from "@eightblocks/words";
import { sql } from "kysely";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";
import { shopUrl } from "./order-mails";

// Claims, the team, opening, staying open and the money of a shop (docs/JOBS_AND_MESSAGES.md, "To an owner").

const OWNERS = ["owner"] as const;

const setupOf = (context: MailContext, id: string): Promise<SetupRecord> =>
  makeTx(context.trx, { kind: "system" }, context.clock, context.secrets).setups.get(id);

/** One email for each of them, all with the same words. */
async function toTeam(
  context: MailContext,
  shop: { readonly id: string; readonly timeZone: string },
  roles: readonly TeamRole[],
  key: string,
  mail: mails.Mail,
): Promise<Outgoing[]> {
  const people = await shopPeople(context.trx, shop.id, roles);
  return people.map((p) => ({ to: p.email, key, timeZone: shop.timeZone, mail }));
}

const claimOf = (context: MailContext, id: string | undefined) =>
  makeTx(context.trx, { kind: "system" }, context.clock, context.secrets).claims.get(id ?? "");

/** The code is made here, in the moment in which it leaves. The outbox never held it. */
const claimCode: WriteMail = async (context, about) => {
  const claim = await claimOf(context, about.claimId);
  const to = claim.listing.contactEmail;
  // Only the newest press writes, so the code in the inbox is always the one that works.
  if (claim.status !== "pending" || claim.method !== "email_code" || !to) return [];
  if (String(claim.sends) !== about.round) return [];
  const code = claimNumbers(context.secrets, claim.id, about.round);
  await context.note((trx) =>
    makeTx(trx, { kind: "system" }, context.clock, context.secrets).claims.codeSent(claim.id, {
      hash: context.secrets.fingerprint(`${claim.id}:${code}`),
      until: new Date(context.now.getTime() + CLAIM_CODE_MINUTES * 60_000),
      to,
    }),
  );
  return [
    {
      to,
      key: `claim_code:${claim.id}:${about.round}`,
      atOnce: true,
      timeZone: claim.listing.market.timeZone,
      mail: mails.claimCode({ shop: claim.listing.name, code }),
    },
  ];
};

const pageIsYours: WriteMail = async (context, about) => {
  const claim = await claimOf(context, about.claimId);
  const { listing } = claim;
  const zone = listing.market.timeZone;
  const today = localTime(context.now, zone).day;
  const lastMonth = addDays(plainDate(`${today.slice(0, 7)}-01`), -1);
  const { rows } = await sql<{ seen: number; asked: number }>`
    select (select count(*)::int from listing_event e where e.listing_id = ${listing.id}::uuid and e.kind = 'view'
              and e.occurred_at >= ${atLocal(plainDate(`${lastMonth.slice(0, 7)}-01`), 0, zone)}
              and e.occurred_at < ${atLocal(addDays(lastMonth, 1), 0, zone)}) as seen,
           (select count(*)::int from waitlist n where n.listing_id = ${listing.id}::uuid) as asked`.execute(
    context.trx,
  );
  return [
    {
      to: claim.email,
      key: `page_is_yours:${claim.id}`,
      atOnce: true,
      timeZone: zone,
      mail: mails.pageIsYours({
        shop: listing.name,
        seen: rows[0]?.seen ?? 0,
        month: w.monthName(lastMonth, today),
        asked: rows[0]?.asked ?? 0,
        pageUrl: shopUrl(context, listing.slug, "/page"),
        setupUrl: shopUrl(context, listing.slug, "/open"),
        wrongUrl: `${context.config.webUrl}${paths.wrong(listing.market.slug, listing.slug)}`,
      }),
    },
  ];
};

const someoneAsks: WriteMail = async (context, about) => {
  const claim = await claimOf(context, about.claimId);
  const { asked, listing } = claim;
  if (!asked || asked.answer || !listing.roasteryId) return [];
  const zone = listing.market.timeZone;
  const answerBy = new Date(asked.at.getTime() + claim.rules.ownerAnswerDays * 86_400_000);
  return toTeam(
    context,
    { id: listing.roasteryId, timeZone: zone },
    OWNERS,
    `someone_asks:${claim.id}`,
    mails.someoneAsks({
      name: claim.personName,
      email: claim.email,
      shop: listing.name,
      says: claim.says,
      answerBy: w.dayAndTime(answerBy, zone),
      url: shopUrl(context, listing.slug, `/team/requests/${asked.requestId}`),
    }),
  );
};

const claimRefused: WriteMail = async (context, about) => {
  const claim = await claimOf(context, about.claimId);
  const row = await context.trx
    .selectFrom("listing_claim")
    .select("decided_note")
    .where("id", "=", claim.id)
    .executeTakeFirst();
  const note = row?.decided_note ?? null;
  const { listing } = claim;
  return [
    {
      to: claim.email,
      key: `claim_refused:${claim.id}`,
      timeZone: listing.market.timeZone,
      mail: mails.claimRefused({
        shop: listing.name,
        says: claim.says,
        note,
        url: note
          ? `${context.config.webUrl}${paths.claim(listing.slug)}`
          : `${context.config.webUrl}${paths.roaster(listing.market.slug, listing.slug)}`,
      }),
    },
  ];
};

const claimNeedsLicense: WriteMail = async (context, about) => {
  const claim = await claimOf(context, about.claimId);
  if (claim.status !== "pending") return [];
  return [
    {
      to: claim.email,
      key: `claim_needs_license:${claim.id}:${claim.asked?.answer ?? "silent"}`,
      timeZone: claim.listing.market.timeZone,
      mail: mails.claimNeedsLicense({
        shop: claim.listing.name,
        url: `${context.config.webUrl}${paths.claim(claim.listing.slug, "other")}`,
      }),
    },
  ];
};

// ---- The team -------------------------------------------------------------------------------------

const teamInvite: WriteMail = async (context, about) => {
  const team = makeTx(context.trx, { kind: "system" }, context.clock, context.secrets).team;
  const i = await team.welcome("invite", about.inviteId ?? "");
  if (i?.state !== "open") return [];
  return [
    {
      to: i.email,
      key: `team_invite:${i.id}`,
      atOnce: true,
      timeZone: OUR_TIME_ZONE,
      mail: mails.teamInvite({
        shop: i.shop.name,
        by: i.by.name,
        role: i.role,
        url: `${context.config.webUrl}${paths.join(linkOf(context.secrets, i))}`,
      }),
    },
  ];
};

/** Their link had ended, and they have pressed "Ask for a new one". */
const inviteWanted: WriteMail = async (context, about) => {
  const i = await context.trx
    .selectFrom("staff_invite as i")
    .innerJoin("roastery as r", "r.id", "i.roastery_id")
    .select([
      "i.id",
      "i.email",
      "i.role",
      "i.expires_at",
      "r.id as shop_id",
      "r.name",
      "r.slug",
      "r.timezone",
    ])
    .where("i.id", "=", about.inviteId ?? "")
    .where("i.accepted_at", "is", null)
    .where("i.taken_back_at", "is", null)
    .executeTakeFirst();
  if (!i) return [];
  return toTeam(
    context,
    { id: i.shop_id, timeZone: i.timezone },
    OWNERS,
    `invite_wanted:${i.id}:${about.day}`,
    mails.inviteWanted({
      email: i.email,
      role: i.role,
      shop: i.name,
      endedOn: w.monthDay(localTime(i.expires_at, i.timezone).day),
      url: shopUrl(context, i.slug, "/team"),
    }),
  );
};

const joinedTheTeam: WriteMail = async (context, about) => {
  const m = await context.trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .innerJoin("roastery as r", "r.id", "m.roastery_id")
    .select(["u.name", "u.email", "m.role", "m.user_id", "r.id", "r.name as shop", "r.slug", "r.timezone"])
    .where("m.roastery_id", "=", about.roasteryId ?? "")
    .where("m.user_id", "=", about.userId ?? "")
    .where("m.role", "!=", "device")
    .executeTakeFirst();
  if (!m) return [];
  const mail = mails.joinedTheTeam({
    name: m.name || m.email,
    role: m.role === "device" ? "staff" : m.role,
    shop: m.shop,
    url: shopUrl(context, m.slug, `/team/${m.user_id}`),
  });
  const people = await toTeam(
    context,
    { id: m.id, timeZone: m.timezone },
    OWNERS,
    `joined:${m.id}:${m.user_id}:${context.now.toISOString().slice(0, 10)}`,
    mail,
  );
  return people.filter((p) => p.to !== m.email);
};

const handOverOf = (context: MailContext, id: string | undefined) =>
  makeTx(context.trx, { kind: "system" }, context.clock, context.secrets).team.welcome("handover", id ?? "");

const handOverAsked: WriteMail = async (context, about) => {
  const t = await handOverOf(context, about.handOverId);
  if (t?.state !== "not_confirmed") return [];
  const from = await context.trx
    .selectFrom("auth_user")
    .select("email")
    .where("id", "=", t.by.userId)
    .executeTakeFirstOrThrow();
  return [
    {
      to: from.email,
      key: `hand_over_asked:${t.id}`,
      atOnce: true,
      timeZone: OUR_TIME_ZONE,
      mail: mails.handOverAsked({
        shop: t.shop.name,
        to: t.email,
        url: shopUrl(context, t.shop.slug, "/team/hand-over"),
      }),
    },
  ];
};

const newOwnerInvite: WriteMail = async (context, about) => {
  const t = await handOverOf(context, about.handOverId);
  if (t?.state !== "open") return [];
  return [
    {
      to: t.email,
      key: `new_owner_invite:${t.id}`,
      atOnce: true,
      timeZone: OUR_TIME_ZONE,
      mail: mails.newOwnerInvite({
        shop: t.shop.name,
        by: t.by.name,
        url: `${context.config.webUrl}${paths.join(linkOf(context.secrets, t))}`,
      }),
    },
  ];
};

const handedOver: WriteMail = async (context, about) => {
  const { trx } = context;
  const shop = await trx
    .selectFrom("roastery")
    .select(["id", "slug", "name", "timezone"])
    .where("id", "=", about.roasteryId ?? "")
    .executeTakeFirst();
  const people = await trx
    .selectFrom("auth_user")
    .select(["id", "name", "email"])
    .where("id", "in", [about.userId ?? "", about.before ?? ""])
    .execute();
  const now = people.find((p) => p.id === about.userId);
  const before = people.find((p) => p.id === about.before);
  if (!shop || !now) return [];
  const key = `handed_over:${shop.id}:${about.userId}`;
  const said = { shop: shop.name, newOwner: now.name || now.email, byLicense: about.by === "license" };
  return [
    // Whoever has shown the license reads that the page is theirs in the letter about it.
    ...(said.byLicense
      ? []
      : [
          {
            to: now.email,
            key,
            timeZone: shop.timezone,
            mail: mails.handedOver({
              ...said,
              mine: true,
              url: shopUrl(context, shop.slug, "/open/agreement"),
            }),
          },
        ]),
    ...(before && before.id !== now.id
      ? [
          {
            to: before.email,
            key,
            timeZone: shop.timezone,
            mail: mails.handedOver({ ...said, mine: false, url: null }),
          },
        ]
      : []),
  ];
};

// ---- Opening, and staying open -------------------------------------------------------------------

const THINGS: Readonly<Record<string, string>> = {
  license: "Your food license is missing, or it ends before that day.",
  tax_account: "Your account at the state’s tax office is missing.",
  phone: "Customers need a phone number for your shop.",
  agreement: "Nobody has signed the agreement yet.",
  coffee: "No coffee is on sale. Pick one, with a price and a roast day.",
  pickup_or_shipping: "Choose pickup, shipping, or both.",
};

const notOpenYet: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const check = await context.trx
    .selectFrom("opening_check")
    .select(["id", "what_to_change", "answered_by"])
    .where("roastery_id", "=", s.id)
    .orderBy("sent_at", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!check?.what_to_change) return [];
  // The clock job names what `missingToOpen` found. One of us writes a sentence.
  const byRule = check.answered_by === "rule";
  const missing = byRule ? check.what_to_change.split(",") : [];
  return toTeam(
    context,
    s,
    LEADS,
    `not_open_yet:${check.id}`,
    mails.fixBeforeOpening({
      things: missing.flatMap((m) => THINGS[m] ?? []),
      text: byRule ? null : check.what_to_change,
      url: shopUrl(context, s.slug, "/open"),
    }),
  );
};

const openingIsSet: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  if (s.opening?.answer !== "yes") return [];
  const { day } = localTime(s.opening.opensAt, s.timeZone);
  return toTeam(
    context,
    s,
    LEADS,
    `opening_is_set:${s.id}:${day}`,
    mails.openingIsSet({ shop: s.name, on: w.longDay(day), url: shopUrl(context, s.slug, "/open") }),
  );
};

const shopIsOpen: WriteMail = async (context, about) => {
  const { trx, now } = context;
  const s = await setupOf(context, about.roasteryId ?? "");
  if (s.status !== "active") return [];
  const today = localTime(now, s.timeZone).day;
  const menu = await loadMenu(trx, now, { roasteryIds: [s.id] });
  const [first] = menu.flatMap((c) => c.roasts).sort((a, b) => a.orderBy.getTime() - b.orderBy.getTime());
  const { rows } = await sql<{ told: number; until: Date | null }>`
    select (select count(*)::int from waitlist n join listing l on l.id = n.listing_id
              where l.roastery_id = ${s.id}::uuid) as told,
           (select a.ends_at from roastery_fee_assignment a where a.roastery_id = ${s.id}::uuid
              order by a.starts_at desc limit 1) as until`.execute(trx);
  const tx = makeTx(trx, { kind: "system" }, context.clock, context.secrets);
  const { rates, laterFirst } = await feesToSign(tx, s, now);
  const until = rows[0]?.until ?? null;
  return toTeam(
    context,
    s,
    LEADS,
    `shop_is_open:${s.id}:${today}`,
    mails.shopIsOpen({
      firstRoast: first ? w.dayAndTime(first.orderBy, s.timeZone, today) : null,
      told: rows[0]?.told ?? 0,
      partnerUntil: until ? w.day(addDays(localTime(until, s.timeZone).day, -1), today) : null,
      firstPercent: w.percent(rates.first),
      laterPercent: w.percent(laterFirst ?? rates.first),
      url: shopUrl(context, s.slug),
      linksUrl: shopUrl(context, s.slug, "/links"),
    }),
  );
};

/** 5.9: everybody who pressed "Tell me when they open". */
const tellWhoAsked: WriteMail = async (context, about) => {
  const { trx, note, now, config } = context;
  const id = about.roasteryId ?? "";
  const shop = (await loadShops(trx, now, [id])).get(id);
  if (!shop?.takesOrders) return [];
  const asked = await trx
    .selectFrom("waitlist as n")
    .innerJoin("listing as l", "l.id", "n.listing_id")
    .select(["n.id", "n.email"])
    .where("l.roastery_id", "=", id)
    // This runs again when it was night the first time.
    .where((e) =>
      e.or([e("n.notified_at", "is", null), e("n.notified_at", ">", new Date(now.getTime() - 86_400_000))]),
    )
    .execute();
  if (asked.length === 0) return [];
  await note((w) =>
    w
      .updateTable("waitlist")
      .set({ notified_at: now })
      .where(
        "id",
        "in",
        asked.map((a) => a.id),
      )
      .execute(),
  );
  const menu = await loadMenu(trx, now, { roasteryIds: [id] });
  const [next] = menu.flatMap((c) => c.roasts).sort((a, b) => a.roastOn.localeCompare(b.roastOn));
  const tx = makeTx(trx, { kind: "system" }, context.clock, context.secrets);
  const rule = (await tx.shopping.discountRules([shop.market.id], now)).get(shop.market.id);
  const mail = mails.roasteryOpened({
    shop: shop.name,
    next: next ? { roastOn: next.roastOn, orderBy: next.orderBy.toISOString() } : null,
    discountCents: rule?.amount ?? null,
    timeZone: shop.timeZone,
    today: localTime(now, shop.timeZone).day,
    url: `${config.webUrl}${paths.roaster(shop.market.slug, shop.slug)}`,
  });
  return asked.map((a) => ({
    to: a.email,
    key: `opened:${id}`,
    timeZone: shop.timeZone,
    stop: { topic: "openings" as const, roasteryId: id },
    mail,
  }));
};

const licenseEnds: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const until = licenseOf(s.papers).validUntil;
  // A new one came in the meantime.
  if (!until || until !== about.on) return [];
  const today = localTime(context.now, s.timeZone).day;
  return toTeam(
    context,
    s,
    LEADS,
    `license_ends:${s.id}:${until}:${today}`,
    mails.licenseEnds({
      on: w.monthDay(until),
      nextDay: w.monthDay(addDays(until, 1)),
      url: shopUrl(context, s.slug, "/open/business"),
    }),
  );
};

const licenseRefused: WriteMail = async (context, about) => {
  const p = await context.trx
    .selectFrom("roastery_license as l")
    .innerJoin("roastery as r", "r.id", "l.roastery_id")
    .select(["l.id", "l.decided_note", "r.id as shop", "r.slug", "r.timezone"])
    .where("l.id", "=", about.paperId ?? "")
    .where("l.status", "=", "rejected")
    .executeTakeFirst();
  if (!p) return [];
  return toTeam(
    context,
    { id: p.shop, timeZone: p.timezone },
    LEADS,
    `license_refused:${p.id}`,
    mails.licenseRefused({ note: p.decided_note ?? "", url: shopUrl(context, p.slug, "/open/business") }),
  );
};

const ordersHeld: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const because = s.heldBecause;
  if (!because) return [];
  if (because === "us") {
    const held = await context.trx
      .selectFrom("roastery")
      .select(["held_note", "held_at"])
      .where("id", "=", s.id)
      .executeTakeFirstOrThrow();
    // Our notice says it already, with the dates.
    if ((await noticeOf(context, s.id))?.isAtOnce) return [];
    return toTeam(
      context,
      s,
      LEADS,
      `orders_held:${s.id}:us:${held.held_at?.toISOString()}`,
      mails.ordersHeldByUs({ shop: s.name, note: held.held_note ?? "", url: shopUrl(context, s.slug) }),
    );
  }
  const today = localTime(context.now, s.timeZone).day;
  const until = licenseOf(s.papers).validUntil;
  const to = {
    license_ran_out: "/open/business",
    agreement_missing: "/open/agreement",
    details_unconfirmed: "/check",
    bank_missing: "/open/bank",
  }[because];
  return toTeam(
    context,
    s,
    OWNERS,
    `orders_held:${s.id}:${because}:${today}`,
    mails.ordersHeld({
      because,
      licenseEnded: until ? w.monthDay(until) : null,
      url: shopUrl(context, s.slug, to),
    }),
  );
};

/** On a Friday: connected before Wednesday, the money is there a week later. */
const nextFriday = (now: Date, zone: string): PlainDate => {
  const here = localTime(now, zone);
  const { arrives } = weekPaidIn(here.day);
  return leavesNow(arrives, here) ? addDays(arrives, 7) : arrives;
};

const moneyWaits: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const tx = makeTx(context.trx, { kind: "system" }, context.clock, context.secrets);
  const waiting = await tx.setups.waitingMoney(s.id);
  if (s.bank.canBePaid || waiting <= 0) return [];
  const today = localTime(context.now, s.timeZone).day;
  const arrives = nextFriday(context.now, s.timeZone);
  const pauses = s.firstOrderAt && addDays(localTime(s.firstOrderAt, s.timeZone).day, s.market.bankDays + 1);
  return toTeam(
    context,
    s,
    OWNERS,
    `money_waits:${s.id}:${about.round}`,
    mails.moneyWaits({
      cents: waiting,
      by: w.day(addDays(arrives, -3), today),
      arrives: w.day(arrives, today),
      pausesOn: pauses && pauses > today ? w.day(pauses, today) : null,
      bankDays: s.market.bankDays,
      url: shopUrl(context, s.slug, "/open/bank"),
    }),
  );
};

const stillRight: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  if (!s.detailsAsked) return [];
  const { trx, now } = context;
  const today = localTime(now, s.timeZone).day;
  const again = about.round === "2";
  const asked = s.detailsAsked.againOn ?? s.detailsAsked.on;
  const listing = await trx
    .selectFrom("listing as l")
    .innerJoin("roastery as r", "r.id", "l.roastery_id")
    .select(["l.street", "l.city", "l.region", "l.postal_code", "r.bank_last4"])
    .where("r.id", "=", s.id)
    .executeTakeFirstOrThrow();
  return toTeam(
    context,
    s,
    OWNERS,
    `still_right:${s.id}:${s.detailsAsked.year}:${again ? 2 : 1}`,
    mails.stillRight({
      year: s.detailsAsked.year,
      lines: [
        ["Name", s.legalName ?? s.name],
        [
          "Address",
          listing.street
            ? `${listing.street}, ${listing.city}, ${listing.region} ${listing.postal_code ?? ""}`.trim()
            : "Missing",
        ],
        ["Phone", s.phone ? w.phoneNumber(s.phone) : "Missing"],
        ["Bank", listing.bank_last4 ? `Account ending ${listing.bank_last4}` : "Not connected"],
      ],
      answerBy: w.day(addDays(asked, DETAILS_ANSWER_DAYS), today),
      holdsFrom: w.day(addDays(asked, (again ? 1 : 2) * DETAILS_ANSWER_DAYS + 1), today),
      again,
      url: shopUrl(context, s.slug, "/check"),
    }),
  );
};

// ---- Money, and leaving ----------------------------------------------------------------------------

const payoutRow = (context: MailContext, id: string | undefined) =>
  sql<{
    id: string;
    shop: string;
    slug: string;
    timezone: string;
    last4: string | null;
    kind: "sales" | "sales_tax";
    status: string;
    amount: number;
    from: string;
    until: string;
    arrives: string;
    tries: number;
    note: string | null;
    orders: number;
    coffee: number;
    commission: number;
    card_fees: number;
    businesses: number;
    /** It goes to the bank of somebody who has sold the roastery since then. The team has nothing to do with it. */
    former: string | null;
  }>`
    select p.id, f.email as former, r.id as shop, r.slug, r.timezone, r.bank_last4 as last4, p.kind, p.status, p.amount_cents as amount,
           p.period_start::text as "from", p.period_end::text as "until", p.arrives_on::text as arrives, p.tries,
           p.failure_note as note, coalesce(o.orders, 0)::int as orders, coalesce(o.coffee, 0)::int as coffee,
           coalesce(o.commission, 0)::int as commission, coalesce(o.card_fees, 0)::int as card_fees,
           (select coalesce(sum(-l.amount_cents), 0) from posting l join journal_entry j on j.id = l.journal_entry_id
            where l.payout_id = p.id and ${IS_INVOICE}) as businesses
    from payout p
    join roastery r on r.id = p.roastery_id
    left join lateral (
      select count(*) as orders, sum(o.subtotal_cents) as coffee, sum(o.fee_cents) as commission,
             sum(t.card_fee_cents) as card_fees
      from posting l join journal_entry j on j.id = l.journal_entry_id and j.kind = 'order_paid'
      join orders o on o.id = j.order_id join order_transfer t on t.order_id = o.id
      where l.payout_id = p.id and not ${cameToNothing(sql`p.id`)}) o on true
    left join lateral (
      select u.email from ownership_transfer h join auth_user u on u.id = h.from_user
      where h.roastery_id = p.roastery_id and h.accepted_at >= p.created_at
        and r.stripe_account_id is distinct from p.stripe_account_id
      order by h.accepted_at limit 1) f on true
    where p.id = ${id ?? null}::uuid`.execute(context.trx);
/** To whoever has sold the roastery, about their own money. They cannot open its pages anymore. */
const toFormer = (to: string, key: string, timeZone: string, mail: mails.Mail) => [
  { to, key, timeZone, mail },
];

const payoutSent: WriteMail = async (context, about) => {
  const p = (await payoutRow(context, about.payoutId)).rows[0];
  if (!p || p.status === "failed") return [];
  const today = localTime(context.now, p.timezone).day;
  const key = `payout_sent:${p.id}:${p.tries}`;
  const mail = mails.payoutSent({
    kind: p.kind,
    cents: p.amount,
    period: w.days(p.from, p.until),
    orders: p.orders,
    coffeeCents: p.coffee,
    commissionCents: p.commission,
    cardFeesCents: p.card_fees,
    businessesCents: p.businesses,
    otherCents: p.amount - (p.coffee - p.commission - p.card_fees) - p.businesses,
    arrives: w.day(p.arrives, today),
    again: about.again === "yes",
    url: p.former ? null : shopUrl(context, p.slug, `/payouts/${p.id}`),
  });
  return p.former
    ? toFormer(p.former, key, p.timezone, mail)
    : toTeam(context, { id: p.shop, timeZone: p.timezone }, LEADS, key, mail);
};

const payoutLate: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const { from = "", until = "" } = about;
  // It has left in the meantime. The usual letter says so.
  const tx = makeTx(context.trx, { kind: "system" }, context.clock, context.secrets);
  const { accountId } = s.bank;
  if (accountId && (await tx.payouts.waitsSince(s.id, "sales", plainDate(from), accountId)) === "gone")
    return [];
  return toTeam(
    context,
    s,
    LEADS,
    `payout_late:${s.id}:${from}`,
    mails.payoutLate({ period: w.days(from, until), url: shopUrl(context, s.slug, "/payouts") }),
  );
};

const payoutFailed: WriteMail = async (context, about) => {
  const p = (await payoutRow(context, about.payoutId)).rows[0];
  if (p?.status !== "failed") return [];
  const key = `payout_failed:${p.id}:${p.tries}`;
  const mail = mails.payoutFailed({
    cents: p.amount,
    last4: p.former ? null : p.last4,
    bankSays: p.note,
    url: p.former ? null : shopUrl(context, p.slug, "/open/bank"),
  });
  return p.former
    ? toFormer(p.former, key, p.timezone, mail)
    : toTeam(context, { id: p.shop, timeZone: p.timezone }, OWNERS, key, mail);
};

const noticeGiven: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  const tx = makeTx(context.trx, { kind: "system" }, context.clock, context.secrets);
  const notice = await tx.notices.open(s.id);
  if (!notice) return [];
  const market = await context.trx
    .selectFrom("market")
    .select("report_days")
    .where("id", "=", s.market.id)
    .executeTakeFirstOrThrow();
  const today = localTime(context.now, s.timeZone).day;
  return toTeam(
    context,
    s,
    OWNERS,
    `notice_given:${s.id}:${localTime(notice.givenAt, s.timeZone).day}`,
    mails.noticeGiven({
      shop: s.name,
      lastOrderOn: w.day(notice.lastOrderOn, today),
      lastPayout: w.day(lastPayoutDay(addDays(notice.lastOrderOn, 5), market.report_days), today),
      url: shopUrl(context, s.slug, "/leave"),
    }),
  );
};

/** The notice that counts, if it came from us. */
async function noticeOf(context: MailContext, shopId: string) {
  const n = await context.trx
    .selectFrom("roastery_notice")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("by_us", "=", true)
    .where("withdrawn_at", "is", null)
    .executeTakeFirst();
  if (!n) return null;
  const s = await setupOf(context, shopId);
  return { ...n, setup: s, isAtOnce: localTime(n.given_at, s.timeZone).day === n.last_order_on };
}

const noticeFromUs: WriteMail = async (context, about) => {
  const n = await noticeOf(context, about.roasteryId ?? "");
  if (!n) return [];
  const s = n.setup;
  const { report_days } = await context.trx
    .selectFrom("market")
    .select("report_days")
    .where("id", "=", s.market.id)
    .executeTakeFirstOrThrow();
  const today = localTime(context.now, s.timeZone).day;
  const last = plainDate(n.last_order_on);
  return toTeam(
    context,
    s,
    OWNERS,
    `notice_from_us:${s.id}:${n.given_at.toISOString()}`,
    mails.noticeFromUs({
      shop: s.name,
      because: n.because ?? "",
      atOnce: n.isAtOnce,
      lastOrderOn: w.day(last, today),
      lastPayout: w.day(lastPayoutDay(addDays(last, 5), report_days), today),
      url: shopUrl(context, s.slug, "/leave"),
    }),
  );
};

const noticeTakenBack: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  return toTeam(
    context,
    s,
    OWNERS,
    `notice_taken_back:${s.id}:${about.at}`,
    mails.noticeTakenBack({ shop: s.name, url: shopUrl(context, s.slug) }),
  );
};

const ordersGoOn: WriteMail = async (context, about) => {
  const s = await setupOf(context, about.roasteryId ?? "");
  if (s.heldBecause) return [];
  return toTeam(
    context,
    s,
    LEADS,
    `orders_go_on:${s.id}:${about.at}`,
    mails.ordersGoOn({ shop: s.name, url: shopUrl(context, s.slug) }),
  );
};

/** They are not on the team anymore, so the message brings the address. */
const pageTakenBack: WriteMail = async (_context, about) =>
  about.to
    ? [
        {
          to: about.to,
          key: `page_taken_back:${about.shopId}`,
          timeZone: OUR_TIME_ZONE,
          mail: mails.pageTakenBack({ shop: about.name ?? "", because: about.because ?? "" }),
        },
      ]
    : [];

const goodbye: WriteMail = async (context, about) => {
  const { rows } = await sql<{
    id: string;
    slug: string;
    name: string;
    timezone: string;
    removed: boolean;
    files: boolean;
  }>`
    select r.id, r.slug, r.name, r.timezone, n.remove_listing as removed, n.send_files as files from roastery r
    join roastery_notice n on n.roastery_id = r.id where r.id = ${about.roasteryId ?? null}::uuid`.execute(
    context.trx,
  );
  const s = rows[0];
  if (!s) return [];
  return toTeam(
    context,
    { id: s.id, timeZone: s.timezone },
    OWNERS,
    `goodbye:${s.id}`,
    mails.goodbye({
      shop: s.name,
      files: s.files ? shopUrl(context, s.slug, "/review/sources") : null,
      removed: s.removed,
    }),
  );
};

/** Whoever told us about a roastery hears that it is there, once anybody can see it, or why it is not. */
const suggestionAnswered: WriteMail = async (context, about) => {
  const s = await context.trx
    .selectFrom("listing_suggestion as s")
    .leftJoin("listing as l", "l.id", "s.listing_id")
    .leftJoin("market as m", "m.id", "l.market_id")
    .select([
      "s.id",
      "s.name",
      "s.email",
      "s.answer",
      "l.slug",
      "l.name as listed",
      "l.status",
      "l.roastery_id",
    ])
    .select(["m.slug as market"])
    .where("s.id", "=", about.suggestionId ?? "")
    .where("s.handled_at", "is not", null)
    .executeTakeFirst();
  if (!s) return [];
  const to = { to: s.email, key: `suggestion_answered:${s.id}`, timeZone: OUR_TIME_ZONE };
  if (!s.slug || !s.market)
    return [{ ...to, mail: mails.suggestionIsNot({ shop: s.name, answer: s.answer ?? "" }) }];
  if (s.status === "draft" || s.status === "removed") return [];
  const { webUrl } = context.config;
  return [
    {
      ...to,
      mail: mails.suggestionIsThere({
        shop: s.listed ?? s.name,
        pageUrl: `${webUrl}${paths.roaster(s.market, s.slug)}`,
        claimUrl: s.roastery_id ? null : `${webUrl}${paths.claim(s.slug)}`,
      }),
    },
  ];
};

const changeAnswered: WriteMail = async (context, about) => {
  const c = await context.trx
    .selectFrom("page_change as c")
    .innerJoin("listing as l", "l.id", "c.listing_id")
    .innerJoin("roastery as r", "r.id", "l.roastery_id")
    .select(["c.id", "c.field", "c.old_value", "c.new_value", "c.status", "c.answer"])
    .select(["r.id as shop", "r.slug", "r.timezone"])
    .where("c.id", "=", about.changeId ?? "")
    .where("c.status", "!=", "waiting")
    .executeTakeFirst();
  if (!c) return [];
  const text = (value: unknown): string =>
    c.field === "phone" && value ? w.phoneNumber(String(value)) : String(value ?? "");
  return toTeam(
    context,
    { id: c.shop, timeZone: c.timezone },
    LEADS,
    `change_answered:${c.id}`,
    mails.changeAnswered({
      field: c.field,
      yes: c.status === "approved",
      before: text(c.old_value),
      after: text(c.new_value),
      answer: c.answer,
      url: shopUrl(context, c.slug, c.field === "address" ? "/pickup" : "/page"),
    }),
  );
};

/** The page is gone. It goes to whoever asked for it, and to nobody else. */
const pageRemoved: WriteMail = async (context, about) => {
  const l = await context.trx
    .selectFrom("listing")
    .select(["id", "name", "removed_at"])
    .where("id", "=", about.listingId ?? "")
    .where("status", "=", "removed")
    .executeTakeFirst();
  if (!l?.removed_at || !about.to) return [];
  return [
    {
      to: about.to,
      key: `page_removed:${l.id}:${l.removed_at.toISOString()}`,
      timeZone: OUR_TIME_ZONE,
      mail: mails.pageRemoved({ shop: l.name }),
    },
  ];
};

/** 5.56. Only while the button works, and only the newest one: a corrected address makes the older email useless. */
const shopIsPrepared: WriteMail = async (context, about) => {
  const { config, trx, clock, secrets, now } = context;
  const tx = makeTx(trx, { kind: "system" }, clock, secrets);
  const p = await tx.prepared.get(about.roasteryId ?? "");
  if (!p?.to || stateOfPrepared(p, now) !== "open") return [];
  const t = await loadTypedIn(trx, { clock, secrets }, p.shopId);
  const url = `${config.webUrl}${paths.prepared(encodeURIComponent(preparedLink(secrets, p.shopId, p.to)))}`;
  return [
    {
      to: p.to,
      key: `shop_is_prepared:${p.shopId}:${about.round}`,
      atOnce: true,
      timeZone: p.timeZone,
      mail: mails.shopIsPrepared({
        shop: p.name,
        name: w.firstName(p.personName ?? ""),
        typed: w.typedInShort(t),
        message: p.message,
        by: t.by,
        days: PREPARED_DAYS,
        url,
        noUrl: `${url}?no=1`,
      }),
    },
  ];
};

export const joiningMails = {
  claim_code: claimCode,
  page_is_yours: pageIsYours,
  someone_asks: someoneAsks,
  claim_refused: claimRefused,
  claim_needs_license: claimNeedsLicense,
  team_invite: teamInvite,
  invite_wanted: inviteWanted,
  joined_the_team: joinedTheTeam,
  hand_over_asked: handOverAsked,
  new_owner_invite: newOwnerInvite,
  handed_over_roastery: handedOver,
  not_open_yet: notOpenYet,
  opening_is_set: openingIsSet,
  shop_is_open: shopIsOpen,
  tell_who_asked: tellWhoAsked,
  license_ends: licenseEnds,
  license_refused: licenseRefused,
  orders_held: ordersHeld,
  money_waits: moneyWaits,
  still_right: stillRight,
  payout_sent: payoutSent,
  payout_failed: payoutFailed,
  payout_late: payoutLate,
  notice_given: noticeGiven,
  goodbye,
  suggestion_answered: suggestionAnswered,
  change_answered: changeAnswered,
  page_removed: pageRemoved,
  shop_is_prepared: shopIsPrepared,
  notice_from_us: noticeFromUs,
  notice_taken_back: noticeTakenBack,
  orders_go_on: ordersGoOn,
  page_taken_back: pageTakenBack,
};
