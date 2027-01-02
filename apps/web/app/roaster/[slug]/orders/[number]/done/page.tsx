import { bagOf } from "@eightblocks/core/live";
import { ButtonLink, Muted, Note, Panel, Row, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { type ShopOrderParams, shopOrderFor } from "../../../../../../src/server/shop-order";
import { workFor } from "../../../../../../src/server/work";
import { UndoHandOver } from "../../../../../../src/work/buttons";

export const metadata: Metadata = { title: "Handed over" };

/** The bag is gone, and ten minutes to say that it was a wrong tap (Web 7.18). */
export default async function Page({ params }: ShopOrderParams) {
  const { slug, number } = await params;
  const [work, order] = await Promise.all([
    workFor(slug, `orders/${number}/done`),
    shopOrderFor(slug, number, "done"),
  ]);
  const given = order.history.findLast((h) => h.what === "handed_over");
  if (bagOf(order.state) !== "with_them" || !given) redirect(paths.shop(slug, `orders/${order.number}`));
  const first = w.firstName(order.name);
  // The bag of a stopped roast has stayed here.
  const coffees = w.bagsOnList(w.thatGo(order.items));
  return (
    <ShopPage work={work} on="Today" back="" title="Handed over">
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">No signal at the counter?</SmallTitle>
              <Muted as="p" size={16}>
                Hand over as usual. The page keeps the tap, and sends it when you are back online.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <Stack gap={20}>
          <Note title={`${w.shortName(order.name)}, ${coffees}`}>
            <span>
              {w.time(given.at, work.timeZone)}
              {given.by && given.by !== "customer" ? `, ${w.byWhom(given.by)}` : ""}.{" "}
              {order.isTest ? "The email went to you." : `We emailed ${first}.`}
            </span>
          </Note>
          <Row gap={12} wrap>
            <ButtonLink to={paths.shop(slug)} full="phone">
              Next pickup
            </ButtonLink>
            {order.undoUntil ? <UndoHandOver shop={slug} number={order.number} /> : null}
          </Row>
          {order.undoUntil ? (
            <Muted as="p">
              Undo works until {w.time(order.undoUntil, work.timeZone)}. If you do, we tell {first} that it
              was a wrong tap, and the bags wait as before. Later than that, open the order and write to us.
            </Muted>
          ) : null}
        </Stack>
      </Split>
    </ShopPage>
  );
}
