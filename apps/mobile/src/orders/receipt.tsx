import { type Checkout, getCheckout, type Order, receiptAgain } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { ask } from "../api/ask";
import { useAsk } from "../api/query";
import { usePress } from "../api/use-press";
import { BagSums, partsPaid } from "../bag/sums";
import { Button } from "../kit/button";
import { Thumb } from "../kit/coffee";
import { Wrong } from "../kit/field";
import { Loaded } from "../kit/loaded";
import { Page } from "../kit/page";
import { Card, Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { T } from "../kit/text";
import { paths } from "../paths";
import { shortCoffee } from "../shop/words";
import { useOrder } from "./use-order";
import { zoneOf } from "./words";

/** The receipt (App 5.18): one payment, also when it was for two roasters. */
export function ReceiptScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const order = useOrder(number);
  const id = order.data?.payment.checkoutId ?? "";
  const page = useAsk(getCheckout, { params: { id } }, { when: id !== "", keep: true, fresh: 600 });
  const o = order.data;
  return (
    <Page
      title="Receipt"
      sub={o ? `${o.payment.number}, ${w.dayAndTime(o.placedAt, zoneOf(o))}` : undefined}
      home={paths.order(number)}
    >
      <Loaded of={order}>
        {(it) => <Loaded of={page}>{(c) => <Paid checkout={c} order={it} />}</Loaded>}
      </Loaded>
    </Page>
  );
}

function Paid({ checkout: c, order: o }: { readonly checkout: Checkout; readonly order: Order }) {
  const { busy, wrong, run } = usePress();
  const again = () =>
    void run(
      async () => {
        await ask(receiptAgain, { params: { id: c.id }, body: {} });
        say("It is on its way");
      },
      (error) =>
        error.code === "too_often"
          ? "It went out several times already. Please look in your spam folder."
          : null,
    );
  return (
    <>
      {c.orders.map((x) => (
        <Rows key={x.number} inset={80} {...(c.orders.length > 1 ? { title: x.shop.name } : {})}>
          {x.coffees.map((i) => (
            <Row
              key={`${i.name}${i.size}${i.grind}`}
              strong
              picture={<Thumb look={x.look} />}
              title={`${i.quantity} ${shortCoffee(i.name)}`}
              sub={`${i.size}, ${w.grind(i.grind)}`}
              end={w.usd(i.cents)}
            />
          ))}
        </Rows>
      ))}
      <Card>
        <BagSums
          parts={partsPaid(c.orders)}
          totalCents={c.totalCents}
          name={o.payment.card ?? "Paid by card"}
        />
      </Card>
      <T k="note" tone="soft">
        {`Sold by ${w.list(c.orders.map((x) => x.shop.name))} through Eight Blocks, which collected the sales tax.`}
      </T>
      <Button kind="soft" icon="mail" onPress={again} busy={busy}>
        Email it again
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
