import { getRoaster, home } from "@eightblocks/contracts";
import { P, Section, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";
import { Cards } from "../../../src/shop/cards";
import { RoasterRows } from "../../../src/shop/rows";

export const metadata: Metadata = { title: "We will tell you", robots: { index: false } };

/** "You are on the list" (Web 1.26, and 1.16 for a roastery that has not joined). */
export default async function ToldPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<{ roaster?: string }>;
}) {
  const { market } = await params;
  const { roaster } = await searchParams;
  const { place, isOpen, market: ours } = await visitor();
  if (!isOpen && market !== ours.slug) notFound();
  // Before the first city opens there is nothing to order today.
  const page = isOpen ? await ask(home, { query: { market, near: place?.slug } }) : null;
  const shop = roaster
    ? await askForPage(
        getRoaster,
        { params: { shop: roaster }, query: { near: place?.slug } },
        paths.told(market),
      )
    : null;
  const today = page?.market.today ?? "";
  return (
    <SitePage>
      <Stack gap={[40, 72]}>
        <Stack gap={16}>
          <ToolTitle>We will tell you.</ToolTitle>
          <P size={[17, 19]} style={{ maxWidth: 560 }}>
            {shop
              ? `You get one email on the day ${shop.name} opens on Eight Blocks. The one we just sent only confirms it, with a button to stop.`
              : "One email, on the day it happens. Then we forget you asked."}
          </P>
        </Stack>
        {shop && shop.nearby.length > 0 ? (
          <Section title="Order today nearby">
            <RoasterRows roasters={shop.nearby} market={market} today={today} />
          </Section>
        ) : page && page.week.length > 0 ? (
          <Section title="Order today nearby" more={{ label: "See all", to: paths.coffees(market) }}>
            <Cards coffees={page.week.slice(0, 3)} market={market} today={today} cols={3} slide />
          </Section>
        ) : null}
      </Stack>
    </SitePage>
  );
}
