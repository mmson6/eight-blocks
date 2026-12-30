import { addDays, type PlainDate } from "../../shared/plain-date";

interface Bags {
  readonly bags: number;
  readonly roastedOn: PlainDate;
}
/**
 * The ready bags of a size that somebody can still buy. After so many days they stand on no page any more (`readySaleDays` of the city), and until the
 * job of the night takes them away nobody adds new ones to them: the older day would count for all.
 */
export const freshBags = <B extends Bags>(ready: B | null, days: number, today: PlainDate): B | null =>
  ready !== null && ready.bags > 0 && addDays(ready.roastedOn, days) >= today ? ready : null;
