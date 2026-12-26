import { shopPeople } from "@hereabouts/adapters";
import {
  type AlertTopic,
  asPerson,
  cashPage,
  greenOrderPage,
  incomeTaxPage,
  localTime,
  lossOf,
  monthPage,
  type OpenNumbers,
  plainDate,
  salesTaxPage,
  type WeekPage,
  weekPage,
} from "@hereabouts/core";
import * as mails from "@hereabouts/emails";
import * as w from "@hereabouts/words";
import type { MailContext, Outgoing, WriteMail } from "./mail-room";

// The emails about the owner's numbers (5.59 to 5.64, 5.70 to 5.72, 5.76). The numbers are read as the nightly job reads
// them, and only here, in the moment in which the email leaves. Nothing of it is stored or logged.

const TEAM = ["owner", "manager"] as const;

/** Opens the numbers of one shop for one email. Null: the shop is gone. */
const look = <T>(
  context: MailContext,
  about: Readonly<Record<string, string>>,
  page: (at: OpenNumbers) => Promise<T> | T,
) => context.numbers({ who: { kind: "numbers" }, shopId: about.shopId ?? "" }, page);

const pageOf = ({ config }: MailContext, at: Pick<OpenNumbers, "shop">, to: string): string =>
  `${config.webUrl}/roaster/${at.shop.slug}${to}`;

/** The same words to everybody of the team who has not switched them off. */
async function toReaders(
  context: MailContext,
  shop: { readonly id: string; readonly timeZone: string },
  topic: AlertTopic | null,
  key: string,
  mail: mails.Mail,
  o: {
    readonly atOnce?: true;
    readonly roles?: readonly ("owner" | "manager")[];
    readonly not?: string;
  } = {},
): Promise<Outgoing[]> {
  const people = await shopPeople(context.trx, shop.id, topic, o.roles ?? TEAM);
  return people
    .filter((p) => p.userId !== o.not)
    .map((p) => ({
      to: p.email,
      key,
      timeZone: shop.timeZone,
      mail,
      ...(o.atOnce ? { atOnce: true as const } : {}),
    }));
}
const shopOf = (at: OpenNumbers) => ({ id: at.shop.id, timeZone: at.shop.timeZone });

/** "From your register’s file, your store’s file, and one typed number." */
function sourcesOf(at: OpenNumbers, week: WeekPage): string {
  const from = at.book.week(plainDate(week.from));
  const files = from.places.filter((p) => p.how === "file").map((p) => p.place);
  const typed = from.places.filter((p) => p.how === "typed").length;
  const names: string[] = files.map((p) =>
    p === "counter" ? "your register’s file" : p === "website" ? "your store’s file" : "your wholesale file",
  );
  if (typed > 0) names.push(`${w.numberWord(typed)} typed ${typed === 1 ? "number" : "numbers"}`);
  if (from.places.some((p) => p.place === "hereabouts")) names.push("your orders here");
  return names.length === 0 ? "" : `From ${w.list(names)}.`;
}

