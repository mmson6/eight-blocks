import { localTime, NotFound, type TalkNow, talkNow } from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { ourAnswerHours } from "../cities";
import { knownCustomer } from "../customer";
import { talksNow } from "../talk-now";
import { makeTx } from "../unit";
import { type OursPageDeps, oursBase } from "./ours-base";
import { PAYMENTS } from "./ours-payments";

interface LetterRow {
  readonly kind: "talk" | "listing" | "concern";
  readonly id: string;
  readonly name: string | null;
  readonly says: string | null;
  readonly number: string | null;
  readonly at: Date;
  readonly asked_at: Date;
  readonly status: "open" | "answered" | "closed";
  readonly user_id: string | null;
  readonly email: string | null;
  readonly order_id: string | null;
  readonly about: string | null;
  readonly listing: string | null;
  readonly listing_name: string | null;
  readonly shop: string | null;
  readonly shop_name: string | null;
  readonly answer: string | null;
  readonly done_at: Date | null;
}

/** Conversations, reports about a page and concerns, in one list. null: all of them. */
function lettersWhere(done: boolean | null): RawBuilder<LetterRow> {
  const only = done === null ? sql`true` : done ? sql`x.status <> 'open'` : sql`x.status = 'open'`;
  return sql<LetterRow>`
    select x.* from (
      select 'talk' as kind, t.id, coalesce(nullif(u.name, ''), o.pickup_name, o.ship_to ->> 'recipient', t.email::text) as name,
        (select m.body from support_message m where m.thread_id = t.id and left(m.body, 1) <> '#'
         order by (m.author = 'customer') desc, m.id desc limit 1) as says,
        o.number, t.last_line_at as at,
        coalesce((select max(m.created_at) from support_message m where m.thread_id = t.id and m.author = 'customer'),
                 t.created_at) as asked_at,
        t.status, t.user_id, coalesce(u.email, t.email::text, k.email::text) as email, t.order_id, t.about,
        null as listing, null as listing_name, r.slug as shop, r.name as shop_name, null as answer, t.solved_at as done_at
      from support_thread t
      left join auth_user u on u.id = t.user_id
      left join orders o on o.id = t.order_id
      left join customer k on k.id = o.customer_id
      left join roastery r on r.id = coalesce(t.roastery_id, o.roastery_id)
      union all
      select 'listing', x.id, l.name, x.body, null, x.created_at, x.created_at,
        case when x.handled_at is null then 'open' else 'closed' end, null, x.email::text, null, x.kind,
        l.slug, l.name, null, null, x.answer, x.handled_at
      from listing_report x join listing l on l.id = x.listing_id where x.kind <> 'remove_my_page'
      union all
      select 'concern', x.id, r.name, x.body, null, x.created_at, x.created_at,
        case when x.handled_at is null then 'open' else 'closed' end, null, x.email::text, null, x.kind,
        null, null, r.slug, r.name, x.answer, x.handled_at
      from concern_report x join roastery r on r.id = x.roastery_id
    ) x where ${only}
    order by ${done === true ? sql`x.at desc` : sql`x.asked_at`}, x.id`;
}

/** How each of them stands. A report about a page and a concern are like a conversation in which nobody writes a second time. */
async function lettersNow(trx: Scoped, rows: readonly LetterRow[], timeZone: string, now: Date) {
  const talks = rows.filter((r) => r.kind === "talk").map((r) => r.id);
  const stateOf = await talksNow(trx, talks, now);
  const answerHours = await ourAnswerHours(trx);
  const once = { solvedAt: null, wasAllRight: null, timeZone, answerHours };
  return (r: LetterRow): TalkNow =>
    r.kind === "talk"
      ? stateOf(r.id)
      : talkNow(
          { ...once, status: r.status, startedAt: r.at, askedAt: r.at, lastAt: r.done_at ?? r.at },
          now,
        );
}

const letterLine = (r: LetterRow, state: TalkNow) => ({
  kind: r.kind,
  id: r.id,
  name: r.name ?? "",
  says: r.says ?? "",
  number: r.number,
  at: r.asked_at,
  state,
});

