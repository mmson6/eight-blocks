import type { HowItGoes } from "@eightblocks/contracts";
import {
  AGAIN_WITHIN_DAYS,
  LARGEST_OVER_DAYS,
  LAST_DAYS,
  MARKS,
  NEAR_MILES,
  NEW_CUSTOMER_COST,
  type OurShare,
} from "@eightblocks/core/live";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Figure,
  Line,
  Lines,
  Muted,
  Row,
  Stack,
  State,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";

export function CityChips({
  cities,
  on,
}: {
  readonly cities: HowItGoes["cities"];
  readonly on: string | null;
}) {
  if (cities.length < 2) return null;
  return (
    <Row gap={10} wrap as="nav" aria-label="Which city">
      {[{ slug: null, name: "All cities" }, ...cities].map((c) => (
        <ButtonLink
          key={c.name}
          look={on === c.slug ? "chosen" : "chip"}
          small
          to={paths.admin("numbers", { city: c.slug ?? undefined })}
        >
          {c.name}
        </ButtonLink>
      ))}
    </Row>
  );
}

type Verdict = HowItGoes["orders"];
const SAYS: Readonly<Record<Verdict, ReactNode>> = {
  good: <State tone="good">Good</State>,
  look: <State>In between</State>,
  worry: <State tone="look">A warning</State>,
  too_few: <State>Too few to say</State>,
};

const ORDERS: Readonly<Record<Verdict, string>> = {
  good: "More than the week before.",
  look: "Not more than the week before. That alone says nothing.",
  worry:
    "Not one of the last three weeks was better than the one before them. Call five people who bought once, and ask why they did not come back.",
  too_few: "With so few orders nobody can say whether it grows.",
};

/** Orders and new people of eight whole weeks. */
export function OrdersByWeek({ page }: { readonly page: HowItGoes }) {
  const last = page.weeks.at(-1);
  return (
    <ChartBox
      title="Orders each week"
      sub={
        <>
          {SAYS[page.orders]} {ORDERS[page.orders]}
        </>
      }
      table={
        <Table
          caption="Orders each week"
          columns={[
            { name: "Week" },
            { name: "Orders", right: true },
            { name: "Coffee sold", right: true },
            { name: "New people", right: true },
          ]}
          rows={page.weeks.map((x) => ({
            key: x.from,
            cells: [w.weekName(x.from, x.until), x.orders, w.whole(x.coffeeCents), x.newCustomers],
          }))}
        />
      }
      note={
        last && last.newCustomers > 0
          ? `Last week ${w.count(last.newCustomers, "person bought", "people bought")} for the first time. Divide what you paid for ads that week by this number: ${w.whole(NEW_CUSTOMER_COST.good)} or less for each is good, more than ${w.whole(NEW_CUSTOMER_COST.worry)} is too much.`
          : "Nobody bought for the first time last week."
      }
    >
      <Columns
        label="Orders each week"
        unit="count"
        left={40}
        data={page.weeks.map((x, i) => ({
          name: w.weekName(x.from, x.until),
          label: w.monthDay(x.from),
          value: x.orders,
          text: `${w.count(x.orders, "order")}, ${w.whole(x.coffeeCents)} of coffee`,
          ...(i === page.weeks.length - 1 ? { strong: true, over: String(x.orders) } : {}),
        }))}
      />
    </ChartBox>
  );
}

interface Says {
  readonly name: string;
  /** What was counted, in one sentence with both numbers. */
  readonly counted: (part: number, of: number) => string;
  /** What to do when it is a warning. */
  readonly whatToDo: string;
}
const people = (n: number) => w.count(n, "person", "people");
const says = (largest: string | null): Readonly<Record<OurShare, Says>> => ({
  again: {
    name: "They come back",
    counted: (part, of) =>
      `Of ${people(of)} whose first order was two to four months ago, ${part} ordered again within ${AGAIN_WITHIN_DAYS} days.`,
    whatToDo:
      "They try it once and then go to the shop directly. Give them a reason to stay: regular orders, points, a coffee they cannot find by themselves.",
  },
  on_time: {
    name: "Ready on time",
    counted: (part, of) =>
      `Of ${w.count(of, "order")} due in the last ${LAST_DAYS} days, ${part} were ready in time.`,
    whatToDo: "Look which shops it is, under Problems, and call them this week.",
  },
  nearby_pickup: {
    name: "People nearby pick it up",
    counted: (part, of) =>
      `Of ${w.count(of, "order")} from people within ${NEAR_MILES} miles of the shop, ${part} were picked up and not shipped. Whoever picks up counts as near.`,
    whatToDo: "A box costs money and two days. Look whether the pickup hours fit people who work.",
  },
  stops: {
    name: "Regular orders that stopped",
    counted: (part, of) =>
      `Of ${w.count(of, "regular order")} that ran ${LAST_DAYS} days ago, ${part} have stopped since.`,
    whatToDo:
      "Ask the last ten why. Mostly there is too much coffee at home, and every two weeks should be every four.",
  },
  largest_shop: {
    name: "The largest shop",
    counted: (part, of) =>
      `${largest ?? "One shop"} had ${part} of ${w.count(of, "order")} in ${LARGEST_OVER_DAYS} days.`,
    whatToDo:
      "Then it is that roastery's shop and not a marketplace. The next two roasteries are worth more than the next hundred customers.",
  },
});
/** "30% or more is good, under 20% is a warning." The marks stand in the core, and nowhere else. */
function marksSay(share: OurShare): string {
  const { good, worry } = MARKS[share];
  const [from, to] = [w.percentShort(good), w.percentShort(worry)];
  return good > worry
    ? `${from} or more is good, under ${to} is a warning.`
    : `${from} or less is good, more than ${to} is a warning.`;
}

/** Five shares. Each says what was counted, where good begins, and what to do when it is not. */
export function OurShares({ page }: { readonly page: HowItGoes }) {
  const words = says(page.largestShop);
  return (
    <Stack gap={12} as="section">
      <Title>Five more to look at</Title>
      <Lines label="Five more to look at">
        {(Object.keys(words) as OurShare[]).map((key) => {
          const { part, of, bps, verdict } = page.shares[key];
          const s = words[key];
          return (
            <Line
              key={key}
              title={s.name}
              sub={
                <>
                  {of === 0 ? "Nothing to count yet." : s.counted(part, of)} {marksSay(key)}
                  {verdict === "worry" ? <strong> {s.whatToDo}</strong> : null}
                </>
              }
              value={
                <Stack gap={6} style={{ alignItems: "flex-end" }}>
                  <Figure size={24}>{bps === null ? "–" : w.percentShort(bps)}</Figure>
                  {SAYS[verdict]}
                </Stack>
              }
            />
          );
        })}
      </Lines>
      <Muted as="p" size={14}>
        Counted from orders that went through us. What the shops sell elsewhere, and what they keep, is closed
        to us.
      </Muted>
    </Stack>
  );
}
