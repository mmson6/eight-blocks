import type { UnitOfWork } from "../../ports/unit-of-work";
import { isDearer, planOn, versionOn } from "../../pricing/commission";
import { firstDayOf } from "../../pricing/fee-change";
import type { FeePlan, PricingData } from "../../pricing/types";
import type { Clock } from "../../shared/clock";
import { NOTICE_DAYS } from "../../shared/limits";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { holdsNow, type SetupRecord } from "../joining/setup";
import type { Tx } from "../tx";
import type { OurAct, Us } from "./log";

// What we do with a shop ourselves (Web 10.8): stop its new orders and let them go on, set its fees, end the work with it, and
// let one that left come back. Orders that are paid go on in all of it (docs/FLOWS.md, part 7).

export interface OurShops {
  idOf(slug: string): Promise<string | null>;
  /** Our own hold, with the words that the owner reads. */
  hold(shopId: string, o: { readonly note: string; readonly by: string; readonly at: Date }): Promise<void>;
  /** Plans that begin after this moment go: another one takes their place. */
  dropPlansAfter(
    shopId: string,
    after: Date,
  ): Promise<
    readonly {
      readonly id: string;
      readonly planId: string;
      readonly startsAt: Date;
      readonly toldAt: Date | null;
    }[]
  >;
  addPlan(
    shopId: string,
    o: {
      readonly id?: string | undefined;
      readonly planId: string;
      readonly from: Date;
      readonly until: Date | null;
      /** Our letter, for a higher fee. */
      readonly toldAt: Date | null;
      readonly by: string;
    },
  ): Promise<string>;
  /** What ran until now ends in this moment. */
  endPlansAt(shopId: string, at: Date, toldAt: Date): Promise<void>;
  /** We end it. null: they have given notice themselves, or we have already. */
  endWith(
    shopId: string,
    o: { readonly because: string; readonly lastOrderOn: PlainDate; readonly by: string; readonly at: Date },
  ): Promise<void>;
  noticeOf(
    shopId: string,
  ): Promise<{ readonly byUs: boolean; readonly lastOrderOn: PlainDate; readonly isOver: boolean } | null>;
  takeNoticeBack(shopId: string, at: Date): Promise<void>;
  people(shopId: string): Promise<readonly string[]>;
  /** Nobody has the page anymore, and nobody sees it before one of us has compared it. The keys of the pictures that go with it. */
  freePage(shopId: string, because: string, at: Date): Promise<readonly string[]>;
  /** From "left" to a page without orders. false: it has not left, or somebody else has the page now. */
  comeBack(shopId: string, at: Date): Promise<boolean>;
}

export interface OurShopsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

const said = (text: string, field: string): string => {
  const words = text.trim();
  if (words.length < 3) throw new Refused("invalid_request", { field });
  return words;
};
const sells = (s: SetupRecord): boolean => s.status === "active" || s.status === "paused";

/** The first day for another plan: today, or 30 days after our letter if anything of it costs more than what was said. */
export function firstDayForPlan(
  data: PricingData,
  next: FeePlan,
  from: PlainDate,
  today: PlainDate,
  timeZone: string,
): PlainDate {
  const start = atLocal(from, 0, timeZone);
  // What counts on that day, and whatever cheaper plan was promised for later.
  const promised = [
    planOn(data, from === today ? new Date(start.getTime() + 86_399_000) : start),
    ...data.assignments
      .filter((a) => a.startsAt > start)
      .flatMap((a) => data.plans.find((p) => p.id === a.feePlanId) ?? []),
  ];
  return promised.reduce<PlainDate>((day, plan) => {
    const first = firstDayOf(next, plan, today);
    return first > day ? first : day;
  }, today);
}

/** One of us opened a page of numbers. Written down once a day for each page (docs/NUMBERS.md, part 5). */
export const makeNoteLook =
  ({ unit, clock }: OurShopsDeps) =>
  (us: Us, shopId: string, page: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      if (!(await tx.once(`look:${us.email}:${shopId}:${page}:${at.toISOString().slice(0, 10)}`))) return;
      const { slug } = await tx.setups.get(shopId);
      await tx.ourLog.write({
        by: us.email,
        what: "looked_at_numbers",
        about: { kind: "roastery", id: slug },
        after: { page },
        at,
      });
    });

