import { WeekPage } from "@eightblocks/contracts";
import { ButtonLink, Muted, PageTitle, Panel, Row, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import example from "../../../src/numbers/example-week.json";
import { WeekView } from "../../../src/numbers/week-view";
import { paths } from "../../../src/paths";

export const metadata: Metadata = {
  title: "An example of the Monday review",
  description:
    "What a small roastery kept in one week, after beans, bags, fees, rent, and wages. The shop is made up.",
};

/** A week of a shop that does not exist, drawn by the same code as the real one. */
export default function Page() {
  const week = WeekPage.parse(example);
  return (
    <SitePage>
      <Stack gap={[36, 56]}>
        <Stack gap={12}>
          <Muted>An example. Blue Door Roasters is made up, and so are its numbers.</Muted>
          <PageTitle>{week.title}</PageTitle>
        </Stack>
        <WeekView p={week} shop="blue-door" today="2027-04-12" sees="review_only" />
        <Panel>
          <Stack gap={16}>
            <span>
              Yours needs three things: what your beans cost, what the shop costs, and what you sold last
              week. It is free with your page, also if you sell nothing here.
            </span>
            <Row gap={10} wrap>
              <ButtonLink to={paths.claim()}>Find my roastery</ButtonLink>
              <ButtonLink look="second" to={paths.forRoasteries}>
                What it costs
              </ButtonLink>
            </Row>
          </Stack>
        </Panel>
      </Stack>
    </SitePage>
  );
}
