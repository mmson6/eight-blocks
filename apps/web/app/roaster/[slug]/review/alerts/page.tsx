import { getAlertsAbout, getTeam } from "@eightblocks/contracts";
import { P, Row, Stack, TextLink, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";
import { type AlertChoice, AlertToggles } from "../../../../../src/team/alert-toggles";

export const metadata: Metadata = { title: "What to tell you, and when" };

/** What comes by email about the numbers. Everybody sets their own (Web 18.9). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/alerts";
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const [about, team] = await Promise.all([
    askForPage(getAlertsAbout, { params: { shop: slug } }, paths.shop(slug, here)),
    askForPage(getTeam, { params: { shop: slug } }, paths.shop(slug, here)),
  ]);
  const choices: readonly AlertChoice[] = [
    {
      topic: "monday_review",
      name: "The Monday review",
      sub: `Every Monday at 7:00 am.${about.review.length > 0 ? ` Now to ${w.list(about.review)}.` : ""} If a number is missing, we ask for it first`,
    },
    { topic: "order_green", name: "Time to order green", sub: "Seven days before the last day" },
    {
      topic: "bank_low",
      name: "The bank gets low",
      sub: about.hasBalance
        ? `As soon as a day ahead falls under ${w.whole(about.floor)}`
        : "It starts when you type what is in the bank",
    },
    { topic: "batch_loss", name: "A batch lost more than usual", sub: "The same hour" },
    {
      topic: "tax_date",
      name: "A tax date is near",
      sub: "Ten days before, and on the last day if you have not filed",
    },
    { topic: "regular_quiet", name: "A regular has gone quiet", sub: "In the Monday review only" },
    { topic: "green_price", name: "A price of green changed", sub: "In the Monday review only" },
    {
      topic: "season_dates",
      name: "A date of the season is near",
      sub: "Two weeks before, in the Monday review only",
    },
  ];
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/sources"
      title="What should we tell you?"
      sub="By email, and only to you. Everybody on the team sets their own."
    >
      <Stack gap={[32, 48]}>
        <div className="lined-toggle">
          <AlertToggles
            shop={slug}
            alerts={team.alerts}
            choices={choices.filter((c) => c.topic in team.alerts)}
          />
        </div>
        <Stack gap={8}>
          <Title>One rule</Title>
          <P style={{ maxWidth: 640 }}>
            Everything that can wait, waits for Monday. You get an extra message only when waiting would cost
            you money.
          </P>
          {leads(work) ? (
            <Row>
              <TextLink to={paths.shop(slug, "team")}>Alerts about orders</TextLink>
            </Row>
          ) : null}
        </Stack>
      </Stack>
    </ShopPage>
  );
}
