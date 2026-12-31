import { getRoaster, type RoasterPage } from "@eightblocks/contracts";
import {
  ButtonLink,
  Crumbs,
  Facts,
  Icon,
  Inline,
  Muted,
  Note,
  OnComputer,
  P,
  PageTitle,
  Panel,
  Section,
  SmallTitle,
  Split,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { cache } from "react";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { visitor } from "../../../../src/server/visitor";
import { Cards } from "../../../../src/shop/cards";
import { FollowButton } from "../../../../src/shop/follow-button";
import { roasterSays, roasterTitle } from "../../../../src/shop/found";
import { GoesNearby, ListingSeen, OutLink } from "../../../../src/shop/listing-seen";
import { PlaceMap } from "../../../../src/shop/map";
import { RememberShop } from "../../../../src/shop/own-link";
import { RoasterRows, RoastRow } from "../../../../src/shop/rows";
import { Seller } from "../../../../src/shop/seller";
import { RoasterData } from "../../../../src/shop/structured-data";
import { TellMe } from "../../../../src/shop/tell-me";
import { Warnings } from "../../../../src/shop/warnings";
import { whereText } from "../../../../src/shop/when-text";

interface Props {
  readonly params: Promise<{ market: string; slug: string }>;
  readonly searchParams: Promise<{ readonly by?: string | string[]; readonly qr?: string | string[] }>;
}
const load = cache(async (market: string, slug: string) => {
  const { place } = await visitor();
  return askForPage(
    getRoaster,
    { params: { shop: slug }, query: { near: place?.slug } },
    paths.roaster(market, slug),
  );
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const r = await load(p.market, p.slug);
  return {
    title: roasterTitle(r),
    description: roasterSays(r),
    alternates: { canonical: paths.roaster(r.market.slug, r.slug) },
    openGraph: { images: [paths.picture("roaster", [r.market.slug, r.slug])] },
  };
}

/** The page of a roastery that is here (Web 1.11, 1.24), or of one that has not joined (1.15). */
export default async function RoasterSite({ params, searchParams }: Props) {
  const p = await params;
  const { by, qr } = await searchParams;
  const r = await load(p.market, p.slug);
  const { me } = await visitor();
  const photo = r.photos[0];
  const under = (page: React.ReactNode) =>
    r.warnings.length > 0 ? (
      <Stack gap={[24, 40]}>
        <Warnings warnings={r.warnings} today={r.market.today} />
        {page}
      </Stack>
    ) : (
      page
    );
  if (r.kind === "listing") {
    return (
      <SitePage on="Roasters">
        {under(<Listing roaster={r} email={me?.email ?? null} />)}
        <RoasterData roaster={r} />
      </SitePage>
    );
  }
  return (
    <SitePage
      on="Roasters"
      bagBar
      {...(photo
        ? {
            hero: (
              <img
                className={r.away ? "hero hero--shop hero--away" : "hero hero--shop"}
                src={photo.url}
                alt={photo.alt}
                fetchPriority="high"
              />
            ),
          }
        : {})}
    >
      {typeof by === "string" ? <RememberShop name={by} how={qr ? "qr" : "link"} /> : null}
      {under(r.away ? <Away roaster={r} email={me?.email ?? null} /> : <Shop roaster={r} />)}
      <RoasterData roaster={r} />
    </SitePage>
  );
}

const roastDaysText = (r: RoasterPage): string => {
  const days = r.roastDays;
  if (days.length >= 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d)))
    return days.length === 7 ? "Every day" : "Monday to Friday";
  return w.list(days.map(w.weekdayLong));
};

