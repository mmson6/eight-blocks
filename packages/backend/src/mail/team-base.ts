import { paths } from "@eightblocks/contracts/paths";
import { addDays, atLocal, localTime, type PlainDate } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import { sql } from "kysely";
import type { MailContext } from "./mail-room";
import type { ForTheTeam } from "./team-room";

// What every notice to a team starts from: its shop, its day, and the pages that it opens.

export type About = Readonly<Record<string, string>>;
export type WriteTeam = (context: MailContext, about: About) => Promise<ForTheTeam[]>;
export type Rest = Omit<ForTheTeam, "shopId" | "shop" | "timeZone" | "opens"> & { readonly page?: string };
export interface Shop {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly timeZone: string;
  readonly today: PlainDate;
}
export const at = (shop: Shop, { page = "", ...rest }: Rest): ForTheTeam => ({
  ...rest,
  shopId: shop.id,
  shop: shop.name,
  timeZone: shop.timeZone,
  opens: `${paths.shop(shop.slug)}${page}`,
});
export async function shopRow({ trx, now }: MailContext, id: string | undefined): Promise<Shop | null> {
  const r = await trx
    .selectFrom("roastery")
    .select(["id", "name", "slug", "timezone"])
    .where("id", "=", id ?? "")
    .where("status", "!=", "offboarded")
    .executeTakeFirst();
  if (!r) return null;
  const today = localTime(now, r.timezone).day;
  return { id: r.id, name: r.name, slug: r.slug, timeZone: r.timezone, today };
}
/** In the evening it leaves the lock screens by itself, because it says "today". */
export const midnight = (shop: Shop): Date => atLocal(addDays(shop.today, 1), 0, shop.timeZone);
export const nameOf = async ({ trx }: MailContext, userId: string | undefined): Promise<string | null> => {
  if (!userId) return null;
  const u = await trx.selectFrom("auth_user").select("name").where("id", "=", userId).executeTakeFirst();
  return u?.name ? w.firstName(u.name) : null;
};
/** Somebody with two orders is one person, also without an account (`personOf` in the core). */
export const person = sql<string>`coalesce(o.customer_id, o.checkout_id)`;
export const people = sql<string>`count(distinct ${person})`;
/** Only a line for the owner and the manager, without a sound. */
export const quietly = { sound: "none" } as const;
/** For most messages: one shop, one notice. */
export const about =
  (
    write: (shop: Shop, a: About, context: MailContext) => Promise<Rest | null> | Rest | null,
    idOf: (a: About) => string | undefined = (a) => a.roasteryId ?? a.shopId,
  ): WriteTeam =>
  async (context, a) => {
    const shop = await shopRow(context, idOf(a));
    const one = shop && (await write(shop, a, context));
    return one ? [at(shop, one)] : [];
  };
