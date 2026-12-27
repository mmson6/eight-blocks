import { getBags } from "@eightblocks/contracts";
import { ButtonLink, Halves, P, Stack, TextLink, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { BagParts } from "../../../../../../src/numbers/bags-view";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Where the price of a bag goes" };

/** The same bag, sold in five ways (Web 15.6). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ coffee?: string }>;
}) {
  const { slug } = await params;
  const { coffee } = await searchParams;
  const work = await workFor(slug, "review/bags/where");
  only(seesMoney(work));
  const b = await askForPage(getBags, { params: { shop: slug } }, paths.shop(slug, "review/bags/where"));
  const c = b.coffees.find((x) => x.id === coffee) ?? b.coffees[0];
  if (!c) redirect(paths.shop(slug, "review/bags"));
  const counter = c.ways.find((x) => x.way === "counter");
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/bags"
      title="Where the price of a bag goes"
      sub="The same bag, sold in five ways"
    >
      <Stack gap={[40, 60]}>
        <BagParts
          key={c.id}
          coffees={b.coffees}
          first={c.id}
          againBps={b.againBps}
          firstBps={b.firstBps}
          isPartner={b.isPartner}
        />
        <Halves>
          <Stack gap={12} as="section">
            <Title>How the beans are counted</Title>
            <P>
              A {c.size} bag needs more than {c.size} of green, because beans lose water in the roaster.{" "}
              {c.word} loses {w.percent(c.lossBps)}
              {c.lossFrom === "usual" ? ", which is a guess" : ""}, so one bag takes {c.greenLb} lb of green.
              {c.greenPerLb !== null && counter
                ? ` At ${w.usd(c.greenPerLb)} a pound that is ${w.usd(counter.beans)}.`
                : ""}
            </P>
            {leads(work) ? (
              <span>
                <ButtonLink look="second" small to={paths.shop(slug, "review/start/beans")}>
                  Change prices and loss
                </ButtonLink>
              </span>
            ) : null}
          </Stack>
          <Stack gap={12} as="section">
            <Title>What is not in here</Title>
            <P>
              Rent, wages, and power. They cost the same whether you sell one bag or a hundred, so we count
              them for the week, not for each bag.
            </P>
            <span>
              <TextLink to={paths.shop(slug, "review/bags")}>How many bags pay for the shop?</TextLink>
            </span>
          </Stack>
        </Halves>
      </Stack>
    </ShopPage>
  );
}