function Shop({ roaster: r }: { readonly roaster: RoasterPage }) {
  const { today, slug: market } = r.market;
  const short = w.shortShop(r.name);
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
  const firstReady = r.ready[0];
  return (
    <Stack gap={[48, 96]}>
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
              here={paths.roaster(market, r.slug)}
            />
            {r.firstOrderCents ? (
              <Text strong tone="accent" size={15}>
                {w.usd(r.firstOrderCents)} off your first order here
              </Text>
            ) : null}
          </div>
        </Stack>
        <div className="shop-top__facts">
          <Facts
            rows={[
              r.pickup ? ["Pick up", r.street] : null,
              r.week.length > 0
                ? [
                    "Open",
                    <Lines
                      key="open"
                      lines={[...w.openingHours(r.week), ...w.singleDayLines(r.otherDays, today)]}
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
      </section>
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
          {short} has no roast planned. Follow them, and you hear when there is one.
        </Note>
      ) : null}
      {plan.length > 0 ? (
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
      ) : null}
      {r.counterItems.length > 0 ? (
        <Section title="At the counter" sub="Only in the shop.">
          <Facts
            rows={r.counterItems.map((c): [string, string] => [
              c.name,
              `${c.isFrom ? "from " : ""}${w.price(c.priceCents)}`,
            ])}
          />
        </Section>
      ) : null}
      {r.photos[1] ? (
        <section className="story">
          <img className="photo story__photo" src={r.photos[1].url} alt={r.photos[1].alt} loading="lazy" />
          <Stack gap={14} className="grow">
            <Title>About {short}</Title>
            {r.since ? (
              <Muted>
                On Eight Blocks since {w.monthName(r.since)} {r.since.slice(0, 4)}
              </Muted>
            ) : null}
          </Stack>
        </section>
      ) : null}
      <Seller seller={r.seller} name={r.name} concern={paths.concern(market, r.slug)} />
    </Stack>
  );
}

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

const Lines = ({ lines }: { readonly lines: readonly (string | null)[] }) => (
  <>
    {lines.filter(Boolean).map((l) => (
      <span key={l} style={{ display: "block" }}>
        {l}
      </span>
    ))}
  </>
);

function Away({ roaster: r, email }: { readonly roaster: RoasterPage; readonly email: string | null }) {
  const { today, slug: market } = r.market;
  return (
    <Stack gap={[40, 80]}>
      <Stack gap={[14, 20]}>
        <PageTitle>{r.name}</PageTitle>
        <Text tone="muted" size={[16, 18]}>
          {whereText(r.area?.name ?? r.town, r.miles)}
        </Text>
        <div style={{ maxWidth: 640 }}>
          <Note
            live={false}
            title={r.away?.until ? `Back on ${w.longDay(r.away.until)}` : "They take a break"}
          >
            {r.away?.why ? `${w.withDot(w.sentence(r.away.why.trim()))} ` : ""}You can order again when they
            are back. Orders you already placed are not affected.
          </Note>
        </div>
        {r.id ? (
          <div style={{ maxWidth: 640 }}>
            <TellMe
              wish={{ about: "roastery_back", roasteryId: r.id }}
              button="Tell me when they are back"
              email={email}
              to={`/${market}/told`}
            />
          </div>
        ) : null}
      </Stack>
      {r.nearby.length > 0 ? (
        <Section title="Order nearby today" more={{ label: "See all", to: paths.coffees(market) }}>
          <RoasterRows roasters={r.nearby} market={market} today={today} />
        </Section>
      ) : null}
      <Seller seller={r.seller} name={r.name} concern={paths.concern(market, r.slug)} />
    </Stack>
  );
}

function Listing({ roaster: r, email }: { readonly roaster: RoasterPage; readonly email: string | null }) {
  const { today, slug: market } = r.market;
  const short = w.shortShop(r.name);
  // Somebody has said that it is theirs, and keeps it. It takes no orders here.
  const kept = r.confirmedOn !== null;
  return (
    <Stack gap={[40, 72]}>
      <ListingSeen slug={r.slug} />
      <Stack gap={14}>
        <OnComputer>
          <Crumbs
            path={[
              { name: "Roasters", to: paths.roasters(market) },
              ...(r.area ? [{ name: r.area.name, to: paths.area(market, r.area.slug) }] : []),
              { name: r.name },
            ]}
          />
        </OnComputer>
        <PageTitle>{r.name}</PageTitle>
        <Text tone="muted" size={[17, 19]}>
          {[whereText(r.area?.name ?? r.town, r.miles), kept ? null : "Not on Eight Blocks yet"]
            .filter(Boolean)
            .join(". ")}
          .
        </Text>
        {r.story ? (
          <P size={[17, 19]} style={{ maxWidth: 560 }}>
            {r.story}
          </P>
        ) : null}
      </Stack>
      {r.photos.length > 0 ? (
        <div className={r.photos.length > 1 ? "kept-photos kept-photos--two" : "kept-photos"}>
          {r.photos.slice(0, 2).map((p) => (
            <img key={p.url} className="photo" src={p.url} alt={p.alt} />
          ))}
        </div>
      ) : null}
      <Split
        width={380}
        gap={[40, 88]}
        side={
          <Stack gap={24}>
            {r.at ? (
              <PlaceMap
                label={`Where ${r.name} is`}
                className="map--small"
                zoomButtons={false}
                pins={[{ id: r.slug, at: r.at, name: r.name, label: short }]}
              />
            ) : null}
            {kept ? null : (
              <Panel>
                <Stack gap={10}>
                  <SmallTitle as="h2">Is this your roastery?</SmallTitle>
                  <P>Claim this page to correct it, add photos, and take orders.</P>
                  <div style={{ paddingTop: 4 }}>
                    <ButtonLink to={paths.claim(r.slug)} look="second" small>
                      Claim this page
                    </ButtonLink>
                  </div>
                </Stack>
              </Panel>
            )}
            <Muted as="p">
              Something wrong here? <Inline to={paths.wrong(market, r.slug)}>Tell us.</Inline> We fix it
              within two working days
              {kept ? "." : ", and take the page down the same day if the roastery asks."}
            </Muted>
          </Stack>
        }
      >
        <Stack gap={[40, 72]}>
          <Stack gap={16}>
            <Title>Tell me when I can order here</Title>
            <P size={17}>We email you once, on the day they open on Eight Blocks.</P>
            <TellMe
              wish={{ about: "listing_opens", listing: r.slug }}
              button="Tell me"
              email={email}
              to={`/${market}/told?roaster=${r.slug}`}
            />
          </Stack>
          <Section title={kept ? "Good to know" : "What we know"}>
            <Stack gap={14}>
              <Facts
                rows={[
                  r.street ? ["Address", [r.street, r.town].filter(Boolean).join(", ")] : null,
                  r.week.length > 0 ? ["Hours", <Lines key="h" lines={w.openingHours(r.week)} />] : null,
                  r.sellsOnline !== null
                    ? ["Sells", r.sellsOnline ? "Online and in its cafe" : "In its cafe only"]
                    : null,
                  r.prices
                    ? ["Price of a bag", `${w.price(r.prices.from)} to ${w.price(r.prices.until)}`]
                    : null,
                  r.freeShippingFromCents
                    ? ["Free shipping", `Over ${w.price(r.freeShippingFromCents)} on their site`]
                    : null,
                  r.roastNote ? ["Roasting", r.roastNote] : null,
                  r.phone ? ["Phone", w.phoneNumber(r.phone)] : null,
                  r.instagram
                    ? [
                        "Instagram",
                        <Inline key="i" to={`https://www.instagram.com/${encodeURIComponent(r.instagram)}/`}>
                          @{r.instagram}
                        </Inline>,
                      ]
                    : null,
                ]}
              />
              <Muted>
                {r.confirmedOn
                  ? `The roastery keeps this page up to date, since ${w.monthDayYear(r.confirmedOn)}.`
                  : `Public information${r.checkedOn ? `, checked ${w.monthDayYear(r.checkedOn)}` : ""}.`}
              </Muted>
              {r.website ? (
                <div>
                  <OutLink slug={r.slug} to={r.website}>
                    Go to their website <Icon name="out" size={18} />
                  </OutLink>
                </div>
              ) : null}
            </Stack>
          </Section>
          {r.nearby.length > 0 ? (
            <Section title="Order today nearby">
              <GoesNearby slug={r.slug}>
                <RoasterRows roasters={r.nearby} market={market} today={today} />
              </GoesNearby>
            </Section>
          ) : null}
        </Stack>
      </Split>
    </Stack>
  );
}