export function makeOurShops({ unit, clock }: OurShopsDeps) {
  const shop = async (tx: Tx, slug: string): Promise<SetupRecord> => {
    const id = await tx.ourShops.idOf(slug);
    if (!id) throw new NotFound("roastery");
    return tx.setups.get(id);
  };
  const write = (
    tx: Tx,
    us: Us,
    slug: string,
    what: OurAct,
    more: {
      readonly before?: Readonly<Record<string, unknown>>;
      readonly after?: Readonly<Record<string, unknown>>;
      readonly because?: string | null;
    } = {},
  ) =>
    tx.ourLog.write({ by: us.email, what, about: { kind: "roastery", id: slug }, ...more, at: clock.now() });

  return {
    /** "Pause new orders". The owner reads why, in an email and on Today. Paid orders go on. */
    hold: (us: Us, slug: string, note: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const words = said(note, "note");
        const s = await shop(tx, slug);
        if (!sells(s)) throw new Refused("too_late", { why: "not_open" });
        if (s.heldBecause === "us") throw new Refused("changed_meanwhile");
        await tx.ourShops.hold(s.id, { note: words, by: us.email, at: clock.now() });
        await tx.outbox.add({
          kind: "email",
          email: "orders_held",
          about: { roasteryId: s.id, because: "us" },
        });
        await write(tx, us, slug, "orders_held", { because: words });
      }),

    /** Orders go on, unless something else is in the way, like a license that ran out in the meantime. */
    release: (
      us: Us,
      slug: string,
      because: string,
    ): Promise<{ readonly stillHeld: ReturnType<typeof holdsNow> }> =>
      unit.run(SYSTEM, async (tx) => {
        const why = said(because, "because");
        const s = await shop(tx, slug);
        if (s.heldBecause !== "us") throw new Refused("changed_meanwhile");
        const stillHeld = holdsNow(s, localTime(clock.now(), s.timeZone).day);
        await tx.setups.hold(s.id, stillHeld);
        await tx.outbox.add({
          kind: "email",
          email: stillHeld ? "orders_held" : "orders_go_on",
          about: {
            roasteryId: s.id,
            ...(stillHeld ? { because: stillHeld } : { at: clock.now().toISOString() }),
          },
        });
        await write(tx, us, slug, "orders_released", { because: why });
        return { stillHeld };
      }),

    /**
     * Another fee plan, from a day and until a day. A cheaper one can begin today, and what counted before comes back after
     * it. A dearer one begins 30 days after our letter, which leaves in the same minute.
     */
    setPlan: (
      us: Us,
      slug: string,
      o: { readonly plan: string; readonly from: PlainDate; readonly until: PlainDate | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const s = await shop(tx, slug);
        const today = localTime(now, s.timeZone).day;
        const data = (await tx.shopping.plans([s.id])).get(s.id);
        if (!data?.plans.some((p) => p.family === o.plan)) throw new NotFound("fee plan");
        if (o.from < today || (o.until !== null && o.until < o.from)) {
          throw new Refused("invalid_request", { why: "days" });
        }
        const from = o.from === today ? now : atLocal(o.from, 0, s.timeZone);
        const until = o.until && atLocal(addDays(o.until, 1), 0, s.timeZone);
        const next = versionOn(data.plans, o.plan, from);
        const before = planOn(data, from);
        if (!sells(s)) {
          // Not open yet: it opens on what it signed, or on something cheaper that we give it.
          const signed = data.plans.find((p) => p.code === s.agreement?.planCode);
          if (signed && isDearer(signed, next)) throw new Refused("too_late", { why: "signed" });
        } else {
          const firstDay = firstDayForPlan(data, next, o.from, today, s.timeZone);
          if (o.from < firstDay) throw new Refused("invalid_request", { why: "notice", firstDay });
        }
        const isDear = sells(s) && isDearer(before, next);
        // The letter counts from the day on which it leaves.
        const toldAt = isDear ? atLocal(today, 0, s.timeZone) : null;
        const dropped = await tx.ourShops.dropPlansAfter(s.id, from);
        // The same once more, with another last day for example: it stays the one that our letter was about.
        const same = dropped.find((d) => d.planId === next.id && d.startsAt.getTime() === from.getTime());
        const announced = await tx.ourShops.addPlan(s.id, {
          id: same?.id,
          planId: next.id,
          from,
          until,
          toldAt: same?.toldAt ?? toldAt,
          by: us.email,
        });
        // Whoever had our letter about one of these hears that it does not come. Somebody may have given notice because of it.
        for (const d of dropped.filter((d) => d !== same))
          await tx.outbox.add({
            kind: "email",
            email: "fees_stay",
            about: { roasteryId: s.id, on: localTime(d.startsAt, s.timeZone).day, announced: d.id },
          });
        if (toldAt) await tx.ourShops.endPlansAt(s.id, from, toldAt);
        if (sells(s) && (isDear || isDearer(next, before))) {
          await tx.outbox.add({
            kind: "email",
            email: "fee_changes",
            about: { roasteryId: s.id, on: o.from, announced },
          });
        }
        await write(tx, us, slug, "plan_set", {
          before: { plan: before.family },
          after: { plan: next.family, from: o.from, until: o.until },
        });
      }),

    /**
     * We end the work with a shop: 30 days after our letter, the same as the other way round. At once only if somebody could be
     * hurt, or a name or a license was not true. Then new orders stop this minute, and the letter follows.
     */
    endWith: (
      us: Us,
      slug: string,
      o: { readonly because: string; readonly atOnce: boolean },
    ): Promise<{ readonly lastOrderOn: PlainDate }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const because = said(o.because, "because");
        const s = await shop(tx, slug);
        if (!sells(s)) throw new Refused("too_late", { why: "not_open" });
        const notice = await tx.ourShops.noticeOf(s.id);
        if (notice && !(o.atOnce && notice.lastOrderOn > localTime(now, s.timeZone).day)) {
          throw new Refused("changed_meanwhile", { why: "given" });
        }
        const today = localTime(now, s.timeZone).day;
        const lastOrderOn = o.atOnce ? today : addDays(today, NOTICE_DAYS);
        await tx.ourShops.endWith(s.id, { because, lastOrderOn, by: us.email, at: now });
        if (o.atOnce) await tx.ourShops.hold(s.id, { note: because, by: us.email, at: now });
        await tx.outbox.add({
          kind: "email",
          email: "notice_from_us",
          about: { roasteryId: s.id, at: now.toISOString() },
        });
        await write(tx, us, slug, "shop_closed", { after: { lastOrderOn, atOnce: o.atOnce }, because });
        return { lastOrderOn };
      }),

    /** We changed our mind, before the last day. */
    takeNoticeBack: (us: Us, slug: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const why = said(because, "because");
        const s = await shop(tx, slug);
        const notice = await tx.ourShops.noticeOf(s.id);
        if (!notice?.byUs || notice.isOver) throw new Refused("changed_meanwhile");
        await tx.ourShops.takeNoticeBack(s.id, clock.now());
        await tx.outbox.add({
          kind: "email",
          email: "notice_taken_back",
          about: { roasteryId: s.id, at: clock.now().toISOString() },
        });
        await write(tx, us, slug, "shop_stays", { because: why });
      }),

    /** Somebody had the page who should not. It has never sold anything, so it is nobody's again, and waits for our look at its facts. */
    freePage: (us: Us, slug: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const why = said(because, "because");
        const s = await shop(tx, slug);
        if (s.status !== "page_only" && s.status !== "onboarding") {
          throw new Refused("too_late", { why: "has_sold" });
        }
        // Afterwards nobody is on its team who could be asked for an address.
        for (const to of await tx.ourShops.people(s.id)) {
          await tx.outbox.add({
            kind: "email",
            email: "page_taken_back",
            about: { to, name: s.name, shopId: s.id, because: why.slice(0, 1000) },
          });
        }
        // What we typed in and nobody published yet is deleted, and the public page never knew of it.
        const typed = await tx.prepared.get(s.id);
        const files =
          typed && !typed.finishedAt
            ? await tx.prepared.forget(s.id)
            : await tx.ourShops.freePage(s.id, why, clock.now());
        if (files.length > 0) await tx.outbox.add({ kind: "remove_files", about: { keys: files.join(" ") } });
        await write(tx, us, slug, "page_freed", { because: why });
      }),

    /** "You can come back any day." They have their page again, and open it like the first time. */
    comeBack: (us: Us, slug: string, because: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const why = said(because, "because");
        const s = await shop(tx, slug);
        if (s.status !== "offboarded") throw new Refused("changed_meanwhile");
        if (!(await tx.ourShops.comeBack(s.id, clock.now()))) {
          throw new Refused("too_late", { why: "somebody_else" });
        }
        await write(tx, us, slug, "shop_back", { because: why });
      }),
  };
}
