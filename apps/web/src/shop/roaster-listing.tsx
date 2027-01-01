import type { RoasterPage } from "@eightblocks/contracts";
import {
  ButtonLink,
  Crumbs,
  Facts,
  Icon,
  Inline,
  Muted,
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
import { paths } from "../paths";
import { GoesNearby, ListingSeen, OutLink } from "./listing-seen";
import { PlaceMap } from "./map";
import { Lines } from "./roaster-page";
import { RoasterRows } from "./rows";
import { TellMe } from "./tell-me";
import { whereText } from "./when-text";

/** A page in our list, of a roastery that takes no orders here. */
export function Listing({
  roaster: r,
  email,
}: {
  readonly roaster: RoasterPage;
  readonly email: string | null;
}) {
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
              to={paths.told(market, r.slug)}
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
