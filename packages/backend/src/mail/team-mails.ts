import * as w from "@eightblocks/words";
import type { MailContext } from "./mail-room";
import { newFees } from "./news-mails";
import { type About, about, quietly, type Shop, type WriteTeam } from "./team-base";
import {
  aboutOrder,
  bagsWait,
  batchLost,
  boxIsBack,
  businessAsks,
  didYouRoast,
  doNotHandOver,
  labelsReady,
  newOrder,
  nobodyCame,
  noLabelYet,
  ordersClosed,
  setAside,
  shopProblem,
  shopQuestion,
  somebodyIsHere,
  somethingChanged,
  weAnswered,
  wroteBack,
} from "./team-orders";
import {
  bankLow,
  cafeForgotten,
  certificateEnds,
  closesEarly,
  goOnHere,
  invoiceCame,
  isItYou,
  nobodyTaps,
  openTheAppOnce,
  orderGreen,
  payout,
  someoneAsks,
  tabletIsSilent,
  taxDate,
  wantsAnInvite,
  weekReady,
} from "./team-shop";

// Which message shows what on the phones of a team, and in "What happened" (docs/JOBS_AND_MESSAGES.md, part 3, "To the team of a shop").
// Many of them are emails, too. Like those, each reads what is true at the moment: nothing comes back when it is not true anymore, and then
// it also leaves the phones on which it stands (`over` in team-room.ts).

const money = (
  key: (a: About, shop: Shop) => string,
  words: (a: About, shop: Shop) => w.NoticeWords | null,
  page: string,
  topic: "week" | "money" | "payout" = "money",
  audience: "leads" | "owner" = "leads",
): WriteTeam =>
  about((shop, a) => {
    const said = words(a, shop);
    return said
      ? { key: key(a, shop), kind: topic, words: said, page, audience, topic, phones: quietly }
      : null;
  });
/** They have no switch, like their emails: whoever does nothing here cannot sell. */
const house = (
  key: (a: About, shop: Shop) => string,
  words: (a: About, shop: Shop, context: MailContext) => Promise<w.NoticeWords | null> | w.NoticeWords | null,
  page: string,
  how: { readonly audience: "leads" | "owner"; readonly sound: "once" | "none"; readonly kind: string },
): WriteTeam =>
  about(async (shop, a, context) => {
    const said = await words(a, shop, context);
    return said
      ? {
          key: key(a, shop),
          kind: how.kind,
          words: said,
          page,
          audience: how.audience,
          topic: null,
          phones: { sound: how.sound },
        }
      : null;
  });
