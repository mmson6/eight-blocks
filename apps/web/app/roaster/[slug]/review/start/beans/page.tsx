import { getBeans, getStart } from "@eightblocks/contracts";
import { ButtonLink, P, Row, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { BeansForm } from "../../../../../../src/numbers/beans-form";
import { StepsBar } from "../../../../../../src/numbers/steps-bar";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "What your beans cost" };

/** The price of a pound, and what the roaster takes (Web 18.2). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/start/beans";
  const work = await workFor(slug, here);
  only(leads(work));
  const [p, start] = await Promise.all([
    askForPage(getBeans, { params: { shop: slug } }, paths.shop(slug, here)),
    askForPage(getStart, { params: { shop: slug } }, paths.shop(slug, here)),
  ]);
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/start"
      title="What do you pay for a pound of green?"
      sub="Delivered to your door, freight included. Take the last invoice."
    >
      <Stack gap={[24, 32]}>
        {start.done ? null : <StepsBar step={1} />}
        {p.coffees.length === 0 ? (
          <Stack gap={20}>
            <P style={{ maxWidth: 640 }}>
              There is no coffee on your list yet. Add what you roast, and come back for the prices.
            </P>
            <Row gap={10} wrap>
              <ButtonLink to={paths.shop(slug, "coffees/import")}>Add your coffees</ButtonLink>
              <ButtonLink look="second" to={paths.shop(slug, "review/start/shop")}>
                Go on without
              </ButtonLink>
            </Row>
          </Stack>
        ) : (
          <BeansForm
            shop={slug}
            page={p}
            first={!start.done}
            next={paths.shop(slug, start.done ? "review" : "review/start/shop")}
          />
        )}
      </Stack>
    </ShopPage>
  );
}