const weekReady: WriteMail = async (context, about) => {
  const found = await look(context, about, async (at) => {
    const week = await weekPage(at, plainDate(about.week ?? ""));
    if (!week?.complete) return null;
    const people = await at.people();
    const link = (to: string) => pageOf(context, at, to);
    // Two lines that one can switch on (18.9). They wait for Monday, because waiting costs nothing.
    const quiet = people.quiet.filter((q) => q.name !== null).slice(0, 3);
    const priced = at.desk.bought.flatMap((b) => {
      if (!b.arrivedOn || b.arrivedOn < week.from) return [];
      const before = at.desk.bought.find(
        (x) => x.lotId === b.lotId && x.arrivedOn && x.arrivedOn < (b.arrivedOn ?? ""),
      );
      return before && before.centsPerLb !== b.centsPerLb
        ? [{ name: at.lotWord(b.lotId), now: b.centsPerLb, before: before.centsPerLb, lotId: b.lotId }]
        : [];
    });
    const season =
      at
        .season()
        ?.steps.filter(
          (s) => s.on >= at.today && s.on <= plainDate(week.until > at.today ? week.until : at.today),
        ) ?? [];
    return {
      shop: shopOf(at),
      week,
      isFirst: week.weeksSoFar === 1,
      steps: week.steps.map((s) => {
        const words = w.stepWords(s as w.StepForWords, at.today);
        return { ...words, url: link(words.to) };
      }),
      more: {
        regular_quiet:
          quiet.length > 0
            ? [
                {
                  text: `${w.list(quiet.map((q) => q.name ?? ""))} ${quiet.length === 1 ? "has" : "have"} gone quiet`,
                  url: link("/review/customers"),
                },
              ]
            : [],
        green_price: priced.map((p) => ({
          text: `${p.name} costs ${w.usd(p.now)} a pound now, ${w.usd(p.before)} before`,
          url: link(`/ahead/green/${p.lotId}`),
        })),
        season_dates: season.map((s) => ({
          text: `${w.SEASON_STEPS[s.what]?.title ?? s.what}, ${w.monthDay(s.on)}`,
          url: link("/ahead/seasons"),
        })),
      },
      sources: sourcesOf(at, week),
      url: link(`/review?week=${week.from}`),
      weighUrl: link("/roasts/weigh"),
      sourcesUrl: link("/review/sources"),
    };
  });
  if (!found) return [];
  const { week, shop } = found;
  if (found.isFirst) {
    // Sent once, whatever is switched off: it is the answer to a set-up of five minutes.
    return toReaders(
      context,
      shop,
      null,
      `first_review:${shop.id}`,
      mails.firstReview({ kept: week.kept, url: found.url, weighUrl: found.weighUrl }),
    );
  }
  const wants = async (topic: AlertTopic) =>
    new Set((await shopPeople(context.trx, shop.id, topic, TEAM)).map((p) => p.userId));
  const [quiet, price, season] = [
    await wants("regular_quiet"),
    await wants("green_price"),
    await wants("season_dates"),
  ];
  const people = await shopPeople(context.trx, shop.id, "monday_review", TEAM);
  return people.map((p) => ({
    to: p.email,
    key: `week_ready:${shop.id}:${week.from}`,
    timeZone: shop.timeZone,
    mail: mails.weekReady({
      title: week.title,
      from: week.from,
      until: week.until,
      kept: week.kept,
      change: week.changed?.dollars ?? null,
      yearBefore: week.yearBefore,
      bars: week.bars.map((b) => ({ from: b.from, kept: b.kept })),
      steps: found.steps,
      more: [
        ...(quiet.has(p.userId) ? found.more.regular_quiet : []),
        ...(price.has(p.userId) ? found.more.green_price : []),
        ...(season.has(p.userId) ? found.more.season_dates : []),
      ],
      sources: found.sources,
      url: found.url,
      sourcesUrl: found.sourcesUrl,
    }),
  }));
};

const numberMissing: WriteMail = async (context, about) => {
  const week = plainDate(about.week ?? "");
  const found = await look(context, about, async (at) => {
    const n = at.book.week(week);
    if (n.missing.length === 0 || week !== at.book.lastWeek) return null;
    const waiting = await at.tx.connections.waitingFiles(at.shop.id);
    return {
      shop: shopOf(at),
      places: n.missing.map((place) => {
        const file = at.desk.files.find((f) => f.kind === "sales" && f.place === place);
        const waits = waiting.find((x) => x.place === place);
        const covered = at.book.facts.covered.filter((c) => c.place === place).map((c) => c.until);
        const typed = at.desk.typed
          .filter((t) => t.place === place && t.what === "coffee")
          .map((t) => t.until);
        return {
          place,
          lastDay: [...covered, ...typed].sort().at(-1) ?? null,
          sendsFiles: file !== undefined,
          waitsUrl: waits ? pageOf(context, at, `/review/files/${waits.fileId}`) : null,
        };
      }),
      fileUrl: pageOf(context, at, "/review/files/new"),
      typeUrl: pageOf(context, at, `/review/week?week=${week}`),
    };
  });
  if (!found) return [];
  const { shop, ...d } = found;
  return toReaders(
    context,
    shop,
    "monday_review",
    `number_missing:${shop.id}:${week}`,
    mails.numberMissing(d),
  );
};