const HELD_BECAUSE: Readonly<Record<string, string>> = {
  license_ran_out: "Your food license ran out.",
  bank_missing: "Something about your bank account is missing.",
  agreement_missing: "The new agreement waits for your signature.",
  details_unconfirmed: "Nobody has said whether your details are still right.",
  us: "We have stopped them. The page says why.",
};
export const TEAM_MAILS: Readonly<Record<string, WriteTeam>> = {
  // Only on phones and tablets
  somebody_is_here: somebodyIsHere,
  set_aside: setAside,
  do_not_hand_over: doNotHandOver,
  no_label_yet: noLabelYet,
  tablet_is_silent: tabletIsSilent,
  nobody_taps: nobodyTaps,
  is_it_you: isItYou,
  go_on_here: goOnHere,
  open_the_app_once: openTheAppOnce,
  closes_early: closesEarly,
  something_changed: somethingChanged,
  invoice_came: invoiceCame,
  wrote_back: wroteBack,
  // Beside an email
  shop_question: shopQuestion,
  did_you_roast: didYouRoast,
  before_roast: ordersClosed,
  shop_new_order: newOrder,
  wholesale_asked: businessAsks,
  shop_problem: shopProblem,
  box_back: boxIsBack,
  nobody_came: nobodyCame,
  pickups_wait: bagsWait,
  batch_lost: batchLost,
  wholesale_forgotten: cafeForgotten,
  wholesale_certificate_ends: certificateEnds,
  labels_ready: labelsReady,
  our_answer: weAnswered,
  week_ready: weekReady,
  order_green: orderGreen,
  tax_date: taxDate,
  cash_low: bankLow,
  month_ready: money(
    (a) => `month:${a.month}`,
    (a) => w.teamNotices.month_is_ready({ month: w.monthName((a.month ?? "").slice(0, 10)) }),
    "/review",
    "week",
  ),
  tax_form_ready: money((a) => `tax_form:${a.year}`, w.teamNotices.tax_form, "/payouts", "payout"),
  payout_sent: payout(w.teamNotices.payout_leaves, (status) => status !== "failed"),
  payout_failed: payout(w.teamNotices.payout_came_back, (status) => status === "failed"),
  someone_asks: someoneAsks,
  invite_wanted: wantsAnInvite,
  joined_the_team: house(
    (a) => `joined:${a.userId}`,
    async (a, _, context) => {
      const who = await context.trx
        .selectFrom("auth_user")
        .select("name")
        .where("id", "=", a.userId ?? "")
        .executeTakeFirst();
      return who?.name ? w.teamNotices.joined({ name: who.name }) : null;
    },
    "/team",
    { audience: "owner", sound: "none", kind: "team" },
  ),
  fee_changes: house(
    (a) => `fee:${a.on ?? a.assignmentId}:${a.announced ?? a.version ?? ""}`,
    async (a, shop, context) => {
      const fees = await newFees(context, shop, a);
      return fees && fees.on >= shop.today ? w.teamNotices.fee_changes({ ...shop, ...fees }) : null;
    },
    // What it pays today stands there, and what comes.
    "/open/agreement",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  license_is_fine: house(
    (a) => `license_fine:${a.paperId}`,
    w.teamNotices.license_is_fine,
    "/open/business",
    {
      audience: "leads",
      sound: "none",
      kind: "our_answer",
    },
  ),
  license_ends: house(
    (a) => `license:${a.on}`,
    (a, shop) => (a.on ? w.teamNotices.license_ends({ on: a.on, ...shop }) : null),
    // The new one is sent there, as in the letter.
    "/open/business",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  scorecard: house((a) => `goal:${a.day}`, w.teamNotices.goal_missed, "/scorecard", {
    audience: "owner",
    sound: "none",
    kind: "stops_orders",
  }),
  orders_held: house(
    (a, shop) => `held:${shop.today}:${a.because}`,
    async (a, shop, { trx }) => {
      const r = await trx
        .selectFrom("roastery")
        .select("held_because")
        .where("id", "=", shop.id)
        .executeTakeFirst();
      return r?.held_because
        ? w.teamNotices.orders_are_off({ because: HELD_BECAUSE[a.because ?? ""] ?? "The page says why." })
        : null;
    },
    "",
    { audience: "leads", sound: "once", kind: "orders_off" },
  ),
  orders_paused: house(
    (a) => `paused:${a.at}`,
    async (a, shop, { trx, now }) => {
      const r = await trx
        .selectFrom("roastery")
        .select(["status", "paused_at"])
        .where("id", "=", shop.id)
        .executeTakeFirst();
      // Whoever has pressed "Pause" knows it. Three days later they may have forgotten.
      if (a.again !== "yes" || r?.status !== "paused" || !r.paused_at) return null;
      return w.teamNotices.still_paused({
        days: Math.max(1, Math.round((now.getTime() - r.paused_at.getTime()) / 86_400_000)),
      });
    },
    "/pause",
    { audience: "owner", sound: "none", kind: "stops_orders" },
  ),
  orders_go_on: house((a) => `on_again:${a.at}`, w.teamNotices.orders_go_on, "", {
    audience: "leads",
    sound: "none",
    kind: "our_answer",
  }),
  shop_is_open: house((_, shop) => `open:${shop.id}`, w.teamNotices.you_are_open, "", {
    audience: "leads",
    sound: "none",
    kind: "our_answer",
  }),
  not_open_yet: house((_, shop) => `not_open:${shop.today}`, w.teamNotices.not_open_yet, "/open", {
    audience: "owner",
    sound: "none",
    kind: "our_answer",
  }),
  both_sides_read: aboutOrder((o, a) => ({
    key: `looked_again:${a.reportId}`,
    kind: "our_answer",
    words: w.teamNotices.looked_again({ name: o.counterName }),
    page: `/problems/${a.reportId}`,
    audience: "owner",
    topic: null,
    phones: quietly,
  })),
};
