import type { Company, CompanyInvite, WholesaleBook } from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import type { CompanyInviteTable, CompanyTable } from "../schema";
import { slugOf } from "../slug";
import { only, wholesaleRows } from "./wholesale-rows";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md). Only the server writes and reads here, after it has asked who that is.

const companyFrom = (c: Selectable<CompanyTable>): Company => ({
  id: c.id,
  slug: c.slug,
  marketId: c.market_id,
  name: c.name,
  kind: c.kind,
  drinkers: c.drinkers,
  sellsItOn: c.sells_it_on,
  address: { street: c.street, unit: c.unit, city: c.city, region: c.region, postalCode: c.postal_code },
  at: c.lat !== null && c.lng !== null ? { lat: c.lat, lng: c.lng } : null,
  deliverNote: c.deliver_note,
  email: c.email,
  phone: c.phone,
  grind: c.grind,
  certificate:
    c.certificate_key && c.certificate_sent_at
      ? { key: c.certificate_key, sentAt: c.certificate_sent_at }
      : null,
});

const inviteFrom = (i: Selectable<CompanyInviteTable>): CompanyInvite => ({
  id: i.id,
  companyId: i.company_id,
  email: i.email,
  fromShop: i.from_shop,
  invitedBy: i.invited_by,
  acceptedAt: i.accepted_at,
});
/** The company that buys, its people, and who was invited. */
export function companyRows(trx: Scoped) {
  const { hold } = wholesaleRows(trx);
  /** "fullerton-studio", and "fullerton-studio-2" for the next one of this name. */
  async function freeSlug(name: string): Promise<string> {
    const base = slugOf(name, "business");
    const { rows } = await sql<{ slug: string }>`
      select slug from company where slug = ${base} or slug ~ ${`^${base}-[0-9]+$`}`.execute(trx);
    const taken = new Set(rows.map((r) => r.slug));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }
  return {
    // ---- companies --------------------------------------------------------------------------------

    company: (ref, member) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("company as c").selectAll("c").forNoKeyUpdate();
        query = "id" in ref ? query.where("c.id", "=", ref.id) : query.where("c.slug", "=", ref.slug);
        if (member !== undefined)
          query = query.where((e) =>
            e.exists(
              e
                .selectFrom("company_member as m")
                .select("m.user_id")
                .whereRef("m.company_id", "=", "c.id")
                .where("m.user_id", "=", member),
            ),
          );
        const c = await query.executeTakeFirst();
        return c ? companyFrom(c) : null;
      }),

    holdAll: (of) =>
      asSystem(trx, async () => {
        const which =
          "orders" in of
            ? sql`select company_id from wholesale_order where number = any (${[...of.orders]})`
            : "shopId" in of
              ? sql`select company_id from wholesale_account where roastery_id = ${of.shopId}`
              : sql`select company_id from company_member where user_id = ${of.userId}`;
        await sql`select id from company where id in (${which}) order by id for no key update`.execute(trx);
      }),

    companiesOf: (userId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company as c")
          .innerJoin("company_member as m", "m.company_id", "c.id")
          .selectAll("c")
          .where("m.user_id", "=", userId)
          .orderBy("m.joined_at")
          .execute();
        return rows.map(companyFrom);
      }),

    addCompany: (c, at) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("company")
          .values({
            market_id: c.marketId,
            slug: await freeSlug(c.name),
            name: c.name,
            kind: c.kind,
            drinkers: c.drinkers,
            sells_it_on: c.sellsItOn,
            street: c.address.street,
            unit: c.address.unit,
            city: c.address.city,
            region: c.address.region.toUpperCase(),
            postal_code: c.address.postalCode,
            lat: c.at?.lat ?? null,
            lng: c.at?.lng ?? null,
            deliver_note: c.deliverNote,
            email: c.email,
            phone: c.phone,
            grind: c.grind,
            created_at: at,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        return companyFrom(row);
      }),

    saveCompany: (id, c) =>
      asSystem(trx, async () => {
        const set = only({
          name: c.name,
          kind: c.kind,
          drinkers: c.drinkers,
          sells_it_on: c.sellsItOn,
          street: c.address?.street,
          unit: c.address?.unit,
          city: c.address?.city,
          region: c.address?.region.toUpperCase(),
          postal_code: c.address?.postalCode,
          lat: c.at === undefined ? undefined : (c.at?.lat ?? null),
          lng: c.at === undefined ? undefined : (c.at?.lng ?? null),
          deliver_note: c.deliverNote,
          email: c.email,
          phone: c.phone,
          grind: c.grind,
          certificate_key: c.certificate === undefined ? undefined : (c.certificate?.key ?? null),
          certificate_sent_at: c.certificate === undefined ? undefined : (c.certificate?.sentAt ?? null),
        });
        if (!changesNothing(set)) await trx.updateTable("company").set(set).where("id", "=", id).execute();
      }),

    people: (companyId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select(["m.user_id", "u.email", "u.name"])
          .where("m.company_id", "=", companyId)
          .orderBy("m.joined_at")
          .execute();
        return rows.map((r) => ({ userId: r.user_id, email: r.email, name: r.name || null }));
      }),

    addPerson: (companyId, userId, at) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("company_member")
          .values({ company_id: companyId, user_id: userId, joined_at: at })
          .onConflict((c) => c.doNothing())
          .execute();
      }),

    removePerson: (companyId, userId) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("company_member")
          .where("company_id", "=", companyId)
          .where("user_id", "=", userId)
          .execute();
      }),

    invite: (o) =>
      asSystem(trx, async () => {
        const known = await trx
          .selectFrom("company_invite")
          .select("id")
          .where("company_id", "=", o.companyId)
          .where("email", "=", o.email)
          .where("accepted_at", "is", null)
          .executeTakeFirst();
        if (known) return known.id;
        const row = await trx
          .insertInto("company_invite")
          .values({
            company_id: o.companyId,
            email: o.email,
            from_shop: o.fromShop,
            invited_by: o.invitedBy,
            made_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    invitation: (id) =>
      asSystem(trx, async () => {
        const row = await hold(() =>
          trx.selectFrom("company_invite").selectAll().where("id", "=", id).executeTakeFirst(),
        );
        return row ? inviteFrom(row) : null;
      }),

    invitations: (companyId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("company_invite")
          .selectAll()
          .where("company_id", "=", companyId)
          .where("accepted_at", "is", null)
          .orderBy("made_at")
          .execute();
        return rows.map(inviteFrom);
      }),

    join: (from, to) =>
      asSystem(trx, async () => {
        // A month of which both have a bill that still grows becomes one bill.
        const { rows: pairs } = await sql<{ old: string; into: string }>`
          select a.id as old, b.id as "into" from wholesale_bill a
          join wholesale_bill b on b.company_id = ${to}::uuid and b.status = 'open' and b.month = a.month
            and b.roastery_id is not distinct from a.roastery_id
          where a.company_id = ${from}::uuid and a.status = 'open'`.execute(trx);
        for (const { old, into } of pairs) {
          await trx
            .updateTable("wholesale_order")
            .set({ bill_id: into })
            .where("bill_id", "=", old)
            .execute();
          await trx
            .updateTable("wholesale_credit")
            .set({ bill_id: into })
            .where("bill_id", "=", old)
            .execute();
          await trx.deleteFrom("wholesale_bill").where("id", "=", old).execute();
        }
        for (const table of [
          "wholesale_order",
          "wholesale_regular",
          "wholesale_credit",
          "wholesale_bill",
          "wholesale_account",
        ] as const)
          await trx.updateTable(table).set({ company_id: to }).where("company_id", "=", from).execute();
        // The link in their email still leads somewhere.
        await trx
          .updateTable("company_invite")
          .set({ company_id: to })
          .where("company_id", "=", from)
          .where("accepted_at", "is not", null)
          .execute();
        await trx.deleteFrom("company").where("id", "=", from).execute();
      }),

    acceptInvite: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("company_invite").set({ accepted_at: at }).where("id", "=", id).execute();
      }),

    dropInvite: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("company_invite").where("id", "=", id).execute();
      }),
  } satisfies Partial<WholesaleBook>;
}
