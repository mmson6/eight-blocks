import { getShopOrder } from "@eightblocks/contracts";
import { isInTheShop, isRoasted, placeOf } from "@eightblocks/core/live";
import { useAsk } from "@eightblocks/phone/api/query";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import * as w from "@eightblocks/words";
import { Pane } from "../kit/pane";
import { paths } from "../paths";
import { beat } from "../shop/pulse";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { useWork } from "../today/work";
import { Details } from "./details";
import { Handed, HandOver, Keep, NotFound, SetAside, Stopped, useHereOf } from "./hand";
import { TakeOff } from "./off-shelf";
import { outSince, theirsOf } from "./theirs";

/**
 * One order. At the counter it is one question and one button. `more`: everything else about it. `found`: somebody looked for the bag, and here it
 * is. `code`: it was read from their phone, or typed.
 */
export function OrderPage({
  number = "",
  more,
  found,
  code,
  proof,
  id,
}: {
  readonly number?: string;
  readonly more?: string;
  readonly found?: string;
  readonly code?: string;
  readonly proof?: string;
  /** The shop wants the code each time, and somebody has seen a photo ID instead. */
  readonly id?: string;
}) {
  const { shop } = useShop();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 10, when: number !== "" });
  const { day, taps, toSetAside, toKeep, pickups } = useWork();
  const { pulse } = beat.useNow();
  const here = useHereOf([number]);
  const line: LineHere | undefined = [
    ...toSetAside,
    ...pickups,
    ...(day.data?.toShip ?? []),
    ...(day.data?.cameBack ?? []),
    ...(day.data?.fresher ?? []),
  ].find((l) => l.number === number);
  const o = order.data;
  const t = theirsOf(o, line);
  if (!t)
    return (
      <Pane title={number} home={paths.orders}>
        <Loaded
          of={order}
          needs="This order"
          gone={
            <TroubleCard
              trouble="gone"
              title="This order is not here."
              text="The number belongs to another shop, or it was typed wrong."
              again={() => void order.refetch()}
              goes={{ name: "Find a name", to: paths.find }}
            />
          }
        >
          {() => null}
        </Loaded>
      </Pane>
    );
  if (more) return <Details theirs={t} of={order} line={line} />;

  const out = outSince(number, taps, o);
  if (out) return <Handed theirs={[t]} out={out} />;

  const state = o?.state ?? line?.state;
  const isReady = line?.here?.what === "ready" || (state !== undefined && placeOf(state).is === "ready");
  // A bag that is not roasted yet, or that nobody came for, has a page that says so first. Whoever stands here with a code gets it anyway.
  const isUsual = isReady || (state !== undefined && isRoasted(state));
  const off = day.data?.offShelf.find((x) => x.number === number);
  if (off) return <TakeOff theirs={t} off={off} />;
  const isPickup = (o?.get ?? line?.get) === "pickup";
  if (w.isAllStopped(t.items) && (!state || isInTheShop(state)))
    return <Stopped theirs={t} order={o} isBox={!isPickup} />;
  const mayGo = isPickup && (o ? o.can.includes("hand_over") : isUsual);
  if (here?.kind === "not_found" && !found) return <NotFound theirs={t} order={o} line={line} here={here} />;
  const sold = pulse?.toSetAside.find((b) => b.number === number && !b.keep);
  if (sold && !isReady && !here) return <SetAside theirs={t} by={sold.by} />;
  const keep = toKeep.find((l) => l.number === number);
  if (keep && !here) return <Keep theirs={t} line={keep} />;
  if (mayGo && (isUsual || found || here || code || id))
    return (
      <HandOver
        theirs={t}
        order={o}
        line={line}
        known={
          code ? { proof: proof === "qr" ? "qr" : "code", code } : id ? { proof: "name", idSeen: true } : null
        }
      />
    );
  return <Details theirs={t} of={order} line={line} />;
}
