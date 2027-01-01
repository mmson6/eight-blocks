import {
  hearsOnPhoneAtFirst,
  mayHearOnPhone,
  type Platform,
  type TeamPhone,
  type TeamRole,
  type TeamTopic,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";

/** We have not heard from it for so long, so a ring would only stand on a screen that nobody sees. */
export const TABLET_SILENT_MS = 60_000;

export interface PhoneOfTeam extends TeamPhone {
  readonly platform: Platform;
  readonly token: string;
  readonly sessionId: string;
  readonly userId: string;
  readonly timeZone: string | null;
  /** This person works at more than one shop, so a notice begins with its name. */
  readonly severalShops: boolean;
  /** A tablet that lies behind a cash register hears a ring only as a notice. */
  readonly isBehind: boolean;
  readonly kind: "own" | "phone" | "tablet";
}

/** Every phone that has our second app for somebody of this shop, and the ones of the shop itself. `today` is the day in the shop. */
export async function teamPhones(
  trx: Scoped,
  shopId: string,
  topic: TeamTopic | null,
  now: Date,
): Promise<PhoneOfTeam[]> {
  const { rows } = await sql<{
    id: string;
    platform: Platform;
    push_token: string;
    session_id: string;
    user_id: string;
    time_zone: string | null;
    role: TeamRole | "device";
    kind: "phone" | "tablet" | null;
    is_behind: boolean | null;
    enabled: boolean | null;
    used: boolean | null;
    is_off: boolean | null;
    until: string | null;
    today: string;
    shops: number;
  }>`
    select d.id, d.platform, d.push_token, d.session_id, d.user_id, d.time_zone, m.role, s.kind, s.is_behind, a.enabled,
           t.device_id is not null as used, t.is_off, v.until::text, (${now} at time zone r.timezone)::date::text as today,
           (select count(*)::int from roastery_member x where x.user_id = d.user_id) as shops
    from roastery_member m
    join roastery r on r.id = m.roastery_id
    join device d on d.user_id = m.user_id and d.app = 'roaster'
    left join shop_device s on s.user_id = m.user_id and s.signed_out_at is null
    left join roastery_alert a on a.roastery_id = m.roastery_id and a.user_id = m.user_id and a.topic = ${topic}
    left join device_day t on t.device_id = d.id and t.roastery_id = m.roastery_id
                          and t.day = (${now} at time zone r.timezone)::date
    left join on_vacation v on v.user_id = m.user_id
    where m.roastery_id = ${shopId}
    order by d.created_at, d.id`.execute(trx);
  return rows.map((p) => {
    const isOfShop = p.role === "device";
    const role: TeamRole = p.role === "device" ? "staff" : p.role;
    return {
      id: p.id,
      platform: p.platform,
      token: p.push_token,
      sessionId: p.session_id,
      userId: p.user_id,
      timeZone: p.time_zone,
      role,
      isOfShop,
      kind: isOfShop ? (p.kind ?? "tablet") : "own",
      isBehind: p.is_behind ?? false,
      // Whoever has no switch for it hears it only when owner and manager are away (`whoRings`).
      wants:
        topic === null ||
        isOfShop ||
        (p.enabled ?? (hearsOnPhoneAtFirst(topic, role) || !mayHearOnPhone(topic, role))),
      usedToday: p.used ?? false,
      isOffToday: p.is_off ?? false,
      onVacation: p.until !== null && p.until > p.today,
      severalShops: p.shops > 1,
    };
  });
}

export interface TabletThere {
  readonly id: string;
  /** Loud enough, and we have heard from it a moment ago. */
  readonly canBeHeard: boolean;
  readonly isQuiet: boolean;
}

/** The tablets that stand where people pick up: at the counter, or the one for everything. */
export async function tabletsAtTheCounter(trx: Scoped, shopId: string, now: Date): Promise<TabletThere[]> {
  const rows = await trx
    .selectFrom("shop_device")
    .select(["id", "seen_at", "can_ring", "is_behind", "quiet_until", "when_here"])
    .where("roastery_id", "=", shopId)
    .where("signed_out_at", "is", null)
    .where("kind", "=", "tablet")
    .where("place", "in", ["counter", "all"])
    .execute();
  return rows.map((t) => {
    const isAwake =
      t.is_behind || (t.seen_at !== null && now.getTime() - t.seen_at.getTime() <= TABLET_SILENT_MS);
    const isQuiet = t.quiet_until !== null && t.quiet_until > now;
    return { id: t.id, isQuiet, canBeHeard: isAwake && t.can_ring !== false && t.when_here !== "nothing" };
  });
}
