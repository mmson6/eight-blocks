import { type ClaimRecord, type Claims, NotFound } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** Claims are read and written by our server only: a code must never leave it. */
export function claimStore(trx: Scoped): Claims {
  async function read(where: ReturnType<typeof sql>): Promise<ClaimRecord | null> {
    const { rows } = await sql<{
      id: string;
      user_id: string;
      person_name: string | null;
      user_name: string | null;
      email: string | null;
      listing_id: string;
      slug: string;
      name: string;
      market_id: string;
      market_slug: string;
      timezone: string;
      contact_email: string | null;
      phone: string | null;
      website_url: string | null;
      instagram: string | null;
      roastery_id: string | null;
      says: ClaimRecord["says"];
      status: ClaimRecord["status"];
      method: ClaimRecord["method"];
      proof_held_at: Date | null;
      code_hash: string | null;
      code_expires_at: Date | null;
      code_tries: number;
      sends: number;
      last_sent_at: Date | null;
      word: string | null;
      created_at: Date;
      request_id: string | null;
      asked_at: Date | null;
      answer: "staff" | "owner" | "unknown_person" | null;
      claim_owner_days: number;
    }>`
      select c.id, c.user_id, c.person_name, u.name as user_name, u.email, l.id as listing_id, l.slug, l.name,
             m.id as market_id, m.slug as market_slug, m.timezone, l.contact_email::text, l.phone, l.website_url,
             l.instagram, shop_of_page(l.id) as roastery_id, c.says, c.status, c.method, c.proof_held_at, c.code_hash, c.code_expires_at,
             c.code_tries, c.sends, c.last_sent_at, c.word, c.created_at, q.id as request_id, q.created_at as asked_at,
             q.answer, m.claim_owner_days
      from listing_claim c
      join listing l on l.id = c.listing_id
      join market m on m.id = l.market_id
      left join auth_user u on u.id = c.user_id
      left join access_request q on q.claim_id = c.id
      where ${where}
      order by c.created_at desc limit 1
      for no key update of c`.execute(trx);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      personName: r.person_name ?? r.user_name ?? "",
      email: r.email ?? "",
      listing: {
        id: r.listing_id,
        slug: r.slug,
        name: r.name,
        market: { id: r.market_id, slug: r.market_slug, timeZone: r.timezone },
        contactEmail: r.contact_email,
        phone: r.phone,
        website: r.website_url,
        instagram: r.instagram,
        roasteryId: r.roastery_id,
      },
      says: r.says,
      status: r.status,
      method: r.method,
      proofHeldAt: r.proof_held_at,
      codeHash: r.code_hash,
      codeUntil: r.code_expires_at,
      codeTries: r.code_tries,
      sends: r.sends,
      lastSentAt: r.last_sent_at,
      word: r.word ?? "",
      createdAt: r.created_at,
      asked:
        r.request_id && r.asked_at ? { requestId: r.request_id, at: r.asked_at, answer: r.answer } : null,
      rules: { ownerAnswerDays: r.claim_owner_days },
    };
  }
  async function get(id: string): Promise<ClaimRecord> {
    const claim = await read(sql`c.id = ${id}::uuid`);
    if (!claim) throw new NotFound("claim");
    return claim;
  }
  const open = sql`c.status in ('pending', 'waiting_owner')`;

  return {
    start: (o) =>
      asSystem(trx, async () => {
        const listing = await trx
          .selectFrom("listing")
          .select("id")
          .select(sql<string | null>`shop_of_page(id)`.as("roastery_id"))
          .where("slug", "=", o.listingSlug)
          .where("status", "not in", ["draft", "prepared", "removed"])
          .executeTakeFirst();
        if (!listing) throw new NotFound("listing");
        const mine = await read(
          sql`c.user_id = ${o.who.userId} and c.listing_id = ${listing.id}::uuid and ${open}`,
        );
        if (mine) {
          await trx
            .updateTable("listing_claim")
            .set({
              person_name: o.name,
              ...(mine.status === "pending" && listing.roastery_id !== null ? { says: o.says } : {}),
            })
            .where("id", "=", mine.id)
            .execute();
          return get(mine.id);
        }
        const { id } = await trx
          .insertInto("listing_claim")
          .values({
            listing_id: listing.id,
            user_id: o.who.userId,
            person_name: o.name,
            // With nobody to ask, whoever proves it has the page.
            says: listing.roastery_id === null ? "owner" : o.says,
            word: o.word,
            disputes_owner: listing.roastery_id !== null && o.says === "owner",
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return get(id);
      }),

    startedSince: (userId, since) =>
      asSystem(trx, async () => {
        const { n } = await trx
          .selectFrom("listing_claim")
          .select((e) => e.fn.countAll<string>().as("n"))
          .where("user_id", "=", userId)
          .where("created_at", ">", since)
          .executeTakeFirstOrThrow();
        return Number(n);
      }),

    get: (id) => asSystem(trx, () => get(id)),
    mine: (userId, slug) =>
      asSystem(trx, () => read(sql`c.user_id = ${userId} and l.slug = ${slug} and ${open}`)),

    setMethod: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_claim")
          .set({
            method: o.method,
            call_at: o.callAt ?? null,
            proof_held_at: null,
            settled_by: null,
            ...(o.fileKey ? { file_key: o.fileKey } : {}),
            ...(o.number ? { evidence_url: o.number } : {}),
          })
          .where("id", "=", id)
          .execute();
      }),

    counted: (id, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_claim")
          .set((e) => ({ sends: e("sends", "+", 1), last_sent_at: at }))
          .where("id", "=", id)
          .execute();
      }),

    codeSent: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_claim")
          .set({ code_hash: o.hash, code_expires_at: o.until, code_tries: 0, sent_to: o.to })
          .where("id", "=", id)
          .execute();
      }),

    wrongCode: (id) =>
      asSystem(trx, async () => {
        const { code_tries } = await trx
          .updateTable("listing_claim")
          .set((e) => ({ code_tries: e("code_tries", "+", 1) }))
          .where("id", "=", id)
          .returning("code_tries")
          .executeTakeFirstOrThrow();
        return code_tries;
      }),

    proofHolds: (id, by, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_claim")
          .set({ proof_held_at: at, settled_by: by, code_hash: null, code_expires_at: null })
          .where("id", "=", id)
          .execute();
      }),

    close: (id, status, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("listing_claim")
          .set({
            status,
            decided_at: o.at,
            settled_by: o.by,
            decided_note: o.note ?? null,
            code_hash: null,
            code_expires_at: null,
          })
          .where("id", "=", id)
          .execute();
      }),

    goOn: (id) =>
      asSystem(trx, async () => {
        await trx.updateTable("listing_claim").set({ status: "pending" }).where("id", "=", id).execute();
      }),

    askOwner: (claim, answerBy, at) =>
      asSystem(trx, async () => {
        if (!claim.listing.roasteryId) throw new Error("Nobody to ask");
        await trx
          .insertInto("access_request")
          .values({
            roastery_id: claim.listing.roasteryId,
            claim_id: claim.id,
            person_name: claim.personName,
            email: claim.email,
            says: claim.says,
            created_at: at,
            answer_by: answerBy,
          })
          .onConflict((c) => c.column("claim_id").doNothing())
          .execute();
        await trx
          .updateTable("listing_claim")
          .set({ status: "waiting_owner" })
          .where("id", "=", claim.id)
          .execute();
      }),

    makeShop: (claim, at) =>
      asSystem(trx, async () => {
        const { listing } = claim;
        const { id } = await trx
          .insertInto("roastery")
          .values({
            slug: listing.slug,
            name: listing.name,
            status: "page_only",
            market_id: listing.market.id,
            timezone: listing.market.timeZone,
            claimed_at: at,
            claimed_by: claim.userId,
            pickup_enabled: false,
            ships: false,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("roastery_member")
          .values({ roastery_id: id, user_id: claim.userId, role: "owner", created_at: at })
          .execute();
        await trx
          .updateTable("listing")
          .set({
            roastery_id: id,
            status: "roastery_confirmed",
            verified_by: "roastery",
            verified_on: sql`${at}::date`,
          })
          .where("id", "=", listing.id)
          .execute();
        await hoursOf(trx, id, listing.id);
        return { roasteryId: id };
      }),

    isOpenFor: (shopId) => isDisputed(trx, shopId),

    callsDue: (at) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("listing_claim")
          .select("id")
          .where("status", "=", "pending")
          .where("method", "=", "phone_code")
          .where("call_at", "<=", at)
          .execute();
        return rows.map((r) => r.id);
      }),

    overdue: (at, quietSince) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select c.id from listing_claim c
          left join access_request q on q.claim_id = c.id
          where (c.status = 'waiting_owner' and q.answer is null and q.answer_by <= ${at})
             or (c.status = 'pending' and c.created_at < ${quietSince})`.execute(trx);
        return rows.map((r) => r.id);
      }),

    suggest: (o) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("listing_suggestion")
          .values({
            name: o.name,
            address: o.address,
            web: o.web,
            person_name: o.personName,
            email: o.email.toLowerCase(),
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return { id };
      }),
  };
}

/** Saying so is not enough: whoever sends no proof holds up nothing. */
export const isDisputed = (trx: Scoped, shopId: string): Promise<boolean> =>
  asSystem(trx, async () => {
    const { rows } = await sql`
      select 1 from listing_claim c join listing l on l.id = c.listing_id
      where l.roastery_id = ${shopId}::uuid and c.disputes_owner and c.status in ('pending', 'waiting_owner')
        and (c.proof_held_at is not null or c.file_key is not null) limit 1`.execute(trx);
    return rows.length > 0;
  });

/** The hours we had found become the shop's own. The owner corrects what is wrong. */
export async function hoursOf(trx: Scoped, shopId: string, listingId: string): Promise<void> {
  await sql`
    insert into pickup_window (roastery_id, weekday, opens_local, closes_local)
    select ${shopId}::uuid, (h->>'weekday')::int, (h->>'opens')::time, (h->>'closes')::time
    from listing l, jsonb_array_elements(l.hours) h
    where l.id = ${listingId}::uuid and jsonb_typeof(l.hours) = 'array'
      and h ? 'weekday' and h ? 'opens' and h ? 'closes'`.execute(trx);
}
/** The other way round, when a shop leaves: its page goes on with the hours that people know from it. */
export const hoursBack = (shopId: string) => sql<string | null>`(
  select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'opens', to_char(w.opens_local, 'HH24:MI'),
    'closes', to_char(w.closes_local, 'HH24:MI')) order by w.weekday, w.opens_local)
  from pickup_window w where w.roastery_id = ${shopId}::uuid)`;
