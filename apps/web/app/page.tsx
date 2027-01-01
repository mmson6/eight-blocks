import { type Home, home, listRegularOrders, type OrderNow } from "@eightblocks/contracts";
import { placeOf } from "@eightblocks/core/live";
import { ButtonLink, Facts, Icon, Muted, Note, P, Section, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "../src/frames/site";
import { paths } from "../src/paths";
import { OpensSoon } from "../src/place/opens-soon";
import { PlaceButton } from "../src/place/place-button";
import { RegularLines } from "../src/regular/regular-lines";
import { ask } from "../src/server/api";
import { visitor } from "../src/server/visitor";
import { Cards } from "../src/shop/cards";
import { CoffeePhoto } from "../src/shop/picture";
import { RoasterRows, RoastRows } from "../src/shop/rows";
import { whenText } from "../src/shop/when-text";

export async function generateMetadata(): Promise<Metadata> {
  const { market } = await visitor();
  return {
    title: { absolute: `Fresh coffee from ${market.city} roasters, with the roast date | Eight Blocks` },
    alternates: { canonical: "/" },
    openGraph: { images: [paths.picture("city", [market.slug])] },
  };
}

/** The first page (Web 1.27 before we know where, 1.1 with a place, 1.2 for somebody who was here before). */
export default async function HomePage() {
  const { place, market, me, isOpen } = await visitor();
  if (!isOpen) return <OpensSoon />;
  const [page, regular] = await Promise.all([
    ask(home, { query: { market: market.slug, near: place?.slug } }),
    me ? ask(listRegularOrders, {}) : null,
  ]);
  const { today, slug } = page.market;
  const near = page.place?.name;
  const city = page.market.name;
  const { live } = page;
  const known =
    live !== null || page.again.length > 0 || page.ownRoasts || (regular?.regular.length ?? 0) > 0;

  return (
    <SitePage
      {...(known
        ? {}
        : {
            hero: (
              <img
                className="hero"
                src="/pictures/trio.jpg"
                alt="Three coffee bags and a cup in morning light"
                fetchPriority="high"
              />
            ),
          })}
    >
      <Stack gap={[60, 112]}>
        {live ? <LiveOrder live={live} /> : null}
        {known && !live ? (
          <section className="welcome welcome--known">
            <h1>Welcome back{me?.name ? `, ${w.firstName(me.name)}` : ""}.</h1>
            {me && me.points > 0 ? (
              <Link className="link welcome__points" href={paths.points}>
                {w.points(me.points)}
              </Link>
            ) : null}
          </section>
        ) : null}
        {known ? null : (
          <section className="welcome">
            <h1>{near ? "Fresh coffee from roasters near you." : `Fresh coffee from ${city} roasters.`}</h1>
            <div className="welcome__side">
              <P size={17} style={{ marginBottom: 22 }}>
                Every bag shows the day it was roasted, or the day it will be. Pick it up nearby or have it
                shipped.
              </P>
              <ButtonLink to={paths.coffees(slug)} spread full>
                <span>{near ? `Coffee near ${near}` : "See all coffee"}</span>
                <Icon name="arrow" stroke={1.8} />
              </ButtonLink>
            </div>
          </section>
        )}
        {page.runsOut ? <RunsOut out={page.runsOut} market={slug} today={today} /> : null}
        {page.taste ? (
          <Section
            title="For your taste"
            sub={`${w.taste(page.taste.family)}, ${w.TASTE_FROM[page.taste.from]}.`}
            more={{ label: "Change my answers", to: paths.taste() }}
          >
            <Cards coffees={page.taste.coffees} market={slug} today={today} slide />
          </Section>
        ) : null}
        {regular ? <RegularLines {...regular} /> : null}
        {near ? null : (
          <section className="band">
            <Stack gap={6}>
              <Title>Where are you?</Title>
              <P size={17}>Then the closest roasters come first. It stays on your phone or computer.</P>
            </Stack>
            <div className="row row--wrap" style={{ gap: 12 }}>
              <PlaceButton market={market} place={place} locate className="btn btn--second btn--full-phone">
                <Icon name="pin" size={18} />
                Use my location
              </PlaceButton>
              <PlaceButton market={market} place={place} className="btn btn--second btn--full-phone">
                Type a neighborhood
              </PlaceButton>
            </div>
          </section>
        )}
        {page.roasts.length > 0 ? (
          <Section
            title={
              page.ownRoasts
                ? "Your next roasts"
                : near
                  ? `Next roasts near ${near}`
                  : `Next roasts in ${city}`
            }
            sub={
              page.ownRoasts
                ? "Roasters you follow or have bought from."
                : near
                  ? "The three closest roasters who take orders here."
                  : "The next three in the whole city."
            }
          >
            <RoastRows roasts={page.roasts} market={slug} today={today} />
          </Section>
        ) : null}
        {known && !page.taste ? (
          <section className="band">
            <Stack gap={6}>
              <Title>What do you like?</Title>
              <P size={17}>Three questions, and the coffees you like come first.</P>
            </Stack>
            <ButtonLink to={paths.taste()} look="second" full="phone">
              Answer three questions
            </ButtonLink>
          </section>
        ) : null}
        {page.again.length > 0 ? (
          <Section title="Buy again">
            <div className="again">
              {page.again.map(({ coffee, boughtOn }) => (
                <div key={coffee.id} className="row" style={{ gap: 20 }}>
                  <CoffeePhoto photo={coffee.photo} name={coffee.name} className="again__photo" />
                  <Stack gap={4} className="grow">
                    <Text strong size={[17, 19]}>
                      {coffee.name}
                    </Text>
                    <Muted>{coffee.shop.name}</Muted>
                    <Muted>You bought it {w.monthDay(boughtOn, today)}</Muted>
                    <Muted>{whenText(coffee, today)}</Muted>
                    <div style={{ paddingTop: 10 }}>
                      <ButtonLink to={paths.coffee(slug, coffee.shop.slug, coffee.slug)} look="second" small>
                        Buy again, {w.price(coffee.priceCents)}
                      </ButtonLink>
                    </div>
                  </Stack>
                </div>
              ))}
            </div>
          </Section>
        ) : null}
        {page.ready.length > 0 ? (
          <Section
            title="Ready to pick up today"
            more={{ label: "See all", to: paths.coffees(slug, { when: "ready" }) }}
          >
            <Cards coffees={page.ready} market={slug} today={today} slide />
          </Section>
        ) : null}
        {page.week.length > 0 ? (
          <Section
            title="Roasting this week"
            more={{ label: "See all", to: paths.coffees(slug, { when: "week" }) }}
          >
            <Cards coffees={page.week} market={slug} today={today} slide />
          </Section>
        ) : null}
        <Section
          title={known ? "Roasters near you" : near ? `Roasters near ${near}` : `Roasters in ${city}`}
          {...(known
            ? page.firstOrderCents
              ? { sub: `Your first order at each new roaster is ${w.usd(page.firstOrderCents)} off.` }
              : {}
            : near
              ? {}
              : { sub: "Who takes orders here comes first, by the next roast." })}
          more={{ label: `All ${page.roastersInAll}`, to: paths.roasters(slug) }}
        >
          <RoasterRows roasters={page.roasters} market={slug} today={today} />
        </Section>
        {known ? null : (
          <section className="band band--large">
            <Stack gap={10}>
              <Title>Run a roastery?</Title>
              <P size={17}>Your own customers cost you nothing here. You pay only for the people we bring.</P>
            </Stack>
            <ButtonLink to={paths.forRoasteries} look="second" full="phone">
              How it works for roasteries
            </ButtonLink>
          </section>
        )}
      </Stack>
    </SitePage>
  );
}

/** "Your Guatemala Huehuetenango runs out around Sat, Apr 17" (Web 12.5). It stands there only while something can still be done. */
function RunsOut({
  out,
  market,
  today,
}: {
  readonly out: NonNullable<Home["runsOut"]>;
  readonly market: string;
  readonly today: string;
}) {
  const { coffee: c } = out;
  const shop = w.shortShop(c.shop.name);
  const it = out.same ? "it" : c.name;
  const how = c.ready
    ? out.openUntil
      ? `${shop} has ${out.same ? "some" : c.name} ready today, until ${w.time(out.openUntil, out.timeZone)}.`
      : `${shop} has ${out.same ? "some" : c.name} ready${out.get === "shipping" ? " to ship" : ""}.`
    : c.roast
      ? `${shop} roasts ${it} ${dayWord(c.roast.on, today)}. Order by ${w.dayAndTime(c.roast.orderBy, out.timeZone, today)}.`
      : "";
  return (
    <Note icon="cal" live={false} title={`Your ${out.name} runs out around ${w.day(out.on, today)}`}>
      <span>{how}</span>
      <div style={{ paddingTop: 8 }}>
        <ButtonLink to={paths.coffee(market, c.shop.slug, c.slug)} look="second" small>
          {out.same ? "Reorder" : "See it"}, {w.price(c.priceCents)}
        </ButtonLink>
      </div>
    </Note>
  );
}

type Live = NonNullable<Home["live"]>;
interface LiveWords {
  readonly over: string;
  readonly title: string;
  readonly detail: string;
  /** What was planned is not true anymore, so no day stands below. */
  readonly isOff?: boolean;
}
const coffeeOf = (o: Live): string =>
  o.more > 0 ? `${o.coffee} and ${w.count(o.more, "more", "more")}` : o.coffee;
/** What comes next, as it was planned. */
function planned(o: Live): string {
  if (o.get === "pickup" && o.pickupFrom)
    return `${o.shop}. Ready to pick up from ${w.dayAndTime(o.pickupFrom, o.timeZone, o.today)}.`;
  return o.arrives
    ? `${o.shop}. Arrives ${w.days(o.arrives.from, o.arrives.until)}.`
    : `${w.shortShop(o.shop)} tells you when it is ready.`;
}
const onItsWay =
  (says: string) =>
  (_: unknown, o: Live): LiveWords => ({
    over: "On the way",
    title: `Your ${coffeeOf(o)} is ${says}.`,
    detail: planned(o),
  });

const notRoasted = (now: unknown, o: Live): LiveWords => ({
  ...onItsWay("next")(now, o),
  ...(o.roastOn ? { title: `Your ${coffeeOf(o)} roasts ${dayWord(o.roastOn, o.today)}.` } : {}),
});

const LIVE: w.Says<OrderNow, [Live], LiveWords> = {
  do_not_drink: (_, o) => ({
    over: "Do not drink it",
    title: `Please do not drink your ${coffeeOf(o)}.`,
    detail: `${o.shop}. It is on its way to you. Open the order first.`,
    isOff: true,
  }),
  // Whoever says nothing takes what was planned.
  asks: (now, o) =>
    now.mayWait
      ? w.say(LIVE, now.meanwhile, o)
      : {
          over: "Please choose",
          title: `Something changed with your ${coffeeOf(o)}.`,
          detail: `${o.shop}. You choose how it goes on.`,
          isOff: true,
        },
  not_ready: (_, o) => ({
    over: "A little late",
    title: `Your ${coffeeOf(o)} ${o.get === "pickup" ? "is not ready" : "has not left"} yet.`,
    detail: `We asked ${w.shortShop(o.shop)}, and we email you the moment it ${o.get === "pickup" ? "stands on the shelf" : "leaves"}.`,
    isOff: true,
  }),
  new_time: (now, o) => w.say(LIVE, now.place, o),
  waits_for_address: notRoasted,
  from_the_shelf: onItsWay("roasted"),
  in_a_roast: notRoasted,
  roasted: onItsWay("roasted"),
  came_back: onItsWay("roasted"),
  ready: (_, o) => ({
    over: "Ready for you",
    title: `Your ${coffeeOf(o)} is ready.`,
    detail: o.holdUntil ? `${o.shop}. It waits for you until ${w.day(o.holdUntil, o.today)}.` : planned(o),
  }),
  stays_in_shop: (_, o) => ({
    over: "Please wait",
    title: `Your ${coffeeOf(o)} stays in the shop.`,
    detail: `${o.shop}. We look at its roast first, and we email you.`,
    isOff: true,
  }),
  on_its_way: onItsWay("on its way"),
  late_in_the_mail: (now, o) => ({
    ...onItsWay("late")(now, o),
    detail: `${o.shop}. ${now.now ? `USPS brings it ${w.onWhen(now.now, o.today)}` : `It was to come by ${w.day(now.was, o.today)}, and we watch it`}.`,
  }),
  goes_back: (now, o) => ({
    ...onItsWay(`on its way back to ${w.shortShop(o.shop)}`)(now, o),
    detail: "USPS could not deliver it. We email you the day it is there.",
  }),
  ...w.whenOver(onItsWay("with you")),
};

function LiveOrder({ live }: { readonly live: Live }) {
  const { today } = live;
  const { over, title, detail, isOff } = w.say(LIVE, live.state, live);
  const pickup = live.get === "pickup";
  const isToCome = placeOf(live.state).is === "in_a_roast";
  return (
    <section className="live">
      <Link href={paths.order(live.number)} aria-hidden="true" tabIndex={-1}>
        <CoffeePhoto photo={live.photo} name={live.coffee} className="live__photo" first />
      </Link>
      <div className="live__text">
        <Stack gap={8}>
          <Text strong tone="accent">
            {over}
          </Text>
          <h1>{title}</h1>
          <P size={17}>{detail}</P>
        </Stack>
        <Facts
          rows={[
            ["Ordered", w.day(live.orderedOn, today)],
            live.roastOn && !isOff ? [isToCome ? "Roasts" : "Roasted", w.day(live.roastOn, today)] : null,
            isOff
              ? null
              : pickup && live.pickupFrom && live.holdUntil
                ? [
                    "Pick up",
                    `${w.day(w.dayAt(live.pickupFrom, live.timeZone), today)} to ${w.day(live.holdUntil, today)}`,
                  ]
                : live.arrives
                  ? ["Arrives", w.daysInFull(live.arrives.from, live.arrives.until)]
                  : null,
          ]}
        />
        <div className="row row--wrap" style={{ gap: 12 }}>
          <ButtonLink to={paths.order(live.number)} full="phone">
            {live.state.is === "asks" && !live.state.mayWait ? "Choose" : "View order"}
          </ButtonLink>
          <ButtonLink to={paths.orders} look="second" full="phone">
            All orders
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

const homeAnswer = () => ask(home, { query: {} });
const dayWord = (on: string, today: string): string => {
  const hint = w.when(on, today);
  return hint === "today" || hint === "tomorrow" ? hint : `on ${w.nearDay(on, today)}`;
};
