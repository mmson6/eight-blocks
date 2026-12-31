import {
  addDays,
  type CostKind,
  cents,
  commissionFor,
  DEFAULT_FEE_PLAN_CODE,
  type Desk,
  type FarBack,
  type FoodPaperKind,
  licenseOf,
  localTime,
  type NumbersSetting,
  type NumbersShop,
  type PersonOfShop,
  type PlainDate,
  type Purchase,
  type Reader,
  type ReceiptRow,
  type ReceiptWords,
  type StepRow,
  type Who,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { readPricingData } from "../fee-plan-reader";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { isPerson } from "../team-role";

// The owner's desk, read row by row. What somebody may not see comes back empty: the database decides that.

const money = (n: number | null) => (n === null ? null : cents(n));
/** A year and a half of single payments and batches is as far as any page looks back. A folder may ask for more. */
const KEEP_DAYS = 560;
const MOST_BATCHES = 2000;

const NO_WORDS: ReceiptWords = {
  paidTo: null,
  paidOn: null,
  amount: null,
  orAmount: null,
  category: null,
  currency: null,
  isReceipt: true,
  green: [],
};
export const receiptOf = (r: Selectable<DB["receipt"]>, timeZone: string): ReceiptRow => ({
  id: r.id,
  fileKey: r.file_key,
  cameBy: r.came_by,
  from: r.from_whom,
  words: { ...NO_WORDS, ...(r.was_read as unknown as Partial<ReceiptWords>) },
  on: localTime(r.created_at, timeZone).day,
});

export async function readDesk(
  trx: Scoped,
  shopId: string,
  timeZone: string,
  today: PlainDate,
  far?: FarBack,
): Promise<Desk> {
  const mine = <T extends keyof DB & string>(table: T) => sql<Selectable<DB[T]>>`
    select * from ${sql.table(table)} where roastery_id = ${shopId}`;
  const usual = addDays(today, -KEEP_DAYS);
  const since = far && far.since < usual ? far.since : usual;
  const day = (at: Date) => localTime(at, timeZone).day;

  const setting = (await mine("numbers_setting").execute(trx)).rows[0];
  const suppliers = (await mine("supplier").execute(trx)).rows;
  const lots = (await mine("green_lot").execute(trx)).rows;
  const bought = (await mine("green_purchase").execute(trx)).rows;
  const counted = (await mine("green_count").execute(trx)).rows;
  let batchRows = trx
    .selectFrom("roast_batch")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("roasted_at", "desc");
  if (!far) batchRows = batchRows.limit(MOST_BATCHES);
  const batches = await batchRows.execute();
  const [oldest] = (
    await sql<{ day: PlainDate | null }>`
      select least((select min(paid_on) from expense where roastery_id = ${shopId}),
                   (select min(starts_on) from sales_total where roastery_id = ${shopId}),
                   (select min(covers_from) from business_file where roastery_id = ${shopId})) as day`.execute(
      trx,
    )
  ).rows;
  const regular = (await mine("regular_cost").execute(trx)).rows;
  const expenses = await trx
    .selectFrom("expense")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("paid_on", ">=", since)
    .orderBy("paid_on", "desc")
    .orderBy("created_at", "desc")
    .execute();
  const receipts = await trx
    .selectFrom("receipt")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("status", "=", "waiting")
    .orderBy("created_at")
    .execute();
  const balance = await trx
    .selectFrom("bank_balance")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("on_date", "desc")
    .limit(1)
    .executeTakeFirst();
  const typist = balance ? await nameOf(trx, shopId, balance.typed_by) : null;
  const filings = await trx
    .selectFrom("tax_filing")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("period_start", "desc")
    .execute();
  const asides = await trx
    .selectFrom("tax_aside")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("on_date")
    .orderBy("created_at")
    .execute();
  const years = (await mine("tax_year").execute(trx)).rows;
  const buyers = await trx
    .selectFrom("wholesale_customer")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("created_at")
    .orderBy("name")
    .execute();
  const taxed = (await mine("wholesale_taxed").execute(trx)).rows;
  const months = await sql<{
    month: string;
    company: string;
    account_id: string;
    certificate_from: PlainDate | null;
    taxed: boolean;
    we_file: boolean;
    cents: number;
  }>`select * from app_wholesale_months(${shopId}) order by month, company`.execute(trx);
  const owed = await sql<{
    number: string;
    company: string;
    due_on: PlainDate;
    ours: boolean;
    cents: number;
  }>`select * from app_wholesale_bills(${shopId}) order by due_on, number`.execute(trx);
  const events = await trx
    .selectFrom("plan_event")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("starts_on")
    .execute();
  const notes = await trx
    .selectFrom("timeline_note")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .orderBy("on_date", "desc")
    .orderBy("created_at", "desc")
    .execute();
  const goal = await trx
    .selectFrom("goal")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("ended_at", "is", null)
    .executeTakeFirst();
  const monthNotes = (await mine("month_note").execute(trx)).rows;
  const steps = await trx
    .selectFrom("review_step")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("answer", "is not", null)
    .where("week_start", ">=", since)
    .execute();
  const typed = await trx
    .selectFrom("sales_total")
    .selectAll()
    .where("roastery_id", "=", shopId)
    .where("ends_on", ">=", since)
    .orderBy("starts_on", "desc")
    .execute();
  const files = await trx
    .selectFrom("business_file")
    .select(["id", "kind", "place", "name", "sent_at", "covers_until"])
    .where("roastery_id", "=", shopId)
    .where("done_at", "is not", null)
    .orderBy("sent_at", "desc")
    .execute();
  const shelf = (await mine("roasted_count").execute(trx)).rows;

  return {
    setting: settingOf(setting, timeZone),
    suppliers: suppliers
      .map((s) => ({
        id: s.id,
        name: s.name,
        contact: s.contact,
        email: s.email,
        leadDays: s.lead_days,
        payWhen: s.pay_when,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    lots: lots.map((l) => ({
      id: l.id,
      supplierId: l.supplier_id,
      name: l.name,
      code: l.lot_code,
      harvest: l.harvest,
      bagLb: Number(l.bag_lb),
      safetyDays: l.safety_days,
      isLast: l.is_last,
      closed: l.closed_on !== null,
    })),
    bought: bought
      .map((b) => ({
        id: b.id,
        lotId: b.green_lot_id,
        pounds: Number(b.pounds),
        centsPerLb: cents(b.cents_per_lb),
        orderedOn: b.ordered_on,
        expectedOn: b.expected_on,
        arrivedOn: b.arrived_on,
        needsPrice: b.needs_price,
        saidBy: b.arrived_said_by,
      }))
      .sort((a, b) => ((a.arrivedOn ?? "9") < (b.arrivedOn ?? "9") ? 1 : -1)),
    counted: counted
      .map((c) => ({
        lotId: c.green_lot_id,
        on: day(c.counted_at),
        pounds: Number(c.pounds),
        books: c.books_pounds === null ? null : Number(c.books_pounds),
        at: c.counted_at,
      }))
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map(({ at: _, ...c }) => c),
    oldest: oldest?.day ?? null,
    batches: batches.map((b) => {
      const at = localTime(b.roasted_at, timeZone);
      return {
        id: b.id,
        coffeeId: b.product_id,
        on: at.day,
        at: at.minutes,
        number: b.batch_number,
        greenLb: Number(b.green_lb),
        roastedLb: Number(b.roasted_lb),
        note: b.note,
        fromFile: b.comes_from === "file",
        roastId: b.roast_id,
        by: b.weighed_by,
        because: b.because,
        gotAway: b.got_away,
        was:
          b.was_green_lb === null || b.was_roasted_lb === null
            ? null
            : { greenLb: Number(b.was_green_lb), roastedLb: Number(b.was_roasted_lb) },
      };
    }),
    regular: regular
      .map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category as CostKind,
        amount: cents(r.amount_cents),
        every: r.every,
        nextOn: r.next_on,
        startsOn: r.starts_on,
        endedOn: r.ended_on,
        at: r.created_at,
      }))
      .sort((a, b) => a.at.getTime() - b.at.getTime() || a.name.localeCompare(b.name))
      .map(({ at: _, ...r }) => r),
    expenses: expenses.map((e) => ({
      id: e.id,
      paidOn: e.paid_on,
      paidTo: e.paid_to,
      category: e.category as CostKind,
      amount: cents(e.amount_cents),
      note: e.note,
      lastsYears: e.lasts_years,
      regularId: e.regular_cost_id,
      receiptId: e.receipt_id,
    })),
    receipts: receipts.map((r) => receiptOf(r, timeZone)),
    balance: balance ? { on: balance.on_date, amount: cents(balance.amount_cents), by: typist ?? "" } : null,
    filings: filings.map((f) => ({
      from: f.period_start,
      until: f.period_end,
      dueOn: f.due_on,
      filedOn: f.filed_on,
      paid: money(f.paid_cents),
      confirmation: f.confirmation,
      sheet: f.sheet as unknown as Record<string, number>,
    })),
    asides: asides.map((a) => ({
      kind: a.kind,
      on: a.on_date,
      amount: cents(a.amount_cents),
      forDue: a.for_due_date,
    })),
    years: years.map((y) => ({
      year: y.year,
      miles: y.miles,
      homeOffice: y.home_office_sqft,
    })),
    buyers: buyers.map((b) => ({
      id: b.id,
      name: b.name,
      email: b.email,
      sellsItOn: b.sells_it_on,
      certificate: b.resale_certificate,
      certificateFrom: b.certificate_from,
      hasPaper: b.certificate_key !== null,
      bought: new Map(
        taxed
          .filter((t) => t.wholesale_customer_id === b.id)
          .map((t) => [t.period_start, cents(t.amount_cents)] as const),
      ),
    })),
    business: {
      months: months.rows.map((m) => ({
        month: m.month,
        company: m.company,
        accountId: m.account_id,
        certificateFrom: m.certificate_from,
        taxed: m.taxed,
        weFile: m.we_file,
        amount: cents(m.cents),
      })),
      bills: owed.rows.map((b) => ({
        number: b.number,
        company: b.company,
        dueOn: b.due_on,
        isOurs: b.ours,
        amount: cents(b.cents),
      })),
    },
    events: events.map((e) => ({
      id: e.id,
      name: e.name,
      from: e.starts_on,
      until: e.ends_on,
      again: e.again,
      extraBags: e.extra_bags,
      coffeeId: e.product_id,
    })),
    notes: notes.map((n) => ({
      id: n.id,
      on: n.on_date,
      about: n.about,
      body: n.body,
      everyYear: n.every_year,
    })),
    goal: goal ? { amount: cents(goal.amount_cents), by: goal.by_date, since: day(goal.created_at) } : null,
    monthNotes: monthNotes.map((n) => ({
      month: n.month.slice(0, 7),
      wentWell: n.went_well,
      toChange: n.to_change,
    })),
    steps: steps.flatMap((s): StepRow[] =>
      s.answer === "done" || s.answer === "not_now"
        ? [
            {
              week: s.week_start,
              kind: s.kind,
              about: s.about,
              answer: s.answer,
              on: s.answered_at ? day(s.answered_at) : s.week_start,
              showAgainOn: s.show_again_on,
            },
          ]
        : [],
    ),
    typed: typed.flatMap((t) =>
      t.place === "other"
        ? []
        : [
            {
              place: t.place,
              what: t.what,
              from: t.starts_on,
              until: t.ends_on,
              amount: cents(t.amount_cents),
              on: day(t.updated_at),
            },
          ],
    ),
    files: files.map((f) => ({
      id: f.id,
      kind: f.kind,
      place: f.place,
      name: f.name,
      on: day(f.sent_at),
      coversUntil: f.covers_until,
    })),
    shelf: shelf.map((s) => ({ sizeId: s.product_variant_id, on: s.counted_on, bags: s.bags })),
  };
}

const settingOf = (s: Selectable<DB["numbers_setting"]> | undefined, timeZone: string): NumbersSetting => ({
  startedOn: s ? localTime(s.started_at, timeZone).day : null,
  startDone: s?.start_done_at != null,
  cashFloor: cents(s?.cash_floor_cents ?? 0),
  incomeTaxBps: s?.income_tax_bps ?? null,
  salesTaxEvery: s?.sales_tax_every ?? null,
  wholesaleLb: money(s?.wholesale_lb_cents ?? null),
  wholesaleBagLb: Number(s?.wholesale_bag_lb ?? 5),
  wholesaleBag: money(s?.wholesale_bag_cents ?? null),
  sellsDrinks: s?.sells_drinks_too ?? false,
  drinksCostBps: s?.drinks_cost_bps ?? 3000,
});

/** The name of somebody who is or was on the team. */
const nameOf = (trx: Scoped, shopId: string, userId: string): Promise<string | null> =>
  asSystem(trx, async () => {
    const row = await trx
      .selectFrom("auth_user as u")
      .innerJoin("roastery_member as m", "m.user_id", "u.id")
      .select("u.name")
      .where("u.id", "=", userId)
      .where("m.roastery_id", "=", shopId)
      .executeTakeFirst();
    return row?.name ?? null;
  });

export async function readNumbersShop(
  trx: Scoped,
  who: Who,
  shopId: string,
  now: Date,
): Promise<NumbersShop> {
  const shop = await trx
    .selectFrom("roastery")
    .select(["id", "slug", "name", "timezone", "market_id"])
    .where("id", "=", shopId)
    .executeTakeFirstOrThrow();
  const { day: today } = localTime(now, shop.timezone);
  const listing = await trx
    .selectFrom("listing")
    .select(["city", "region"])
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();
  const street =
    who.kind === "numbers"
      ? null
      : ((
          await trx
            .selectFrom("listing")
            .select("street")
            .where("roastery_id", "=", shopId)
            .executeTakeFirst()
        )?.street ?? null);
  const region = listing?.region ?? "";
  const town = listing?.city ?? "";
  const open = await trx
    .selectFrom("pickup_window")
    .select("weekday")
    .distinct()
    .where("roastery_id", "=", shopId)
    .execute();
  const daysOff = await trx
    .selectFrom("closure")
    .select(["starts_on", "ends_on"])
    .where("roastery_id", "=", shopId)
    .execute();
  const roastDays = await trx
    .selectFrom("roast_schedule")
    .select("weekday")
    .distinct()
    .where("roastery_id", "=", shopId)
    .execute();
  const machine = await trx
    .selectFrom("roaster_machine")
    .select(["largest_batch_lb", "smallest_batch_lb", "batches_a_day"])
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();
  // Which bank it goes to is read with our own rights: whoever has sold the roastery gets theirs at another one.
  const payouts = await asSystem(trx, () =>
    trx
      .selectFrom("payout as p")
      .innerJoin("roastery as r", "r.id", "p.roastery_id")
      .select(["p.arrives_on", "p.amount_cents", "p.kind"])
      .where("p.roastery_id", "=", shopId)
      .where("p.status", "in", ["planned", "sent"])
      .where("p.arrives_on", ">=", today)
      .where((e) =>
        e.or([
          e("p.stripe_account_id", "is", null),
          e("p.stripe_account_id", "=", e.ref("r.stripe_account_id")),
        ]),
      )
      .execute(),
  );
  const papers = await trx
    .selectFrom("roastery_license")
    .select(["kind", "status", "valid_until"])
    .where("roastery_id", "=", shopId)
    .where("status", "<>", "rejected")
    .execute();
  const market = await trx
    .selectFrom("market")
    .select(["tax_filed_by", "card_rate_bps", "card_fixed_cents"])
    .where("id", "=", shop.market_id)
    .executeTakeFirstOrThrow();
  const rule = await trx
    .selectFrom("sales_tax_rule")
    .selectAll()
    .where("region", "=", region)
    .where("valid_from", "<=", today)
    .orderBy("valid_from", "desc")
    .limit(1)
    .executeTakeFirst();
  const rates = await trx.selectFrom("sales_tax_rate").selectAll().where("region", "=", region).execute();
  const holidays = await trx.selectFrom("carrier_holiday").select("on_date").execute();
  const page = await trx
    .selectFrom("product")
    .select(["id", "name", "kind", "on_sale_until"])
    .where("roastery_id", "=", shopId)
    .where("status", "=", "published")
    .orderBy("sort_order")
    .orderBy("created_at")
    .execute();
  const photos =
    who.kind === "numbers" || page.length === 0
      ? []
      : await trx
          .selectFrom("product_photo")
          .select(["product_id", "file_key"])
          .where(
            "product_id",
            "in",
            page.map((p) => p.id),
          )
          .orderBy("sort_order")
          .execute();
  const changes = await trx
    .selectFrom("price_change as c")
    .innerJoin("product_variant as v", "v.id", "c.product_variant_id")
    .select(["v.product_id", "v.grams", "c.old_cents", "c.new_cents", "c.changed_at"])
    .where("c.roastery_id", "=", shopId)
    .execute();
  const moved = await trx
    .selectFrom("roast")
    .select(["moved_from", "roast_on"])
    .where("roastery_id", "=", shopId)
    .where("moved_from", "is not", null)
    .where("roast_on", ">=", addDays(today, -120))
    .execute();
  const half = addDays(today, -183);
  const own = await trx
    .selectFrom("own_problem")
    .select(["kind", "cost_cents"])
    .where("roastery_id", "=", shopId)
    .where("happened_on", ">=", half)
    .execute();
  const here = await trx
    .selectFrom("problem_report as r")
    .innerJoin("orders as o", "o.id", "r.order_id")
    .select(["r.reason", "r.amount_cents"])
    .where("o.roastery_id", "=", shopId)
    .where("r.cost_on", "=", "roastery")
    // Who would pay stands there from the first moment on. It costs something once somebody has decided.
    .where("r.status", "=", "approved")
    .where("r.created_at", ">=", sql<Date>`${half}::date`)
    .execute();
  const mistakes = new Map<string, { count: number; sum: number }>();
  for (const [problem, amount] of [
    ...own.map((p) => [p.kind, p.cost_cents] as const),
    ...here.map((p) => [p.reason, p.amount_cents] as const),
  ]) {
    const before = mistakes.get(problem) ?? { count: 0, sum: 0 };
    mistakes.set(problem, { count: before.count + 1, sum: before.sum + amount });
  }
  const pricing = await asSystem(trx, () => readPricingData(trx, shopId));
  const rate = (orderSeq: "first" | "repeat") =>
    commissionFor(pricing, { acquisition: "platform", orderSeq, at: now }).rateBps;
  const plan = pricing.assignments.find((a) => a.startsAt <= now && (a.endsAt === null || a.endsAt > now));
  const license = licenseOf(
    papers.flatMap((p) =>
      p.kind === "organic"
        ? []
        : [{ kind: p.kind as FoodPaperKind, approved: p.status === "approved", validUntil: p.valid_until }],
    ),
  );
  // Once a new paper is here, nobody needs to be reminded of it.
  const newPaper = papers.some((p) => p.status === "pending" && p.kind === "retail_food");
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    timeZone: shop.timezone,
    address: [street, town].filter(Boolean).join(", ") || null,
    town,
    region,
    openDays: open.map((o) => o.weekday),
    daysOff: daysOff.map((d) => ({ from: d.starts_on, until: d.ends_on })),
    roastDays: roastDays.map((r) => r.weekday),
    machine: machine
      ? {
          largestLb: Number(machine.largest_batch_lb),
          smallestLb: Number(machine.smallest_batch_lb),
          batchesADay: machine.batches_a_day,
        }
      : null,
    payouts: payouts.flatMap((p) =>
      p.arrives_on ? [{ on: p.arrives_on, cents: cents(p.amount_cents), kind: p.kind }] : [],
    ),
    licenseEndsOn: newPaper ? null : license.validUntil,
    taxFiledBy: market.tax_filed_by,
    tax: rule
      ? {
          rules: {
            dueDay: rule.due_day,
            monthlyAbove: cents(rule.monthly_above_cents),
            quarterlyAbove: cents(rule.quarterly_above_cents),
            onTimeDiscountBps: rule.on_time_discount_bps,
            onTimeDiscountCap: cents(rule.on_time_cap_cents),
            holidays: holidays.map((h) => h.on_date),
          },
          form: rule.form_name,
          site: rule.site_name,
          siteUrl: rule.site_url,
          resaleForm: rule.resale_form,
          lines: rule.form_lines as unknown as Record<string, string>,
          marketplaceFrom: cents(rule.marketplace_from_cents),
        }
      : null,
    taxRates: rates.map((r) => ({
      region: r.region,
      town: r.town,
      kind: r.kind,
      rateBps: r.rate_bps,
      validFrom: r.valid_from,
      checkedOn: r.checked_on,
    })),
    taxNote:
      rates
        .filter((r) => r.town.toLowerCase() === town.toLowerCase() && r.note && r.valid_from <= today)
        .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1))[0]?.note ?? null,
    page: page.map((p) => ({
      id: p.id,
      name: p.name,
      photo: photos.find((f) => f.product_id === p.id)?.file_key ?? null,
      isSet: p.kind === "set",
      until: p.on_sale_until,
    })),
    priceChanges: changes.map((c) => ({
      coffeeId: c.product_id,
      grams: c.grams ?? 0,
      from: cents(c.old_cents),
      to: cents(c.new_cents),
      on: localTime(c.changed_at, shop.timezone).day,
    })),
    movedRoasts: moved.flatMap((m) => (m.moved_from ? [{ from: m.moved_from, to: m.roast_on }] : [])),
    mistakes: [...mistakes].map(([problem, m]) => ({ problem, count: m.count, cents: cents(m.sum) })),
    here: {
      rateBps: market.card_rate_bps,
      fixed: cents(market.card_fixed_cents),
      firstBps: rate("first"),
      againBps: rate("repeat"),
      isPartner:
        plan !== undefined &&
        pricing.plans.find((p) => p.id === plan.feePlanId)?.family !== DEFAULT_FEE_PLAN_CODE,
    },
  };
}