const monthReady: WriteMail = async (context, about) => {
  const month = (about.month ?? "").slice(0, 7);
  const found = await look(context, about, (at) => {
    const page = monthPage(at, month);
    if (!page) return null;
    const { now, before, best } = page;
    const more = before && before.sales > 0 ? Math.round((now.sales / before.sales - 1) * 100) : null;
    const shopLine =
      before && Math.abs(now.shop - before.shop) <= 20
        ? `${w.dollars(now.shop)}, the same`
        : w.dollars(now.shop);
    const facts: [string, string][] = [
      [
        "Sales",
        `${w.dollars(now.sales)}${more === null || more === 0 ? "" : `, ${more > 0 ? "up" : "down"} ${Math.abs(more)}%`}`,
      ],
      ["The shop", shopLine],
      ...(now.oneOffs > 0
        ? [["Repairs and other one-offs", `${w.dollars(now.oneOffs)}, once`] as [string, string]]
        : []),
      ...(best
        ? [["Best coffee", `${best.name}, ${w.whole(best.leftAWeek)} left each week`] as [string, string]]
        : []),
    ];
    return {
      shop: shopOf(at),
      title: page.title,
      yearBefore: before ? { month: `${month}-01`, kept: before.kept * 100 } : null,
      facts,
      notesFrom: page.noteBefore ? `${page.noteBefore.month}-01` : null,
      month: `${month}-01`,
      url: pageOf(context, at, `/review/month?month=${month}`),
      shareUrl: pageOf(context, at, `/review/month?month=${month}&send=1`),
    };
  });
  if (!found) return [];
  const { shop, ...d } = found;
  return toReaders(context, shop, "monday_review", `month_ready:${shop.id}:${month}`, mails.monthReady(d));
};

const orderGreen: WriteMail = async (context, about) => {
  const found = await look(context, about, async (at) => {
    const lotId = about.lot_id ?? "";
    // Ordered in the meantime: then there is nothing to say.
    if (at.desk.bought.some((b) => b.lotId === lotId && b.arrivedOn === null)) return null;
    if (!at.orders().some((o) => o.lines.some((l) => l.lotId === lotId))) return null;
    const page = await greenOrderPage(at, { lotId });
    const [line] = page.lines;
    const query = page.supplier ? `supplier=${page.supplier.id}` : `lot=${lotId}`;
    return {
      shop: shopOf(at),
      by: page.by,
      mail: mails.orderGreen({
        name: w.list(page.lines.map((l) => l.word)),
        by: page.by,
        today: at.today,
        runsOutOn: at.lotPlans().find((l) => l.lotId === lotId)?.runsOutOn ?? null,
        supplier: page.supplier?.name.split(" ")[0] ?? null,
        leadDays: page.supplier?.leadDays ?? 14,
        bags: page.lines.length === 1 ? (line?.bags ?? 0) : 0,
        lastsUntil: line?.lastsUntil ?? null,
        cents: page.cents,
        url: pageOf(context, at, `/ahead/green/order?${query}`),
        orderedUrl: pageOf(context, at, `/ahead/green/order?${query}`),
      }),
    };
  });
  if (!found) return [];
  const { shop, mail } = found;
  return toReaders(context, shop, "order_green", `order_green:${about.lot_id}:${about.by}`, mail);
};

const taxDate: WriteMail = async (context, about) => {
  const found = await look(context, about, async (at) => {
    if (about.income_due) {
      const page = incomeTaxPage(at);
      const next = page.next;
      const part = page.parts.find((p) => p.dueOn === about.income_due);
      if (!next || next.dueOn !== about.income_due || next.needed <= 0 || !part) return null;
      return {
        shop: shopOf(at),
        key: `income_tax:${next.dueOn}`,
        mail: mails.incomeTaxDate({
          due: next.dueOn,
          from: part.from,
          until: part.until,
          needed: next.needed,
          aside: next.aside,
          url: pageOf(context, at, "/tax/income"),
        }),
      };
    }
    const page = await salesTaxPage(at, plainDate(about.from ?? ""));
    if (!page.ready || page.filed) return null;
    const url = pageOf(context, at, `/tax?from=${page.from}`);
    const isLast = about.last_day !== undefined;
    return {
      shop: shopOf(at),
      key: `sales_tax:${page.from}${isLast ? ":last" : ""}`,
      mail: isLast
        ? mails.taxLastDay({
            from: page.from,
            until: page.until,
            cents: page.sheet.toPay,
            site: page.form.site,
            url,
            filedUrl: pageOf(context, at, `/tax/filed?from=${page.from}`),
          })
        : mails.taxDate({
            due: page.dueOn,
            today: at.today,
            from: page.from,
            until: page.until,
            cents: page.sheet.toPay,
            gaps: page.gaps.length,
            site: page.form.site,
            discount: page.sheet.discount,
            url,
          }),
    };
  });
  if (!found) return [];
  return toReaders(context, found.shop, "tax_date", `${found.key}:${found.shop.id}`, found.mail);
};

