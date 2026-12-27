import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { type ShopOrderParams, shopOrderFor } from "../../../../../../src/server/shop-order";
import { workFor } from "../../../../../../src/server/work";
import { WriteToCustomer } from "../../../../../../src/work/write";

export const metadata: Metadata = { title: "Message a customer" };

/** A line to a customer, through us (Web 7.14). */
export default async function Page({ params }: ShopOrderParams) {
  const { slug, number } = await params;
  const [work, order] = await Promise.all([
    workFor(slug, `orders/${number}/message`),
    shopOrderFor(slug, number, "message"),
  ]);
  const first = w.firstName(order.name);
  return (
    <ShopPage
      work={work}
      on="Orders"
      back={`orders/${order.number}`}
      title={`Message ${w.shortName(order.name)}`}
      sub={`About ${order.number}`}
    >
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">How it reaches {first}</SmallTitle>
              <Muted as="p" size={16}>
                We email it for you and pass on the reply.
                {order.customer.email
                  ? ` ${first} is your own customer, so you can also write to them yourself.`
                  : " You do not see the email address of customers we brought."}
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <WriteToCustomer shop={slug} order={order} />
      </Split>
    </ShopPage>
  );
}
