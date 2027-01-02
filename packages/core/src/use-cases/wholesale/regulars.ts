import type { UnitOfWork } from "../../ports/unit-of-work";
import type { EveryWeeks } from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { MOST_BAGS } from "../../wholesale/bags";
import type { Tx } from "../tx";
import type { WholesaleRegular } from "./book";
import { isAllOver } from "./over";
import { planRegular } from "./plan-regular";
import { companyOf, roastsWithAll, suppliersOf, unpaidBill, type Wanted } from "./sheet";
import { endOrder } from "./steps";

// The same bags again and again (Web 13.12). The company changes them alone, until orders for the next roast close.

export interface RegularBusinessDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
export interface RegularWish {
  readonly lines: readonly Wanted[];
  readonly everyWeeks: EveryWeeks;
  /** The roast day that it begins with. Its rhythm counts from there. */
  readonly firstOn: PlainDate;
}
const MOST_REGULARS = 10;

export function makeBusinessRegulars({ unit, clock }: RegularBusinessDeps) {
  async function theirs(tx: Tx, userId: string, slug: string, id: string): Promise<WholesaleRegular> {
    const company = await companyOf(tx, userId, slug);
    const r = await tx.wholesale.regular(id);
    if (r?.companyId !== company.id || r.status === "stopped") throw new NotFound("regular order");
    return r;
  }
  /** The turn that waits is taken back if it can still be changed, and the next one is planned from what is true now. */
  async function planAnew(tx: Tx, r: WholesaleRegular, now: Date, keepsDay = true): Promise<void> {
    const { open } = await tx.wholesale.turns(r.id);
    if (open) {
      if (open.openUntil && open.openUntil <= now) return;
      // Its day can be planned again, so the row goes back to nothing instead of standing there as called off.
      if (keepsDay) await tx.wholesale.dropTurn(open.id);
      else await endOrder(tx, open, { by: "company", now });
    }
    await planRegular(tx, r, now);
  }
  async function checked(
    tx: Tx,
    userId: string,
    slug: string,
    shopId: string,
    wish: RegularWish,
    /** In it already. A coffee that is sold out this week stays in it. */
    has: readonly string[] = [],
  ) {
    const now = clock.now();
    const company = await companyOf(tx, userId, slug);
    const [supplier] = await suppliersOf(tx, company, shopId);
    if (supplier?.account?.status !== "open") throw new Refused("not_yours", { why: "no_account" });
    const bill = await unpaidBill(tx, company.id, now);
    if (bill) throw new Refused("unpaid_bill", { bill });
    const lines = wish.lines.filter((l) => l.bags > 0);
    if (lines.length === 0) throw new Refused("invalid_request", { field: "lines" });
    if (lines.some((l) => !Number.isInteger(l.bags) || l.bags > MOST_BAGS))
      throw new Refused("invalid_request", { field: "bags" });
    const coffees = supplier.list.filter((c) => lines.some((l) => l.rowId === c.rowId));
    const isKnown = (rowId: string) => has.includes(rowId) || coffees.some((c) => c.rowId === rowId);
    if (coffees.length === 0 || lines.some((l) => !isKnown(l.rowId))) throw new Refused("sold_out");
    const roasts = roastsWithAll(coffees);
    if (roasts.length === 0) throw new Refused("roast_closed", { why: "never_together" });
    if (wish.firstOn < localTime(now, supplier.shop.timeZone).day)
      throw new Refused("invalid_request", { field: "firstOn" });
    return { company, supplier, account: supplier.account, lines, now };
  }

  return {
    begin: (userId: string, slug: string, shopId: string, wish: RegularWish): Promise<string> =>
      unit.run(SYSTEM, async (tx) => {
        const { company, account, lines, now } = await checked(tx, userId, slug, shopId, wish);
        const all = await tx.wholesale.regulars({ companyId: company.id });
        if (all.length >= MOST_REGULARS) throw new Refused("too_often", { why: "regulars" });
        const id = await tx.wholesale.addRegular(
          {
            accountId: account.id,
            shopId,
            companyId: company.id,
            everyWeeks: wish.everyWeeks,
            anchor: wish.firstOn,
            lines: lines.map((l) => ({ rowId: l.rowId, bags: l.bags })),
          },
          now,
        );
        const r = await tx.wholesale.regular(id);
        if (r) await planRegular(tx, r, now);
        return id;
      }),

    change: (userId: string, slug: string, id: string, wish: RegularWish): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const r = await theirs(tx, userId, slug, id);
        const { lines, now } = await checked(
          tx,
          userId,
          slug,
          r.shopId,
          wish,
          r.lines.map((l) => l.rowId),
        );
        // It waited for this: what was in it is over.
        const goesOn = r.status === "paused" && r.pausedUntil === null && (await isAllOver(tx, r));
        const change = {
          everyWeeks: wish.everyWeeks,
          anchor: wish.firstOn,
          lines: lines.map((l) => ({ rowId: l.rowId, bags: l.bags })),
          ...(goesOn ? { status: "active" as const } : {}),
        };
        await tx.wholesale.saveRegular(id, change);
        await planAnew(tx, { ...r, ...change }, now);
      }),

    /** Until this day, or until somebody goes on. */
    pause: (userId: string, slug: string, id: string, until: PlainDate | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await theirs(tx, userId, slug, id);
        await tx.wholesale.saveRegular(id, { status: "paused", pausedUntil: until });
        await planAnew(tx, { ...r, status: "paused", pausedUntil: until }, now);
      }),
    goOn: (userId: string, slug: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const r = await theirs(tx, userId, slug, id);
        if (r.status !== "paused") return;
        await tx.wholesale.saveRegular(id, { status: "active", pausedUntil: null });
        await planRegular(tx, { ...r, status: "active", pausedUntil: null }, clock.now());
      }),
    stop: (userId: string, slug: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await theirs(tx, userId, slug, id);
        await tx.wholesale.saveRegular(id, { status: "stopped", pausedUntil: null, stoppedAt: now });
        await planAnew(tx, { ...r, status: "stopped" }, now, false);
      }),
  };
}
