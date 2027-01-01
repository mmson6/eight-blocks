import type { RoasterPage } from "@eightblocks/contracts";
import { Facts, Muted, Note, P, PageTitle, Section, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { Cards } from "./cards";
import { FollowButton } from "./follow-button";
import { RoastRow } from "./rows";
import { whereText } from "./when-text";

/** What an owner would call the parts of their page. Each stands by itself, so a shop can have them in another order one day. */
interface Part {
  readonly roaster: RoasterPage;
}

/** The name, the story, and how to hear from them. The picture stands above it, as wide as the page. */
export const Story = ({ roaster: r }: Part) => (
  <section className="shop-top">
    <Stack gap={[12, 18]} className="grow">
      <PageTitle>{r.name}</PageTitle>
      <Text tone="muted" size={[16, 18]}>
        {whereText(r.area?.name ?? r.town, r.miles)}
      </Text>
      {r.story ? (
        <P size={[17, 19]} style={{ maxWidth: 560 }}>
          {r.story}
        </P>
      ) : null}
      <div className="row row--wrap" style={{ gap: 12, paddingTop: 6 }}>
        <FollowButton
          shop={r.slug}
          name={r.name}
          following={r.following}
          here={paths.roaster(r.market.slug, r.slug)}
        />
        {r.firstOrderCents ? (
          <Text strong tone="accent" size={15}>
            {w.usd(r.firstOrderCents)} off your first order here
          </Text>
        ) : null}
      </div>
    </Stack>
    <Hours roaster={r} />
  </section>
);

/** When the door is open, how the coffee gets to you, and when they roast. */
const Hours = ({ roaster: r }: Part) => (
  <div className="shop-top__facts">
    <Facts
      rows={[
        r.pickup ? ["Pick up", r.street] : null,
        r.week.length > 0
          ? [
              "Open",
              <Lines
                key="open"
                lines={[...w.openingHours(r.week), ...w.singleDayLines(r.otherDays, r.market.today)]}
              />,
            ]
          : null,
        r.pickupNote ? ["Good to know", r.pickupNote] : null,
        r.ships
          ? [
              "Shipping",
              <Lines
                key="ship"
                lines={[
                  `USPS${r.shippingCents !== null ? `, from ${w.usd(r.shippingCents)}` : ""}`,
                  r.freeShippingFromCents ? `Free over ${w.price(r.freeShippingFromCents)}` : null,
                ]}
              />,
            ]
          : ["Shipping", "Pickup only"],
        r.roastDays.length > 0 ? ["Roasts", roastDaysText(r)] : null,
        ...r.closedDays.map((c): [string, string] => ["Closed", w.daysInFull(c.from, c.until)]),
      ]}
    />
  </div>
);

/** What can be ordered: bags that are ready, and what comes out of the next roasts. */
export function Coffees({ roaster: r }: Part) {
  const { today, slug: market } = r.market;
  const firstReady = r.ready[0];
  return (
    <>
      {r.ready.length > 0 && firstReady?.ready ? (
        <Section
          title="Ready now"
          sub={
            r.ready.every((c) => c.ready === firstReady.ready)
              ? `Roasted ${w.day(firstReady.ready, today)}.`
              : "Roasted in the last few days."
          }
        >
          <Cards
            coffees={r.ready}
            market={market}
            today={today}
            onMenu
            cols={Math.max(2, Math.min(4, r.ready.length))}
          />
        </Section>
      ) : null}
      {r.fromRoasts.length > 0 ? (
        <Section title="From the next roasts" sub={closesText(r)}>
          <Cards coffees={r.fromRoasts} market={market} today={today} onMenu cols={4} />
        </Section>
      ) : null}
      {r.ready.length + r.fromRoasts.length === 0 ? (
        <Note title="Nothing to order right now." live={false}>
          {w.shortShop(r.name)} has no roast planned. Follow them, and you hear when there is one.
        </Note>
      ) : null}
    </>
  );
}

export function Roasts({ roaster: r }: Part) {
  const { today, slug: market } = r.market;
  // Whoever roasts nearly every day would fill the page. The next two stand there, the others behind a button.
  const many = r.roastDays.length >= 3;
  const plan = many ? r.plan.slice(0, 2) : r.plan;
  const others = r.plan.slice(plan.length);
  const roastRow = (line: RoasterPage["plan"][number]) => (
    <RoastRow
      key={line.orderBy + line.on}
      small
      to={
        line.coffees[0] ? paths.coffee(market, r.slug, line.coffees[0].slug) : paths.roaster(market, r.slug)
      }
      on={line.on}
      orderBy={line.orderBy}
      timeZone={r.timeZone}
      today={today}
      title={w.count(line.coffees.length, "coffee")}
      coffees={line.coffees.map((c) => c.name)}
      photos={line.coffees.flatMap((c) => c.photo ?? []).slice(0, 2)}
    />
  );
  if (plan.length === 0) return null;
  return (
    <Section
      title="Roast schedule"
      sub={
        many
          ? `Roasts ${roastDaysText(r)}. Order before the time shown and your coffee goes in that roast.`
          : `Every ${roastDaysText(r)}. Order before the time shown and your coffee goes in that roast.`
      }
    >
      <div>{plan.map(roastRow)}</div>
      {others.length > 0 ? (
        <details className="fold">
          <summary>
            {others.length === 1 ? "One more" : `${w.sentence(w.numberWord(others.length))} more`} until{" "}
            {w.monthDay(others.at(-1)?.on ?? today)}
          </summary>
          <div>{others.map(roastRow)}</div>
        </details>
      ) : null}
    </Section>
  );
}

export const AtTheCounter = ({ roaster: r }: Part) =>
  r.counterItems.length > 0 ? (
    <Section title="At the counter" sub="Only in the shop.">
      <Facts
        rows={r.counterItems.map((c): [string, string] => [
          c.name,
          `${c.isFrom ? "from " : ""}${w.price(c.priceCents)}`,
        ])}
      />
    </Section>
  ) : null;

export const About = ({ roaster: r }: Part) =>
  r.photos[1] ? (
    <section className="story">
      <img className="photo story__photo" src={r.photos[1].url} alt={r.photos[1].alt} loading="lazy" />
      <Stack gap={14} className="grow">
        <Title>About {w.shortShop(r.name)}</Title>
        {r.since ? (
          <Muted>
            On Eight Blocks since {w.monthName(r.since)} {r.since.slice(0, 4)}
          </Muted>
        ) : null}
      </Stack>
    </section>
  ) : null;

const roastDaysText = (r: RoasterPage): string => {
  const days = r.roastDays;
  if (days.length >= 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d)))
    return days.length === 7 ? "Every day" : "Monday to Friday";
  return w.list(days.map(w.weekdayLong));
};

/** When all roasts close at the same hour, one sentence says it for all. */
function closesText(r: RoasterPage): string {
  const [first] = r.plan;
  if (!first) return "";
  const time = w.time(first.orderBy, r.timeZone);
  const sameTime = r.plan.every((l) => w.time(l.orderBy, r.timeZone) === time);
  const dayBefore = r.plan.every((l) => w.dayAt(l.orderBy, r.timeZone) < l.on);
  return sameTime
    ? `Orders close at ${time}${dayBefore ? " the day before" : " on the roast day"}.`
    : "Each roast says until when you can order.";
}

/** One below the other. */
export const Lines = ({ lines }: { readonly lines: readonly (string | null)[] }) => (
  <>
    {lines.filter(Boolean).map((l) => (
      <span key={l} style={{ display: "block" }}>
        {l}
      </span>
    ))}
  </>
);