/** Everybody of the team who may open the numbers. */
export const readReaders = (trx: Scoped, shopId: string): Promise<Reader[]> =>
  asSystem(trx, async () => {
    const rows = await trx
      .selectFrom("roastery_member as m")
      .innerJoin("auth_user as u", "u.id", "m.user_id")
      .select(["u.id", "u.name", "u.email", "m.role"])
      .where("m.roastery_id", "=", shopId)
      .where((eb) =>
        eb.or([eb("m.role", "in", ["owner", "manager", "accountant"]), eb("m.sees_review", "=", true)]),
      )
      .orderBy("m.created_at")
      .orderBy("u.name")
      .execute();
    return rows.filter(isPerson).map((r) => ({ userId: r.id, name: r.name, email: r.email, role: r.role }));
  });

export async function readPeople(
  trx: Scoped,
  who: Who,
  shopId: string,
  since: PlainDate,
  timeZone: string,
): Promise<{ purchases: Purchase[]; persons: Map<string, PersonOfShop> }> {
  // The nightly job may not read the list of customers. For counting, the number of a person is enough.
  const job = who.kind === "numbers";
  const person = job
    ? sql<string>`o.own_customer_id::text`
    : sql<string>`coalesce(md5(lower(c.email::text) || ${shopId}::text), o.own_customer_id::text)`;
  const own = await sql<{
    id: string;
    person: string;
    on: PlainDate;
    place: "counter" | "website" | "wholesale";
    cents: number;
  }>`
    select o.id, ${person} as person, (o.sold_at at time zone ${timeZone})::date as "on", o.place, o.amount_cents as cents
    from imported_order o ${job ? sql`` : sql`left join own_customer c on c.id = o.own_customer_id`}
    where o.roastery_id = ${shopId} and o.own_customer_id is not null and o.sold_at >= ${since}::date
      and o.amount_cents > 0 and o.place <> 'wholesale'`.execute(trx);
  const lines = await sql<{ id: string; coffee: string | null; grams: number | null; quantity: number }>`
    select l.imported_order_id as id, l.product_id as coffee, l.grams, l.quantity
    from imported_order_line l join imported_order o on o.id = l.imported_order_id
    where o.roastery_id = ${shopId} and o.own_customer_id is not null and o.sold_at >= ${since}::date
      and l.what = 'coffee' and l.quantity > 0`.execute(trx);
  const here = await sql<{
    order_id: string;
    on_day: PlainDate;
    person: string;
    name: string | null;
    brought_by: "roastery" | "platform";
    follows: boolean;
  }>`select * from app_order_people(${shopId}, ${since})`.execute(trx);
  const hereBags = await sql<{
    order_id: string;
    product_id: string;
    grams: number;
    quantity: number;
    unit_price_cents: number;
  }>`
    select order_id, product_id, grams, quantity, unit_price_cents
    from app_order_bags(${shopId}, ${since}, ${addDays(since, 4000)}) where not new_bag`.execute(trx);

  const bagsOf = <T extends { quantity: number; grams: number | null }>(
    rows: readonly T[],
    id: (r: T) => string,
    coffee: (r: T) => string | null,
  ) => {
    const by = new Map<string, Purchase["bags"][number][]>();
    for (const r of rows) {
      const list = by.get(id(r)) ?? [];
      list.push({ coffeeId: coffee(r), grams: r.grams, quantity: r.quantity });
      by.set(id(r), list);
    }
    return by;
  };
  const ownBags = bagsOf(
    lines.rows,
    (r) => r.id,
    (r) => r.coffee,
  );
  const ourBags = bagsOf(
    hereBags.rows,
    (r) => r.order_id,
    (r) => r.product_id,
  );
  const paid = new Map<string, number>();
  for (const b of hereBags.rows) {
    paid.set(b.order_id, (paid.get(b.order_id) ?? 0) + b.quantity * b.unit_price_cents);
  }

  const persons = new Map<string, PersonOfShop>();
  for (const p of here.rows) {
    const before = persons.get(p.person);
    persons.set(p.person, {
      id: p.person,
      name: before?.name ?? p.name,
      mayWrite: false,
      follows: p.follows,
    });
  }
  if (!job) {
    const list = await sql<{ person: string; name: string | null; may_write: boolean }>`
      select md5(lower(email::text) || roastery_id::text) as person, name, may_write
      from own_customer where roastery_id = ${shopId}`.execute(trx);
    for (const c of list.rows) {
      const before = persons.get(c.person);
      persons.set(c.person, {
        id: c.person,
        name: c.name ?? before?.name ?? null,
        mayWrite: c.may_write,
        follows: before?.follows ?? false,
      });
    }
  }
  return {
    persons,
    purchases: [
      ...own.rows.map(
        (o): Purchase => ({
          person: o.person,
          on: o.on,
          by: o.place === "counter" ? "card" : "website",
          cents: cents(o.cents),
          bags: ownBags.get(o.id) ?? [],
        }),
      ),
      ...here.rows.map(
        (o): Purchase => ({
          person: o.person,
          on: o.on_day,
          by: o.brought_by === "roastery" ? "card" : "eightblocks",
          cents: cents(paid.get(o.order_id) ?? 0),
          bags: ourBags.get(o.order_id) ?? [],
        }),
      ),
    ],
  };
}
