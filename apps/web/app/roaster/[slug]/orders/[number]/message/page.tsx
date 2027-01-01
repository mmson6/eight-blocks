import { Muted, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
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
  // The owner lets only some of the staff write to customers (5.49).
  if (!work.can.write) redirect(paths.shop(slug, `orders/${number}`));
  // It goes to whoever paid, also when somebody else gets the coffee.
  const to = order.gift ? order.customer.name : order.name;
  const first = w.firstName(to);
  return (
    <ShopPage
      work={work}
      on="Orders"
      back={`orders/${order.number}`}
      title={`Message ${w.shortName(to)}`}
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
