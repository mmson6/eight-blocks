import type { Bag } from "@eightblocks/contracts";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Button } from "@eightblocks/phone/kit/button";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { changeBag } from "../bag/bag";
import { accepted, changeSays, isOdd } from "../bag/changed";
import { paths } from "../paths";
import { checkout } from "./state";

/** What the server said instead of charging: the bag as it is now. */
export const missedRoast = makeShared<{ readonly bag: Bag | null; readonly isSoldOut: boolean }>({
  bag: null,
  isSoldOut: false,
});

/** Orders for a roast closed while somebody paid, or the last bag went (App 4.20). Nothing was charged. */
export function MissedSheet() {
  const router = useRouter();
  const { bag, isSoldOut } = missedRoast.useNow();
  const [what, setWhat] = useState<"take" | "remove">("take");
  const odd = bag?.lines.filter(isOdd) ?? [];
  const [first] = odd;
  if (!bag || !first) return <Sheet title="Your bag">{null}</Sheet>;
  const day = first.changed.find((c) => c.what === "day");
  const shop = w.shortShop(first.seller?.name ?? "The roaster");
  const next = day?.now ?? first.instead;
  const order = bag.shops
    .find((s) => s.shop.id === first.shopId)
    ?.orders.find((o) => o.variantIds.includes(first.variantId));
  const namesOf = (lines: typeof odd) => w.list(w.eachCoffee(lines).map((l) => w.shortCoffee(l.name)));
  const names = namesOf(odd);
  const others = bag.lines.filter((l) => !odd.includes(l));
  const go = () => {
    changeBag((b) =>
      what === "take" && next
        ? odd.reduce((now, l) => accepted(now, bag, l.problem ? l : undefined), b)
        : { ...b, lines: b.lines.filter((_, i) => !odd.includes(bag.lines[i] as never)) },
    );
    checkout.set({ begun: null });
    router.dismissTo(others.length > 0 || what === "take" ? paths.checkout : paths.shop);
  };
  return (
    <Sheet
      title={
        day && !isSoldOut ? `${w.sentence(w.roastOf(day.was, bag.today))} is closed` : "Somebody was faster"
      }
    >
      <T k="body" tone="soft">
        {day && !isSoldOut
          ? `${shop} stopped taking orders for ${w.nearDay(day.was, bag.today)}. Nothing has been charged.`
          : `${changeSays(first, bag.today)?.title ?? names}. Nothing has been charged.`}
      </T>
      <Rows>
        {next ? (
          <Row
            title="Take the next roast"
            sub={[
              w.day(next, bag.today),
              order?.arrives ? `arrives ${w.days(order.arrives.from, order.arrives.until)}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            on={what === "take"}
            onPress={() => setWhat("take")}
          />
        ) : null}
        <Row
          title={`Remove the ${names}`}
          sub={others.length > 0 ? `Pay for the ${namesOf(others)} only` : "Then the bag is empty"}
          on={what === "remove" || !next}
          onPress={() => setWhat("remove")}
        />
      </Rows>
      <Button onPress={go}>Continue</Button>
    </Sheet>
  );
}
