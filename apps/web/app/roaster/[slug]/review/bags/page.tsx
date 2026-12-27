import { getBags } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Facts,
  Halves,
  Heat,
  Inline,
  Meter,
  Muted,
  Note,
  Stack,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { BagsLeave } from "../../../../../src/numbers/bags-view";
import { Nothing } from "../../../../../src/numbers/nothing";
import { Todo, Todos } from "../../../../../src/numbers/todo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Left per bag" };

/** What each bag leaves, and how many pay for the shop (Web 15.5). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const work = await workFor(slug, "review/bags");
  only(seesMoney(work));
  const b = await askForPage(getBags, { params: { shop: slug } }, paths.shop(slug, "review/bags"));
  if (b.coffees.length === 0) {
    return (
      <ShopPage work={work} on="Review" tab="review/bags" title="What each bag leaves">
        <Nothing
          shop={slug}
          text="This works from the first day. We only need to know what you pay for a pound of green, and which coffees you sell."
          to="review/start/beans"
          button="Type what your beans cost"
          second={{ to: "coffees", button: "Your coffees" }}
        />
      </ShopPage>
    );
  }
  const { usual, tips } = b;
  const mean = (pick: (c: (typeof b.coffees)[number]) => number | null) => {
    const all = b.coffees.flatMap((c) => pick(c) ?? []);
    return all.length === 0 ? null : all.reduce((n, x) => n + x, 0) / all.length;
  };
  const counter = mean((c) => c.perPound.counter);
  const cafes = mean((c) => c.perPound.wholesale);
  const times = counter && cafes && cafes > 0 ? counter / cafes : null;
  const most = usual ? Math.max(usual.bags, usual.bagsForShop ?? 0) * 1.23 : 0;
  const share = (n: number) => `${((n / Math.max(1, most)) * 100).toFixed(1)}%`;
  const needed = usual?.bagsForShop ?? null;
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/bags"
      title={b.title}
      sub="After its beans, bag, card fee, commission, and postage"
    >
      <Stack gap={[44, 72]}>
        {b.unknown.length > 0 ? (
          <Note kind="look" title={`No price of green for ${w.list(b.unknown)}`}>
            <span>
              So {b.unknown.length === 1 ? "it is" : "they are"} not in here.{" "}
              <Inline to={paths.shop(slug, "review/start/beans")}>Type what a pound costs</Inline>
            </span>
          </Note>
        ) : null}
        <BagsLeave shop={slug} coffees={b.coffees} />
        <ChartBox
          title={
            times
              ? `A pound at the counter leaves ${times.toFixed(1)} times a wholesale pound`
              : "What a pound leaves, by coffee and place"
          }
          sub="What one pound of roasted coffee leaves, by coffee and place"
          note={
            b.sellsWholesale && usual && usual.wholesaleBags > 0
              ? `Wholesale still helps: ${usual.wholesaleBags} big bags a week leave ${w.whole(usual.wholesaleLeft)}, and they sell when the counter is quiet.`
              : undefined
          }
        >
          <Heat
            label="What one pound leaves"
            height={46}
            columns={[
              "Counter",
              "Your website",
              "Eight Blocks, again",
              ...(b.sellsWholesale ? [`Wholesale, ${b.wholesaleBagLb} lb`] : []),
            ]}
            short={["Counter", "Website", "Here", ...(b.sellsWholesale ? ["Wholesale"] : [])]}
            rows={b.coffees.map((c) => ({
              name: c.name,
              short: c.word,
              cells: [
                c.perPound.counter,
                c.perPound.website,
                c.perPound.eightblocks,
                ...(b.sellsWholesale ? [c.perPound.wholesale] : []),
              ].map((v) => ({
                value: v,
                text: v === null ? "" : w.usd(v),
                tip: v === null ? "Not known" : `${w.usd(v)} for a pound`,
              })),
            }))}
          />
        </ChartBox>
        {usual ? (
          <Halves>
            <Stack gap={[16, 20]}>
              <Stack gap={4}>
                <Title>
                  {needed === null
                    ? "Bags alone do not pay for the shop"
                    : needed <= usual.bags
                      ? `${needed} bags a week pay for the shop`
                      : `The shop needs ${needed} bags a week`}
                </Title>
                <Muted size={16}>
                  {needed === null
                    ? "An average bag leaves nothing after its costs. Look at the prices first."
                    : needed <= usual.bags
                      ? `You sell about ${usual.bags}. The rest is what you keep.`
                      : `You sell about ${usual.bags}. The other ${needed - usual.bags} are missing.`}
                </Muted>
              </Stack>
              {needed === null ? null : (
                <Stack gap={10}>
                  <Meter
                    label={`Bags a week: ${usual.bags} sold, ${needed} needed`}
                    value={usual.bags}
                    max={most}
                    mark={needed}
                    height={18}
                  />
                  <div className="meter-words" aria-hidden="true">
                    <span style={{ left: share(needed), fontWeight: 600 }}>{needed} needed</span>
                    {Math.abs(usual.bags - needed) / most > 0.18 ? (
                      <span style={{ left: share(usual.bags), color: "var(--color-ink-muted)" }}>
                        {usual.bags} sold
                      </span>
                    ) : null}
                  </div>
                </Stack>
              )}
            </Stack>
            <Stack gap={8}>
              <Facts
                rows={[
                  ["The shop costs, a week", w.whole(usual.shop)],
                  b.sellsWholesale && ["Wholesale brings toward it", w.whole(usual.wholesaleLeft)],
                  b.sellsWholesale && ["Still to earn", w.whole(usual.toEarn)],
                  ["An average bag leaves", w.usd(usual.leftPerBag)],
                  needed !== null && ["Bags needed", String(needed)],
                ]}
              />
              <span>
                <TextLink to={paths.shop(slug, "review/how")} size={15}>
                  How is this worked out?
                </TextLink>
              </span>
            </Stack>
          </Halves>
        ) : (
          <Note title="How many bags pay for the shop?">
            <span>
              That needs rent, wages, and one week of sales.{" "}
              <Inline to={paths.shop(slug, "review/start")}>Go on with the set-up</Inline>
            </span>
          </Note>
        )}
        {leads(work) && (tips.ask || tips.show || tips.bigger) ? (
          <Todos title="What you can do with this">
            {tips.ask ? (
              <Todo
                title={`Ask a little more for ${tips.ask.name}`}
                text={`Of each dollar it leaves the least, ${tips.ask.centsOfDollar} cents.${tips.ask.canLose ? ` $1 more, and you could lose ${tips.ask.canLose} of 100 bags and still earn the same.` : ""}`}
              >
                <ButtonLink look="second" small to={paths.shop(slug, "ahead/what-if")}>
                  Try a price
                </ButtonLink>
              </Todo>
            ) : null}
            {tips.show ? (
              <Todo
                title="Show the coffees that leave the most"
                text={`Put ${w.list(tips.show.names)} first on your page for a month, and see if more of them sell.${tips.show.ending?.on ? ` ${tips.show.ending.name} leaves more, but it runs out on ${w.monthDay(tips.show.ending.on)}.` : ""}`}
              >
                <ButtonLink look="second" small to={paths.shop(slug, "coffees")}>
                  Change the order
                </ButtonLink>
              </Todo>
            ) : null}
            {tips.bigger ? (
              <Todo
                title="Offer more coffees in a bigger bag"
                text={`${tips.bigger.example ? `One ${tips.bigger.example.label} ${tips.bigger.example.name} leaves ${w.usd(tips.bigger.example.left)} for one bag, one label, and one card payment. ` : ""}${w.list(tips.bigger.names)} only ${tips.bigger.names.length === 1 ? "comes" : "come"} in one size.`}
              >
                <ButtonLink look="second" small to={paths.shop(slug, "coffees")}>
                  Add a size
                </ButtonLink>
              </Todo>
            ) : null}
          </Todos>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