/** Conversations and questions that wait for us, and what we say often (Web 10.21). */
export function letterPages(deps: OursPageDeps) {
  const { clock, secrets } = deps;
  const { read, rowsOf, oneOf, zoneOf } = oursBase(deps);
  return {
    // ---- 10.21 Messages ----------------------------------------------------------------------------

    letters: (done: boolean) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const rows = await rowsOf(trx, sql<LetterRow>`${lettersWhere(done)} limit 60`);
        const stateOf = await lettersNow(trx, rows, zone, at);
        const open = await oneOf(
          trx,
          sql<{ n: number }>`select count(*)::int as n from (${lettersWhere(false)}) x`,
        );
        return {
          today: localTime(at, zone).day,
          timeZone: zone,
          open: open.n,
          letters: rows.map((r) => letterLine(r, stateOf(r))),
        };
      }),

    letter: (kind: "talk" | "listing" | "concern", id: string) =>
      read(async (trx, at) => {
        const zone = await zoneOf(trx);
        const [row] = await rowsOf(
          trx,
          sql<LetterRow>`select * from (${lettersWhere(null)}) x where kind = ${kind} and id = ${id}`,
        );
        if (!row) throw new NotFound("letter");
        const lines =
          kind === "talk"
            ? await trx
                .selectFrom("support_message")
                .select(["author", "body", "created_at as at"])
                .where("thread_id", "=", id)
                .orderBy("id")
                .execute()
            : [
                ...(row.says ? [{ author: "customer" as const, body: row.says, at: row.at }] : []),
                ...(row.answer && row.done_at
                  ? [{ author: "us" as const, body: row.answer, at: row.done_at }]
                  : []),
              ];
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const orderIds = row.order_id
          ? [row.order_id]
          : row.user_id || row.email
            ? (
                await rowsOf(
                  trx,
                  sql<{ id: string }>`
                    select o.id from orders o join ${PAYMENTS} p on p.id = o.checkout_id
                    where p.customer_id = ${knownCustomer({ userId: row.user_id, email: row.email })}
                      and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')
                    order by o.placed_at desc limit 3`,
                )
              ).map((o) => o.id)
            : [];
        const knows = [];
        for (const orderId of orderIds) {
          const o = await tx.orders.get({ id: orderId });
          const open = new Set(o.shop.hours.map((h) => h.weekday));
          knows.push({
            number: o.number,
            coffee: o.items.map((i) => i.name).join(", "),
            shop: o.shop.name,
            state: await tx.orders.stateOf(o),
            get: o.fulfillment,
            roastOn: o.roastOn,
            pickupFrom: o.pickupFrom,
            holdUntil: o.holdUntil,
            arrives: o.arrives,
            closedOn: [0, 1, 2, 3, 4, 5, 6].filter((d) => !open.has(d)),
          });
        }
        const answers = await trx
          .selectFrom("saved_answer")
          .select(["id", "about", "body"])
          .orderBy("times_used", "desc")
          .orderBy("about")
          .execute();
        const paidBy = row.order_id
          ? await trx
              .selectFrom("orders as o")
              .innerJoin("checkout as c", "c.id", "o.checkout_id")
              .select(["c.id", "c.user_id"])
              .where("o.id", "=", row.order_id)
              .executeTakeFirst()
          : null;
        return {
          ...letterLine(row, (await lettersNow(trx, [row], zone, at))(row)),
          today: localTime(at, zone).day,
          timeZone: zone,
          customerId: row.user_id ?? (paidBy ? (paidBy.user_id ?? `guest-${paidBy.id}`) : null),
          email: row.email,
          about: row.about,
          listing: row.listing ? { slug: row.listing, name: row.listing_name ?? "" } : null,
          shop: row.shop ? { slug: row.shop, name: row.shop_name ?? "" } : null,
          lines,
          knows,
          answers,
        };
      }),

    answers: () =>
      read((trx) =>
        trx
          .selectFrom("saved_answer")
          .select(["id", "about", "body", "times_used as used"])
          .orderBy("times_used", "desc")
          .orderBy("about")
          .execute(),
      ),
  };
}