const bankLow: WriteMail = async (context, about) => {
  const found = await look(context, about, async (at) => {
    const page = await cashPage(at);
    if (!page.ready || page.now.lowest.balance >= page.floor) return null;
    return {
      shop: shopOf(at),
      mail: mails.bankLow({
        on: page.now.lowest.on,
        left: page.now.lowest.balance,
        floor: page.floor,
        because: page.now.because.map((b) => (b === "green" ? "the green you have to order" : b)),
        easier: page.easier ? { what: page.easier.what.replace(/^Green: /, "") } : null,
        url: pageOf(context, at, "/ahead/cash"),
      }),
    };
  });
  if (!found) return [];
  return toReaders(context, found.shop, "bank_low", `bank_low:${found.shop.id}:${about.on}`, found.mail);
};

const batchLost: WriteMail = async (context, about) => {
  const found = await look(context, about, (at) => {
    const batch = at.desk.batches.find((b) => b.id === about.batchId);
    const coffee = batch ? at.book.coffee(batch.coffeeId) : null;
    // Somebody may have corrected the weight in the meantime.
    const range = batch ? at.usualLossOf(batch.coffeeId) : null;
    if (!batch || !coffee || !range || lossOf(batch) <= range.highBps) return null;
    return {
      shop: shopOf(at),
      mail: mails.batchLost({
        name: coffee.name,
        number: batch.number,
        on: batch.on,
        lossBps: lossOf(batch),
        usualBps: range.usualBps,
        logUrl: pageOf(context, at, `/roasts/log?coffee=${coffee.id}`),
        stopUrl: pageOf(context, at, `/problems/stop?coffee=${coffee.id}&day=${batch.on}`),
      }),
    };
  });
  if (!found) return [];
  // While the beans are still in the tray. Whoever stood at the scale has read it there.
  return toReaders(context, found.shop, "batch_loss", `batch_lost:${about.batchId}`, found.mail, {
    atOnce: true,
    ...(about.by ? { not: about.by } : {}),
  });
};

const lookAtThis: WriteMail = async (context, about) => {
  const people = await shopPeople(context.trx, about.shopId ?? "", null, [...TEAM, "accountant"]);
  const to = people.find((p) => p.userId === about.to);
  const from = people.find((p) => p.userId === about.by);
  const shop = await context.trx
    .selectFrom("roastery")
    .select(["name", "slug", "timezone"])
    .where("id", "=", about.shopId ?? "")
    .executeTakeFirst();
  if (!to || !from || !shop) return [];
  const { what, key = "" } = about;
  const [words, path] =
    what === "month"
      ? [`${w.monthName(`${key}-01`)} ${key.slice(0, 4)}`, `/review/month?month=${key}`]
      : what === "year"
        ? [`the folder for ${key}`, `/tax/year?year=${key}`]
        : [`the week of ${w.monthDay(key)}`, `/review?week=${key}`];
  return [
    {
      to: to.email,
      key: `look_at_this:${about.shopId}:${what}:${key}:${about.by}:${localTime(context.now, shop.timezone).day}`,
      timeZone: shop.timezone,
      mail: mails.lookAtThis({
        by: from.name.split(" ")[0] ?? from.name,
        shop: shop.name,
        what: words,
        url: `${context.config.webUrl}/roaster/${shop.slug}${path}`,
      }),
    },
  ];
};

