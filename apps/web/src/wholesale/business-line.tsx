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
  const { state } = b;
  const way =
    state.is === "stays_in_shop"
      ? w.wasStopped(b.stopped)
      : state.is === "was_due"
        ? `Was due ${w.when(state.on, today)}. Did it go out?`
        : state.is === "goes_out"
          ? `${w.GETS_THERE[b.getsThere]} ${b.getsThere === "pickup" ? "from " : ""}${w.when(state.on, today)}`
          : w.GETS_THERE[b.getsThere];
  return (
    <Line
      to={paths.shop(shop, `wholesale/orders/${b.number}`)}
      title={b.company}
      sub={`${b.lines.map((l) => `${l.name}, ${w.bagsOf(l.bags)}`).join("; ")}. ${w.sentence(w.grind(b.grind))}. ${way}`}
    >
      {state.is === "went_out" ? (
        <State tone="good">Went out</State>
      ) : state.is === "stays_in_shop" ? (
        <State tone="bad">Keep it here</State>
      ) : state.is === "was_due" || (state.is === "goes_out" && state.isToday) ? (
        <WentOut shop={shop} order={{ number: b.number, company: b.company, getsThere: b.getsThere }} />
      ) : null}
    </Line>
  );
}
