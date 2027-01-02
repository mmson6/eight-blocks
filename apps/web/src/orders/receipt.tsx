import type { Checkout, Order } from "@eightblocks/contracts";
import { Lined, Muted, Panel, SmallTitle, Split, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { Totals } from "../bag/totals";
import { CoffeePhoto } from "../shop/picture";
import { Print, ReceiptAgain } from "./act";

/** The receipt of one payment, however many roasters it went to (Web 3.5). */
export function Receipt({ order: o, checkout: c }: { readonly order: Order; readonly checkout: Checkout }) {
  const zone = o.shop.timeZone;
  return (
    <Stack gap={[24, 40]}>
      <Stack gap={8}>
        <ToolTitle>Receipt</ToolTitle>
        <Text as="p" tone="muted" size={[16, 17]}>
          {c.number}, {w.dayWithYear(w.dayAt(o.placedAt, zone))}, {w.time(o.placedAt, zone)}
        </Text>
      </Stack>
      <Split
        width={380}
        gap={[36, 88]}
        side={
          <Panel className="no-print-frame">
            <Stack gap={14}>
              <SmallTitle as="h2">{o.isTest ? "A test order" : `Paid ${w.usd(c.totalCents)}`}</SmallTitle>
              <Muted>{o.isTest ? "Nothing was paid" : (o.payment.card ?? "By card")}</Muted>
              <div className="stack no-print" style={{ gap: 14 }}>
                <Print />
                <ReceiptAgain checkoutId={c.id} />
              </div>
            </Stack>
          </Panel>
        }
      >
        <Stack gap={[28, 40]}>
          {c.orders.map((x) => (
            <Lined key={x.number} as="section">
              <Stack gap={16}>
                <Stack gap={2}>
                  <SmallTitle as="h2">{x.shop.name}</SmallTitle>
                  <Muted size={14}>
                    {x.number}
                    {x.shop.street ? `, ${x.shop.street}` : ""}
                  </Muted>
                </Stack>
                {x.coffees.map((i) => (
                  <div key={`${i.name}${i.size}${i.grind}`} className="row row--top" style={{ gap: 14 }}>
                    <CoffeePhoto photo={x.photo} name={i.name} className="mini-photo" />
                    <Stack className="grow">
                      <Text strong>{i.name}</Text>
                      <Muted size={14}>
                        {i.quantity > 1 ? `${w.count(i.quantity, "bag")} of ${i.size}` : i.size},{" "}
                        {w.grind(i.grind)}
                      </Muted>
                    </Stack>
                    <Text strong size={15}>
                      {w.usd(i.cents)}
                    </Text>
                  </div>
                ))}
                <Totals orders={[x]} total={x.totalCents} label={o.isTest ? "It would cost" : "Paid"} />
              </Stack>
            </Lined>
          ))}
          <Muted as="p" size={14}>
            Sold by {w.list(c.orders.map((x) => x.shop.name))} through Eight Blocks, which collected the sales
            tax.
          </Muted>
        </Stack>
      </Split>
    </Stack>
  );
}
