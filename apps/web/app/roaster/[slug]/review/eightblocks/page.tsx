import { getHere } from "@eightblocks/contracts";
import { ButtonLink, Halves, Inline, P, Stack, Table, TextLink, Tiles, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { Nothing } from "../../../../../src/numbers/nothing";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Eight Blocks" };

/** What was sold here in four weeks, what we took, and whether it was worth it (Web 9.3). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const work = await workFor(slug, "review/eightblocks");
  only(seesMoney(work));
  const h = await askForPage(getHere, { params: { shop: slug } }, paths.shop(slug, "review/eightblocks"));
  if (h.orders === 0) {
    return (
      <ShopPage
        work={work}
        on="Review"
        tab="review/eightblocks"
        title={h.title}
        sub={w.weekName(h.from, h.until)}
      >
        <Nothing
          shop={slug}
          text="What Eight Blocks brings you stands here after the first order, next to what it costs you."
          to="links"
          button="Bring your own customers"
        />
      </ShopPage>
    );
  }
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/eightblocks"
      title={h.title}
      sub={`${w.monthDay(h.from)} to ${w.monthDay(h.until)}, ${h.until.slice(0, 4)}`}
      actions={
        <ButtonLink look="second" small to={paths.shop(slug, "payouts")}>
          Every payout
        </ButtonLink>
      }
    >
      <Stack gap={[40, 64]}>
        <Tiles
          tiles={[
            { name: "Coffee sold", value: w.whole(h.sales), sub: w.count(h.orders, "order") },
            {
              name: "You paid us",
              value: w.whole(h.commission),
              sub: `${(h.commissionBps / 100).toFixed(1)}% of what you sold`,
            },
            {
              name: h.hasCosts ? "It left you" : "After our fees",
              value: w.whole(h.left),
              sub: h.hasCosts
                ? "After beans, bags, and all fees"
                : "Before your beans: some have no price yet",
            },
            {
              name: "New people",
              value: String(h.newPeople),
              sub: h.newPeople === 0 ? "In these four weeks" : `${h.cameAgain} of them bought again`,
            },
          ]}
        />
        <Stack gap={12} as="section">
          <Title>What sells here</Title>
          <Table
            caption="What was sold here, by coffee"
            columns={[
              { name: "Coffee", width: "46%" },
              { name: "Bags", right: true },
              { name: "Would buy again" },
              { name: "Sold", right: true },
            ]}
            rows={h.coffees.map((c) => {
              const again =
                c.taste && c.taste.answers >= 5
                  ? `${c.taste.again} of ${c.taste.answers}`
                  : "Under 5 answers";
              const name = (
                <Inline key="inline" to={paths.shop(slug, `review/coffees/${c.id}`)}>
                  {c.name}
                </Inline>
              );
              return {
                key: c.id,
                cells: [name, c.bags, again, w.whole(c.cents)],
                phone: {
                  title: name,
                  sub: `Would buy again: ${again.toLowerCase()}`,
                  value: w.whole(c.cents),
                  under: w.count(c.bags, "bag"),
                },
              };
            })}
            foot={[
              "Together",
              h.coffees.reduce((n, c) => n + c.bags, 0),
              "",
              w.whole(h.coffees.reduce((n, c) => n + c.cents, 0)),
            ]}
          />
        </Stack>
        <Halves>
          <Stack gap={10} as="section">
            <Title>Is it worth it?</Title>
            <P>
              {h.newPeople === 0
                ? "Nobody new came in these four weeks. "
                : `${w.sentence(w.numberWord(h.newPeople))} ${h.newPeople === 1 ? "person" : "people"} did not know you before. ${
                    h.inYear === null
                      ? "In a few weeks you can see how many come back. "
                      : `If they buy as often as your other customers, they bring about ${w.whole(h.inYear)} a year. `
                  }`}
              You paid us {w.whole(h.commission)}
              {h.byKind.again > 0
                ? `${h.newPeople > 0 ? `, for them and for ${w.numberWord(h.byKind.again)}` : `, for ${w.numberWord(h.byKind.again)}`} ${h.byKind.again === 1 ? "order" : "orders"} from people we brought earlier.`
                : "."}
            </P>
          </Stack>
          <Stack gap={10} as="section">
            <Title>Who are they?</Title>
            <P>
              {w.count(h.byKind.own, "order")} came from your own customers, at 0%.{" "}
              {w.sentence(w.numberWord(h.byKind.first))}{" "}
              {h.byKind.first === 1 ? "was a first order" : "were first orders"}, and{" "}
              {w.numberWord(h.byKind.again)} came from people we brought before.
            </P>
            {leads(work) ? (
              <span>
                <TextLink to={paths.shop(slug, "links")}>Bring your own customers</TextLink>
              </span>
            ) : null}
          </Stack>
        </Halves>
      </Stack>
    </ShopPage>
  );
}
