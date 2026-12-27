import { getGreenCount } from "@eightblocks/contracts";
import { ButtonLink, P, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { CountForm } from "../../../../../../src/numbers/count-form";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Count the shelf" };

/** What is really on the shelf (Web 16.7). Staff count, too, and see no numbers of the books. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "ahead/green/count";
  const work = await workFor(slug, here);
  only(work.role !== "accountant");
  const { lots } = await askForPage(getGreenCount, { params: { shop: slug } }, paths.shop(slug, here));
  const back = leads(work) ? "ahead/green" : "roasts";
  return (
    <ShopPage
      work={work}
      {...(leads(work) ? { on: "Plan ahead" as const } : { on: "Roast plan" as const })}
      back={back}
      title="Count what is on the shelf"
    >
      <Stack gap={24}>
        <P style={{ maxWidth: 640 }}>
          {lots.length === 0
            ? "There is no green coffee on your list yet."
            : `Weigh the open bags, count the full ones. ${
                lots.length === 1
                  ? "One coffee is quick."
                  : `Two minutes for ${w.numberWord(lots.length)} coffees.`
              } After this every plan is right again.`}
        </P>
        {lots.length > 0 ? (
          <CountForm shop={slug} lots={lots} back={paths.shop(slug, back)} />
        ) : leads(work) ? (
          <Row>
            <ButtonLink to={paths.shop(slug, "review/start/beans")}>Put in what your beans cost</ButtonLink>
          </Row>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