const youLetUsLook: WriteMail = async (context, about) => {
  const shop = await context.trx
    .selectFrom("roastery")
    .select(["id", "slug", "timezone"])
    .where("id", "=", about.shopId ?? "")
    .executeTakeFirst();
  const owners = await shopPeople(context.trx, about.shopId ?? "", null, ["owner"]);
  const by = owners.find((p) => p.userId === about.userId);
  if (!shop || !by || !about.until) return [];
  const today = localTime(context.now, shop.timezone).day;
  const day = w.dayAt(about.until, shop.timezone);
  const until = `${day === today ? "today" : w.day(day, today)}, ${w.time(about.until, shop.timezone)}`;
  return owners.map((p) => ({
    to: p.email,
    key: `you_let_us_look:${shop.id}:${about.until}`,
    atOnce: true,
    timeZone: shop.timezone,
    mail: mails.youLetUsLook({
      by: p.userId === by.userId ? "You" : (by.name.split(" ")[0] ?? by.name),
      until,
      stopUrl: `${context.config.webUrl}/roaster/${shop.slug}/review/sources`,
    }),
  }));
};

const noPaperInIt: WriteMail = async (context, about) => {
  const shop = await context.trx
    .selectFrom("roastery")
    .select(["id", "slug", "name", "timezone"])
    .where("id", "=", about.shopId ?? "")
    .executeTakeFirst();
  const people = await shopPeople(context.trx, about.shopId ?? "", null, ["owner", "manager", "staff"]);
  const sender = people.find((p) => p.userId === about.userId);
  if (!shop || !sender) return [];
  return [
    {
      to: sender.email,
      // Ten empty letters in one hour are one mistake.
      key: `no_paper_in_it:${shop.id}:${about.userId}:${localTime(context.now, shop.timezone).day}`,
      timeZone: shop.timezone,
      mail: mails.noPaperInIt({
        shop: shop.name,
        url: `${context.config.webUrl}/roaster/${shop.slug}/costs/receipt`,
      }),
    },
  ];
};

const sourceStopped: WriteMail = async (context, about) => {
  const found = await look(context, about, async (at) => {
    const c = await at.tx.connections.get(about.connection_id ?? "");
    // It works again, or somebody has disconnected it.
    if (!c?.trouble || c.trouble.why === "silent") return null;
    return {
      shop: shopOf(at),
      key: `source_stopped:${c.id}:${c.trouble.since.toISOString()}`,
      mail: mails.sourceStopped({
        source: c.source,
        why: c.trouble.why,
        places: c.places,
        since: c.trouble.since,
        timeZone: at.shop.timeZone,
        today: at.today,
        url: pageOf(context, at, "/review/sources"),
      }),
    };
  });
  if (!found) return [];
  return toReaders(context, found.shop, "monday_review", found.key, found.mail);
};

const customerAsks: WriteMail = async (context, about) => {
  const { shopId = "", ownerId = "", connectionId = "", to: email = "" } = about;
  if (email === "") return [];
  // Read with the rights of the owner. The names of a shop's own customers are closed to us.
  const found = await context.numbers({ who: asPerson({ userId: ownerId, shopId }), shopId }, async (at) => ({
    shop: shopOf(at),
    store: (await at.tx.connections.known(connectionId)).name,
    person: await at.tx.connections.person(shopId, email, at.shop.timeZone),
  }));
  if (!found) return [];
  const day = localTime(context.now, found.shop.timeZone).day;
  return toReaders(
    context,
    found.shop,
    null,
    `customer_asks:${connectionId}:${context.secrets.fingerprint(email)}:${day}`,
    mails.customerAsks({ email, store: found.store, person: found.person }),
    { roles: ["owner"] },
  );
};

/** The names of the nightly job in the outbox, and those of our own use cases. */
export const numbersMails: Readonly<Record<string, WriteMail>> = {
  week_ready: weekReady,
  number_missing: numberMissing,
  month_ready: monthReady,
  order_green: orderGreen,
  tax_date: taxDate,
  cash_low: bankLow,
  batch_loss: batchLost,
  batch_lost: batchLost,
  look_at_this: lookAtThis,
  you_let_us_look: youLetUsLook,
  no_paper_in_it: noPaperInIt,
  source_stopped: sourceStopped,
  customer_asks: customerAsks,
};
