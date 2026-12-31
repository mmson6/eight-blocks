import { getLot } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Halves,
  Inline,
  Muted,
  Note,
  Row,
  Stack,
  Table,
  Tiles,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { CorrectDelivery } from "../../../../../../src/numbers/correct-delivery";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Green coffee" };

const shortMonth = (day: string) => w.monthDay(day).split(" ")[0] ?? "";

/** One green coffee: what is there, what it cost, where it went (Web 16.6). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; lot: string }> }) {
  const { slug, lot } = await params;
  const here = `ahead/green/${lot}`;
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const l = await askForPage(getLot, { params: { shop: slug, id: lot } }, paths.shop(slug, here));
  const to = (page: string) => paths.shop(slug, page);
  const about = [
    l.harvest ? `Harvested ${l.harvest}` : "",
    l.code || l.supplier
      ? [l.code ? `Lot ${l.code}` : "", l.supplier ? `from ${l.supplier.name}` : ""].filter(Boolean).join(" ")
      : "",
  ].filter(Boolean);
  const t = l.trail;
  const gap = t?.countedLb != null && t.booksLb != null ? Math.round(t.countedLb - t.booksLb) : null;
  const change = l.bagChange;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      back="ahead/green"
      title={l.name}
      sub={about.length > 0 ? `${w.sentence(about.join(". "))}.` : undefined}
      actions={
        leads(work) ? (
          <>
            <ButtonLink look="second" small to={to("ahead/green/count")}>
              Count again
            </ButtonLink>
            <ButtonLink look="second" small to={to(`${here}/edit`)}>
              Edit
            </ButtonLink>
          </>
        ) : null
      }
    >
      <Stack gap={[40, 60]}>
        {l.onHandLb === null ? (
          <Note title="Nobody has counted it yet">
            <span>
              We do not know how much of it stands in your shop, so we cannot say how long it lasts.
            </span>
            {leads(work) ? (
              <span>
                <ButtonLink look="second" small to={to("ahead/green/count")}>
                  Count the shelf
                </ButtonLink>
              </span>
            ) : null}
          </Note>
        ) : (
          <Tiles
            tiles={[
              {
                name: "In the shop",
                value: `${l.onHandLb} lb`,
                sub: l.countedOn ? `Counted ${w.monthDay(l.countedOn)}` : "By the books, never counted",
              },
              { name: "A week", value: `${l.aWeekLb ?? 0} lb`, sub: "Expected, from the last 8 weeks" },
              {
                name: "Lasts until",
                value: l.lastsUntil ? w.monthDay(l.lastsUntil) : "Over a year",
                sub: l.isLast
                  ? "There is no more of it"
                  : l.orderBy
                    ? `Order by ${w.monthDay(l.orderBy)}`
                    : undefined,
              },
              {
                name: "You paid",
                value: l.centsPerLb === null ? "Not typed" : w.usd(l.centsPerLb),
                sub: l.centsPerLb === null ? "Say so with “Green arrived”" : "A pound, delivered",
              },
            ]}
          />
        )}
        {l.prices.length > 0 || t ? (
          <Halves>
            {l.prices.length > 0 ? (
              <ChartBox
                title="What you paid for a pound"
                sub={`Each time you bought ${l.word}`}
                note={
                  change && l.centsPerLb !== null && change.cents !== 0
                    ? `At ${w.usd(l.centsPerLb)} a 12 oz bag of ${change.coffee} costs you ${Math.abs(change.cents)}¢ ${change.cents < 0 ? "less" : "more"} in beans than in ${w.monthName(`${change.month}-01`, work.today)}.`
                    : null
                }
                table={
                  <Table
                    caption="What you paid for a pound"
                    columns={[
                      { name: "Arrived", width: "50%" },
                      { name: "A pound", right: true },
                    ]}
                    rows={[...l.prices].reverse().map((x) => ({
                      key: x.id,
                      cells: [w.monthDayYear(x.on), w.usd(x.centsPerLb)],
                    }))}
                  />
                }
              >
                <Columns
                  label={`Price of a pound of ${l.word}, each time you bought it`}
                  height={220}
                  unit="cents"
                  data={l.prices.map((x, i) => ({
                    value: x.centsPerLb,
                    label: shortMonth(x.on),
                    name: w.monthDayYear(x.on),
                    text: `${w.usd(x.centsPerLb)} a pound`,
                    strong: i === l.prices.length - 1,
                    ...(i === l.prices.length - 1 ? { over: w.usd(x.centsPerLb) } : {}),
                  }))}
                />
              </ChartBox>
            ) : null}
            {t ? (
              <Stack gap={12}>
                <Title>Where it went</Title>
                <Table
                  caption="Where it went"
                  columns={[
                    { name: "", width: "44%" },
                    { name: "lb", right: true },
                    { name: <span className="sr-only">About it</span> },
                  ]}
                  rows={[
                    {
                      name: `Bought ${w.monthDay(t.boughtOn)}`,
                      pounds: String(t.boughtLb),
                      about: [t.supplier, t.bags > 0 ? w.count(t.bags, "bag") : ""]
                        .filter(Boolean)
                        .join(", "),
                    },
                    { name: "Left from before", pounds: String(t.beforeLb), about: "" },
                    {
                      name: "Roasted since",
                      pounds: t.usedLb > 0 ? `−${t.usedLb}` : "0",
                      about: t.batches > 0 ? w.count(t.batches, "batch", "batches") : "",
                    },
                    t.countedOn && t.countedLb !== null
                      ? {
                          name: `Counted on ${w.monthDay(t.countedOn)}`,
                          pounds: String(t.countedLb),
                          about:
                            gap === null
                              ? ""
                              : gap === 0
                                ? "The same as the books"
                                : `${Math.abs(gap)} lb ${gap < 0 ? "less" : "more"} than the books`,
                        }
                      : { name: "By the books", pounds: String(t.nowLb), about: "Never counted since" },
                  ].map((r) => ({
                    key: r.name,
                    cells: [r.name, r.pounds, r.about],
                    phone: { title: r.name, sub: r.about, value: `${r.pounds} lb` },
                  }))}
                />
                <Muted>A small gap is normal: scales, spills, samples. We point it out from 5% on.</Muted>
              </Stack>
            ) : null}
          </Halves>
        ) : null}
        {l.prices.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>What arrived</Title>
            <Table
              caption="What arrived"
              columns={[
                { name: "Day", width: "34%" },
                { name: "Weight", right: true },
                { name: "A pound, delivered", right: true },
                { name: <span className="sr-only">Correct it</span>, right: true },
              ]}
              rows={[...l.prices].reverse().map((x) => {
                const correct = leads(work) ? (
                  <CorrectDelivery
                    key="correct"
                    shop={slug}
                    delivery={x}
                    name={`${l.word}, ${w.monthDay(x.on)}`}
                  />
                ) : null;
                const pounds = `${x.pounds.toLocaleString("en-US")} lb`;
                return {
                  key: x.id,
                  cells: [w.monthDayYear(x.on), pounds, w.usd(x.centsPerLb), correct],
                  phone: {
                    title: w.monthDayYear(x.on),
                    sub: `${pounds}, ${w.usd(x.centsPerLb)} a pound`,
                    action: correct,
                  },
                };
              })}
            />
          </Stack>
        ) : null}
        {l.into.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>Goes into</Title>
            <Table
              caption="Coffees made of it"
              columns={[
                { name: "Coffee", width: "36%" },
                { name: "Part" },
                { name: "A week" },
                { name: "Left per bag", right: true },
              ]}
              rows={l.into.map((c) => {
                const link = (
                  <Inline key="inline" to={to(`review/coffees/${c.id}`)}>
                    {c.name}
                  </Inline>
                );
                const part = c.shareBps >= 10_000 ? "All of it" : w.percent(c.shareBps);
                const left = c.left === null ? "" : w.usd(c.left);
                return {
                  key: c.id,
                  cells: [link, part, `${c.aWeekLb} lb of green`, left],
                  phone: {
                    title: link,
                    sub: `${part}, ${c.aWeekLb} lb of green a week`,
                    value: left,
                    ...(left ? { under: "left per bag" } : {}),
                  },
                };
              })}
            />
          </Stack>
        ) : null}
        {!l.isLast && leads(work) && l.onHandLb !== null ? (
          <Row>
            <ButtonLink look="second" to={paths.shop(slug, "ahead/green/order", { lot: l.id })}>
              Order more
            </ButtonLink>
          </Row>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
