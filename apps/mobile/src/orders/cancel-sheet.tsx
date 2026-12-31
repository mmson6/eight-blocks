import { cancelOrder, type Order } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Sums } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { paths } from "../paths";
import { StillPossible } from "./still-possible";
import { renewOrders, useOrder } from "./use-order";
import { cardOf, theCoffee, zoneOf } from "./words";

/** "Cancel your Guji?" (App 5.19). Until the order-by time everything goes back. */
export function CancelSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  return (
    <Sheet title={page.data ? `Cancel your ${theCoffee(page.data)}?` : "Cancel this order?"}>
      <Loaded of={page}>{(o) => <Ask order={o} />}</Loaded>
    </Sheet>
  );
}

function Ask({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const back = useBack();
  const { busy, wrong, run } = usePress();
  const shop = w.shortShop(o.shop.name);
  const paid = o.items.reduce((n, i) => n + i.cents, 0);
  const amount = o.replaces ? null : o.money.totalCents;
  const cancel = () =>
    void run(
      async (key) => {
        const { refundCents } = await ask(cancelOrder, { params: { number: o.number } }, { key });
        feel.done();
        router.dismissTo(paths.orders);
        say(refundCents > 0 ? `Cancelled. ${w.usd(refundCents)} is on its way back` : "Cancelled");
        await renewOrders();
      },
      (error) => {
        // The shop closed the roast while this sheet was open.
        if (error.code !== "too_late" && error.code !== "changed_meanwhile") return null;
        void renewOrders();
        router.replace(paths.tooLate(o.number));
        return " ";
      },
    );
  return (
    <Box gap={16}>
      <T tone="soft">
        {o.changeUntil
          ? `${shop} starts after ${w.dayAndTime(o.changeUntil, zoneOf(o), o.today)}. Until then you get everything back.`
          : "You get everything back until it is set aside for you."}
      </T>
      {amount !== null ? (
        <Sums
          lines={[
            ...(o.money.points > 0
              ? [{ name: "Back to your points", amount: w.points(o.money.points) }]
              : []),
            { name: `Back to ${cardOf(o.payment.card)}`, amount: w.usd(amount), strong: true },
          ]}
        />
      ) : (
        <T k="small" tone="soft">
          {`This one is free, because it comes for another order. The money for that one, ${w.usd(paid)}, goes back to ${cardOf(o.payment.card)}.`}
        </T>
      )}
      {o.regular ? (
        <T k="note" tone="soft">
          Only this one. The next ones keep coming until you stop the regular order.
        </T>
      ) : null}
      {o.payment.withShops.length > 0 ? (
        <T k="note" tone="soft">
          {`Your order from ${w.list([...o.payment.withShops])} is not affected.`}
        </T>
      ) : null}
      <Wrong>{wrong?.trim()}</Wrong>
      <Box gap={8}>
        <Button kind="dangerSoft" onPress={cancel} busy={busy}>
          {amount !== null ? "Cancel and refund" : "Cancel it"}
        </Button>
        <Button kind="soft" onPress={back}>
          Keep it
        </Button>
      </Box>
    </Box>
  );
}

/** "It is already roasted" (App 5.21): what is still possible. */
export function TooLateSheet() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  const o = page.data;
  return (
    <Sheet title={!o || o.roastedOn ? "It is already roasted" : "The roast is already planned"}>
      <Loaded of={page}>{(order) => <StillPossible order={order} />}</Loaded>
    </Sheet>
  );
}
