import type { AnswerOf, getLot } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Inline,
  Muted,
  Note,
  Stack,
  Table,
  Tiles,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { CorrectDelivery } from "./correct-delivery";

// The parts of the page of one green coffee (Web 16.6).

type Lot = AnswerOf<typeof getLot>;

/** `count`: the page on which somebody counts it, for whoever may. */
export function HowMuch({ lot: l, count }: { readonly lot: Lot; readonly count: string | null }) {
  if (l.onHandLb === null)
    return (
      <Note title="Nobody has counted it yet">
        <span>We do not know how much of it stands in your shop, so we cannot say how long it lasts.</span>
        {count ? (
          <span>
            <ButtonLink look="second" small to={count}>
              Count the shelf
            </ButtonLink>
          </span>
        ) : null}
      </Note>
    );
  const order = l.orderBy ? `Order by ${w.monthDay(l.orderBy)}` : undefined;
  const paid =
    l.centsPerLb === null
      ? { value: "Not typed", sub: "Say so with “Green arrived”" }
      : { value: w.usd(l.centsPerLb), sub: "A pound, delivered" };
  return (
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
          sub: l.isLast ? "There is no more of it" : order,
        },
        { name: "You paid", ...paid },
      ]}
    />
  );
}

/** What another price makes of one bag, in beans. */
function onABag({ bagChange: change, centsPerLb }: Lot, today: string): string | null {
  if (!change || change.cents === 0 || centsPerLb === null) return null;
  const more = `${Math.abs(change.cents)}¢ ${change.cents < 0 ? "less" : "more"}`;
  return `At ${w.usd(centsPerLb)} a 12 oz bag of ${change.coffee} costs you ${more} in beans than in ${w.monthName(`${change.month}-01`, today)}.`;
}
export function PricesPaid({ lot: l, today }: { readonly lot: Lot; readonly today: string }) {
  const last = l.prices.at(-1);
  return (
    <ChartBox
      title="What you paid for a pound"
      sub={`Each time you bought ${l.word}`}
      note={onABag(l, today)}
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
        data={l.prices.map((x) => ({
          value: x.centsPerLb,
          label: w.monthDay(x.on).split(" ")[0] ?? "",
          name: w.monthDayYear(x.on),
          text: `${w.usd(x.centsPerLb)} a pound`,
          strong: x === last,
          ...(x === last ? { over: w.usd(x.centsPerLb) } : {}),
        }))}
      />
    </ChartBox>
  );
}

type Trail = NonNullable<Lot["trail"]>;
function countedRow(t: Trail) {
  if (!t.countedOn || t.countedLb === null)
    return { name: "By the books", pounds: String(t.nowLb), about: "Never counted since" };
  const gap = t.booksLb === null ? null : Math.round(t.countedLb - t.booksLb);
  const about =
    gap === 0
      ? "The same as the books"
      : gap && `${Math.abs(gap)} lb ${gap < 0 ? "less" : "more"} than the books`;
  return {
    name: `Counted on ${w.monthDay(t.countedOn)}`,
    pounds: String(t.countedLb),
    about: about ?? "",
  };
}
export function WhereItWent({ trail: t }: { readonly trail: Trail }) {
  const rows = [
    {
      name: `Bought ${w.monthDay(t.boughtOn)}`,
      pounds: String(t.boughtLb),
      about: [t.supplier, t.bags > 0 && w.count(t.bags, "bag")].filter(Boolean).join(", "),
    },
    { name: "Left from before", pounds: String(t.beforeLb), about: "" },
    {
      name: "Roasted since",
      pounds: t.usedLb > 0 ? `−${t.usedLb}` : "0",
      about: t.batches > 0 ? w.count(t.batches, "batch", "batches") : "",
    },
    countedRow(t),
  ];
  return (
    <Stack gap={12}>
      <Title>Where it went</Title>
      <Table
        caption="Where it went"
        columns={[
          { name: "", width: "44%" },
          { name: "lb", right: true },
          { name: <span className="sr-only">About it</span> },
        ]}
        rows={rows.map((r) => ({
          key: r.name,
          cells: [r.name, r.pounds, r.about],
          phone: { title: r.name, sub: r.about, value: `${r.pounds} lb` },
        }))}
      />
      <Muted>A small gap is normal: scales, spills, samples. We point it out from 5% on.</Muted>
    </Stack>
  );
}

export function Arrivals({
  lot: l,
  shop,
  mayCorrect,
}: {
  readonly lot: Lot;
  readonly shop: string;
  readonly mayCorrect: boolean;
}) {
  return (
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
          const correct = mayCorrect ? (
            <CorrectDelivery key="correct" shop={shop} delivery={x} name={`${l.word}, ${w.monthDay(x.on)}`} />
          ) : null;
          const day = w.monthDayYear(x.on);
          const pounds = `${x.pounds.toLocaleString("en-US")} lb`;
          return {
            key: x.id,
            cells: [day, pounds, w.usd(x.centsPerLb), correct],
            phone: { title: day, sub: `${pounds}, ${w.usd(x.centsPerLb)} a pound`, action: correct },
          };
        })}
      />
    </Stack>
  );
}

export const GoesInto = ({ lot, shop }: { readonly lot: Lot; readonly shop: string }) => (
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
      rows={lot.into.map((c) => {
        const link = (
          <Inline key="inline" to={paths.shop(shop, `review/coffees/${c.id}`)}>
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
);
