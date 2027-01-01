import {
  addDays,
  type CityLacks,
  localTime,
  NOTICE_DAYS,
  OUR_TIME_ZONE,
  type PlainDate,
  plainDate,
  townsToLookUp,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { asSystem } from "../roles";
import { cityOf } from "../stores/our-cities";
import { makeTx } from "../unit";
import type { OursPageDeps } from "./ours-day";

// Every city with its rules, the sales tax by town, and the days without mail (Web 10.16).

export function makeOursCityPages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withLook(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));

  return {
    cities: () =>
      read(async (trx, at) => {
        const today = localTime(at, OUR_TIME_ZONE).day;
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const markets = await trx.selectFrom("market").selectAll().orderBy("created_at").execute();
        const { rows: counts } = await sql<{ id: string; listed: number; open: number; line: number | null }>`
          select m.id,
            (select count(*)::int from listing l where l.market_id = m.id
               and l.status in ('public_info', 'roastery_confirmed', 'orderable')) as listed,
            (select count(*)::int from roastery r where r.market_id = m.id and r.takes_orders) as open,
            (select s.marketplace_from_cents::float8 from sales_tax_rule s
             where s.region = m.center_region and s.valid_from <= ${today} order by s.valid_from desc limit 1) as line
          from market m`.execute(trx);
        const lastHoliday = await tx.reminders.lastHoliday();
        const { open: used, rates } = await tx.reminders.towns();
        const toDo = townsToLookUp(rates, used, today);
        const isToDo = (r: { region: string; town: string }) =>
          toDo.some((t) => t.region === r.region && t.town.toLowerCase() === r.town.toLowerCase());
        const rows = await trx
          .selectFrom("sales_tax_rate")
          .selectAll()
          .orderBy("region")
          .orderBy("town")
          .orderBy("valid_from", "desc")
          .execute();
        const places = [...new Set(rows.map((r) => `${r.region}/${r.town}`))];
        const towns = places.map((place) => {
          const mine = rows.filter((r) => `${r.region}/${r.town}` === place);
          const pair = (which: (from: PlainDate) => boolean) => {
            const g = mine.find((r) => r.kind === "groceries" && which(plainDate(r.valid_from)));
            const o = mine.find((r) => r.kind === "general" && which(plainDate(r.valid_from)));
            return g && o
              ? { groceries: g.rate_bps, general: o.rate_bps, from: plainDate(g.valid_from) }
              : null;
          };
          const [first] = mine;
          return {
            region: first?.region ?? "",
            town: first?.town ?? "",
            now: pair((from) => from <= today),
            coming: pair((from) => from > today),
            checkedOn:
              mine
                .map((r) => plainDate(r.checked_on))
                .sort()
                .at(-1) ?? today,
            source: first?.source_url ?? "",
            isToDo: first ? isToDo(first) : false,
          };
        });
        // Towns with a shop that nobody has ever looked up.
        const isNew = toDo.filter(
          (t) => !towns.some((x) => x.region === t.region && x.town.toLowerCase() === t.town.toLowerCase()),
        );
        const holidays = await trx
          .selectFrom("carrier_holiday")
          .select(["on_date", "name"])
          .where("on_date", ">=", plainDate(`${today.slice(0, 4)}-01-01`))
          .orderBy("on_date")
          .execute();
        return {
          today,
          cities: markets.map((m) => {
            const city = cityOf(m);
            const n = counts.find((c) => c.id === m.id);
            const lacks: CityLacks[] = [];
            if (!city.center) lacks.push("middle");
            else if (n?.line === null || n?.line === undefined) lacks.push("tax_rules");
            if ((n?.listed ?? 0) === 0) lacks.push("listings");
            if (lastHoliday === null || lastHoliday < today) lacks.push("holidays");
            return {
              slug: city.slug,
              name: city.name,
              state:
                city.status === "planned"
                  ? { is: city.status, isAnnounced: city.isAnnounced }
                  : { is: city.status },
              timeZone: city.timeZone,
              center: city.center,
              shipsTo: [...city.shipsTo],
              taxFiledBy: city.taxFiledBy,
              rules: city.rules,
              listed: n?.listed ?? 0,
              open: n?.open ?? 0,
              lineCents: n?.line ?? null,
              lacks: city.status === "live" ? [] : lacks,
            };
          }),
          towns: [
            ...isNew.map((t) => ({
              region: t.region,
              town: t.town,
              now: null,
              coming: null,
              checkedOn: null,
              source: rows.find((r) => r.region === t.region)?.source_url ?? "",
              isToDo: true,
            })),
            ...towns,
          ],
          holidays: holidays.map((h) => ({ on: plainDate(h.on_date), name: h.name })),
        };
      }),

    /** What we have told everybody about our terms (Web 10.13, 11.9). */
    terms: () =>
      read(async (trx, at) => {
        const today = localTime(at, OUR_TIME_ZONE).day;
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const { rows } = await sql<{ n: number }>`select count(*)::int as n from auth_user`.execute(trx);
        return {
          coming: await tx.ourTerms.coming(today),
          lastBegun: await tx.ourTerms.lastBegun(today),
          firstDay: addDays(today, NOTICE_DAYS),
          accounts: rows[0]?.n ?? 0,
        };
      }),
  };
}
