import {
  answerChoice,
  listAddresses,
  type Order,
  payPostage,
  type SavedAddress,
} from "@eightblocks/contracts";
import { ApiError, ask, newKey, wentWrong } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows, Sums } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { type PickedAddress, useAddress } from "../checkout/address-pick";
import { typedOf } from "../checkout/state";
import { whyDeclined } from "../checkout/why";
import { paths } from "../paths";
import { PayHost, usePaying, useWallet } from "../platform/pay";
import type { Served } from "../platform/pay.types";
import { renewOrders, useOrder } from "./use-order";
import { waysToPay } from "./words";

/** A pickup is mailed after all, or a box goes out again (App 5.11). A small payment of its own, or none. */
export function ShipScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const me = useMe();
  const page = useOrder(number);
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });
  if (!page.data || (me && !saved.data))
    return (
      <Page title="Ship it instead" home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Form order={page.data} saved={saved.data?.addresses ?? []} hasAccount={Boolean(me)} />;
}

function Form({
  order: o,
  saved,
  hasAccount,
}: {
  readonly order: Order;
  readonly saved: readonly SavedAddress[];
  readonly hasAccount: boolean;
}) {
  const router = useRouter();
  const go = useGo();
  const isFree =
    o.choice?.options.includes("ship") === true &&
    (o.choice.kind !== "returned" || o.choice.fault === "carrier");
  const cents = isFree ? 0 : (o.shipInstead?.cents ?? 0);
  const leaves = o.shipInstead?.leavesOn ?? null;
  const arrives = o.shipInstead?.arrives ?? o.choice?.arrives ?? null;
  const shop = w.shortShop(o.shop.name);
  const name = o.shipTo?.recipient ?? o.pickup?.name ?? "";
  const address = useAddress({
    saved,
    typed: o.shipTo?.street ? typedOf(o.shipTo) : null,
    name,
    region: o.shop.region,
  });
  const paying = usePaying({ totalCents: cents, name, email: "", hasAccount });
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);

  const done = async () => {
    feel.done();
    await renewOrders();
    router.dismissTo(paths.order(o.number));
  };
  const explain = (error: unknown, again: (a: PickedAddress) => void) => {
    if (error instanceof ApiError) {
      if (address.doubt(error, again)) return;
      if (error.code === "does_not_ship_there")
        return setWrong("Our roasters do not ship there yet. Nothing was charged.");
      if (error.code === "too_late")
        return setWrong(
          "This is not possible any more. Go back to the order to see how it stands. Nothing was charged.",
        );
      if (error.code === "update_needed") return go(paths.update);
    }
    feel.no();
    setWrong(wentWrong(error));
  };

  async function send(to: PickedAddress | null = address.take()) {
    if (!to || busy) return;
    setWrong(null);
    if (!isFree && paying.state === "failed") return paying.retry();
    if (!isFree && paying.chosen === null && !(await paying.choose())) return;
    setBusy(true);
    let after: (() => void | Promise<void>) | null = null;
    try {
      if (isFree) {
        await ask(
          answerChoice,
          { params: { number: o.number }, body: { option: "ship", address: to.body } },
          { key: newKey() },
        );
        return await done();
      }
      const how = await paying.confirm(async (cardToken): Promise<Served> => {
        try {
          const answer = await ask(
            payPostage,
            { params: { number: o.number }, body: { address: to.body, cardToken, totalCents: cents } },
            { key: newKey() },
          );
          if (answer.status === "declined") {
            after = () => setWrong(`You have not been charged. ${whyDeclined(answer.because)}`);
            return { no: "Your bank said no." };
          }
          after = done;
          return answer.status === "bank_asks"
            ? { secret: answer.browserSecret, asks: true }
            : { secret: answer.browserSecret ?? "" };
        } catch (error) {
          after = () => explain(error, (next) => void send(next));
          return { no: "Nothing was charged." };
        }
      }, cents);
      if (how === "stopped") return;
      if (how === "failed")
        return setWrong("That did not work, and nothing was charged. Please try it once more.");
      if (how === "refused") return setWrong("Your bank could not confirm that it is you.");
      await (after as (() => void | Promise<void>) | null)?.();
    } catch (error) {
      explain(error, (next) => void send(next));
    } finally {
      setBusy(false);
    }
  }

  const when = leaves
    ? `${shop} ships it ${w.when(leaves, o.today)}.`
    : `${shop} sends it out the day the box is back there.`;
  return (
    <>
      <Page
        title={o.get === "pickup" ? "Ship it instead" : "Where should we send it?"}
        home={paths.order(o.number)}
        footer={
          <>
            <Wrong>{wrong}</Wrong>
            <Button onPress={() => void send()} busy={busy}>
              {isFree ? "Ship it to me" : `Pay ${w.usd(cents)} and ship`}
            </Button>
          </>
        }
      >
        <T k="body" tone="soft">
          {`${when}${
            arrives
              ? ` It arrives ${w.day(arrives.from, o.today)}${arrives.until === arrives.from ? "" : ` or ${w.day(arrives.until, o.today)}`}.`
              : ""
          }`}
        </T>
        {address.fields}
        {isFree ? null : (
          <Rows>
            <Row
              icon="card"
              sign="steel"
              title={paying.chosen ?? "How to pay"}
              sub={paying.chosen ? "Press to use another" : waysToPay(wallet)}
              onPress={() => (paying.state === "failed" ? paying.retry() : void paying.choose())}
            />
          </Rows>
        )}
        <Sums
          lines={[
            {
              name: "Postage",
              amount: isFree
                ? o.choice?.kind === "returned"
                  ? "Free, we pay it"
                  : `Free, ${shop} pays it`
                : w.usd(cents),
              strong: true,
            },
          ]}
        />
        <T k="note" tone="soft">
          {o.get === "pickup"
            ? "This works once for each order. From then on it cannot be picked up any more."
            : "If the box comes back a second time, it waits for you at the shop."}
        </T>
      </Page>
      <PayHost />
    </>
  );
}
