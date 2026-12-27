import { getStart, getTypedWeek } from "@eightblocks/contracts";
import { Muted, P, Panel, SmallTitle, Split, Stack, TextLink } from "@eightblocks/ui";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { DrinksForm } from "../../../../../src/numbers/drinks-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Drinks and food" };

/** For a shop that also pours (Web 18.12). One number a week, and no recipes. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/drinks";
  const work = await workFor(slug, here);
  only(leads(work));
  const [week, start] = await Promise.all([
    askForPage(getTypedWeek, { params: { shop: slug }, query: {} }, paths.shop(slug, here)),
    askForPage(getStart, { params: { shop: slug } }, paths.shop(slug, here)),
  ]);
  const back = start.done ? "review" : "review/start/sales";
  return (
    <ShopPage work={work} on="Review" back={back} title="Your drinks help to pay the rent">
      <Split
        width={340}
        gap={[28, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>What we do not do</SmallTitle>
                <Muted>
                  No recipes and no price for each cup. One number a week is enough to see whether the whole
                  shop works.
                </Muted>
              </Stack>
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>And the tax?</SmallTitle>
                <Muted>
                  Drinks are taxed at the general rate, beans as groceries. The sales tax sheet puts them on
                  separate lines.
                </Muted>
                <span>
                  <TextLink to={paths.shop(slug, "tax")}>See the sheet</TextLink>
                </span>
              </Stack>
            </Panel>
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          <P style={{ maxWidth: 640 }}>
            Rent, power, and wages are there for both. If we left the drinks out, it would look as if the bags
            had to pay for everything. If we mixed them in, you would never see what your coffee brings. So
            they get their own line.
          </P>
          <DrinksForm shop={slug} week={week} back={paths.shop(slug, back)} />
        </Stack>
      </Split>
    </ShopPage>
  );
}
