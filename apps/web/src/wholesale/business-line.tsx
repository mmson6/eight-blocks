import type { BusinessBags } from "@eightblocks/contracts";
import { Line, State } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { WentOut } from "./went-out";

/** 5 lb bags for one café or office, on a list of what to pack: who, what, and how it gets there. Or that they stay, because the roast was stopped. */
export function BusinessLine({
  shop,
  bags: b,
  today,
}: {
  readonly shop: string;
  readonly bags: BusinessBags;
  readonly today: string;
}) {
  const isLate = !b.isOut && b.goesOutOn !== null && b.goesOutOn < today;
  const stays = !b.isOut && b.stopped.length > 0;
  const way = stays
    ? w.wasStopped(b.stopped)
    : isLate
      ? `Was due ${w.when(b.goesOutOn ?? today, today)}. Did it go out?`
      : b.goesOutOn
        ? `${w.GETS_THERE[b.getsThere]} ${b.getsThere === "pickup" ? "from " : ""}${w.when(b.goesOutOn, today)}`
        : w.GETS_THERE[b.getsThere];
  return (
    <Line
      to={paths.shop(shop, `wholesale/orders/${b.number}`)}
      title={b.company}
      sub={`${b.lines.map((l) => `${l.name}, ${w.bagsOf(l.bags)}`).join("; ")}. ${w.sentence(w.grind(b.grind))}. ${way}`}
    >
      {b.isOut ? (
        <State tone="good">Went out</State>
      ) : stays ? (
        <State tone="bad">Keep it here</State>
      ) : b.goesOutOn && b.goesOutOn <= today ? (
        <WentOut shop={shop} order={{ number: b.number, company: b.company, getsThere: b.getsThere }} />
      ) : null}
    </Line>
  );
}
