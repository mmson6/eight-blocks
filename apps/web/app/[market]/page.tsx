import { ApiError, findShopLink, getRoaster } from "@eightblocks/contracts";
import {
  Muted,
  OnComputer,
  OnPhone,
  P,
  Panel,
  Section,
  Split,
  Stack,
  Title,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { BagBar } from "../../src/bag/bag-bar";
import { BagButton } from "../../src/bag/bag-button";
import { LogoPicture } from "../../src/frames/logo";
import { paths } from "../../src/paths";
import { ask, askForPage } from "../../src/server/api";
import { visitor } from "../../src/server/visitor";
import { Cards, CoffeeLine } from "../../src/shop/cards";
import { FollowByEmail, RememberShop } from "../../src/shop/own-link";

interface Props {
  readonly params: Promise<{ market: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** eightblocks.market/bluedoor: a word that is no city of ours is the short address of a shop. */
const shopOf = cache(async (name: string) => {
  try {
    return await ask(findShopLink, { params: { name } });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return null;
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await shopOf((await params).market);
  // One address for search engines: the page with everything on it.
  return found
    ? { alternates: { canonical: paths.roaster(found.market, found.slug) }, robots: { index: false } }
    : {};
}

/** Arriving from a roastery's own code, card or link (Web 1.12). Their name is on top, not ours. */
export default async function ShortAddress({ params, searchParams }: Props) {
  const { market: name } = await params;
  const who = await visitor();
  if (name === who.market.slug) redirect("/");
  const found = await shopOf(name);
  if (!found) notFound();
  const r = await askForPage(
    getRoaster,
    { params: { shop: found.slug }, query: { near: who.place?.slug } },
    paths.shopCode(name),
  );
  const { today, slug: market } = r.market;
  const photo = r.photos[0];
  const fromCode = (await searchParams).qr !== undefined;
  // On a break there is nothing to order, but whoever came through their code stays their own customer.
  if (r.away) redirect(paths.roaster(found.market, found.slug, { by: name, qr: fromCode ? "1" : undefined }));
  const how =
    r.roastDays.length >= 3
      ? "One email a week, before a roast with a coffee you know"
      : "One email before each roast";
  return (
    <>
      <RememberShop name={name} how={fromCode ? "qr" : "link"} />
      <header className="head">
        <span className="row" style={{ minHeight: 44, fontSize: 18, fontWeight: 600 }}>
          {r.name}
        </span>
        <BagButton first={who.bags} />
      </header>
      {photo ? (
        <img className="hero hero--shop" src={photo.url} alt={photo.alt} fetchPriority="high" />
      ) : null}
      <main id="main" className="own-link">
        <Stack gap={12}>
          <ToolTitle>Order here and skip the line.</ToolTitle>
          <P size={[17, 19]}>Pay now, then give your name at the counter.</P>
        </Stack>
        {r.ready.length > 0 ? (
          <Section title="Ready now">
            <Both coffees={r.ready} market={market} today={today} cols={3} />
          </Section>
        ) : null}
        {r.fromRoasts.length > 0 ? (
          <Section title="From the next roasts">
            <Both coffees={r.fromRoasts} market={market} today={today} cols={4} />
          </Section>
        ) : null}
        <Panel>
          <Split width={380} side={<FollowByEmail shop={r.slug} />}>
            <Stack gap={6}>
              <Title>Hear before each roast</Title>
              <P>
                {how}, from {r.name}. Stop any time.
              </P>
            </Stack>
          </Split>
        </Panel>
        <Muted size={14} align="center" as="p" className="powered">
          Orders by <LogoPicture height={18} />
        </Muted>
        <Muted size={14} align="center" as="p">
          Sold by {[r.seller.legalName ?? r.name, r.seller.address].filter(Boolean).join(", ")}.{" "}
          {w.openingHours(r.week).join(". ")}
        </Muted>
      </main>
      <BagBar first={who.bags} />
    </>
  );
}

function Both({
  coffees,
  market,
  today,
  cols,
}: {
  readonly coffees: React.ComponentProps<typeof Cards>["coffees"];
  readonly market: string;
  readonly today: string;
  readonly cols: number;
}) {
  return (
    <>
      <OnPhone>
        <ul>
          {coffees.map((c) => (
            <CoffeeLine key={c.id} coffee={c} market={market} today={today} onMenu />
          ))}
        </ul>
      </OnPhone>
      <OnComputer>
        <Cards coffees={coffees} market={market} today={today} onMenu cols={cols} />
      </OnComputer>
    </>
  );
}
