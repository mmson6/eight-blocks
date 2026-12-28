import { type CoffeeCard, type Home, home } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useAsk } from "../api/query";
import { Box } from "../kit/box";
import { BagPicture, RoastTile, Thumb } from "../kit/coffee";
import { Loaded } from "../kit/loaded";
import { openMenu } from "../kit/menu";
import { Page } from "../kit/page";
import { Press } from "../kit/press";
import { Round } from "../kit/round";
import { Row, Rows } from "../kit/rows";
import { Section, Strip } from "../kit/section";
import { On, T } from "../kit/text";
import { BagSign } from "../kit/tops";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { OneCoffee } from "./coffee-grid";
import { useCoffeeMenu } from "./coffee-menu";
import { Filters } from "./filters";
import { byText, roasterSays, stateOf } from "./words";

/** The shop (App 3.1): what roasts next, large, then everything else that can be had. */
export function ShopScreen() {
  const here = useHere();
  const [area] = useArea();
  const page = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: here !== null },
  );
  return (
    <Page
      title="Shop"
      sub={area?.name ?? page.data?.place?.name ?? page.data?.market.city}
      leave="none"
      isTab
      onRefresh={page.refetch}
      right={
        <>
          <Round icon="map" label="Map" to={paths.map} />
          <BagSign />
          {isIphone ? null : <Round icon="search" label="Search" to={paths.search} />}
        </>
      }
    >
      <Filters />
      <Loaded of={page}>{(data) => <Everything data={data} />}</Loaded>
    </Page>
  );
}

/** The coffees of the very next roasts: all that are roasted on that day. */
function nextOnes(
  week: readonly CoffeeCard[],
): { readonly on: string; readonly coffees: readonly CoffeeCard[] } | null {
  const days = week.flatMap((c) => (c.roast ? [c.roast.on] : [])).sort();
  const on = days[0];
  return on ? { on, coffees: week.filter((c) => c.roast?.on === on).slice(0, 8) } : null;
}

function Everything({ data }: { readonly data: Home }) {
  const { today } = data.market;
  const next = nextOnes(data.week);
  const zoneOf = (shop: string) =>
    data.roasts.find((r) => r.shop.id === shop)?.timeZone ?? data.roasts[0]?.timeZone ?? "UTC";
  return (
    <>
      {next ? (
        <Section title={`Roasting ${w.when(next.on, today)}`}>
          <Strip snap={byOs(300, 304)}>
            {next.coffees.map((c) => (
              <LargeCoffee
                key={c.id}
                coffee={c}
                today={today}
                until={
                  c.roast
                    ? `Order ${lower(byText(c.roast.orderBy, zoneOf(c.shop.id), today)).replace(" today", "")}`
                    : ""
                }
              />
            ))}
          </Strip>
        </Section>
      ) : null}
      {data.ready.length > 0 ? (
        <Section title="Ready now" all={paths.coffees({ when: "ready" })}>
          <Strip>
            {data.ready.map((c) => (
              <OneCoffee key={c.id} coffee={c} today={today} width={166} />
            ))}
          </Strip>
        </Section>
      ) : null}
      {data.taste && data.taste.coffees.length > 0 ? (
        <Section title={w.taste(data.taste.family)} all={paths.coffees({ taste: data.taste.family })}>
          <Strip>
            {data.taste.coffees.map((c) => (
              <OneCoffee key={c.id} coffee={c} today={today} width={166} />
            ))}
          </Strip>
        </Section>
      ) : null}
      {data.roasts.length > 0 ? (
        <Section title={data.ownRoasts ? "Next roasts" : "Next roasts near you"}>
          <Strip gap={10}>
            {data.roasts.map((r, i) => (
              <RoastTile
                key={r.shop.id}
                weekday={w.weekdayName(r.on)}
                date={w.dayNumber(r.on)}
                shop={w.shortShop(r.shop.name)}
                until={byText(r.orderBy, r.timeZone, today)}
                look={r.look}
                to={paths.roaster(r.shop.slug)}
                isNext={i === 0}
              />
            ))}
          </Strip>
        </Section>
      ) : null}
      {data.roasters.length > 0 ? (
        <Section title="Roasters" all={paths.roasters} allSays={`All ${data.roastersInAll}`}>
          <Rows>
            {data.roasters.map((r) => (
              <Row key={r.slug} title={r.name} sub={roasterSays(r, today)} to={paths.roaster(r.slug)} />
            ))}
          </Rows>
        </Section>
      ) : null}
    </>
  );
}
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A coffee as large as a page of a magazine. */
function LargeCoffee({
  coffee: c,
  today,
  until,
}: {
  readonly coffee: CoffeeCard;
  readonly today: string;
  readonly until: string;
}) {
  const { text } = useLook();
  const menu = useCoffeeMenu();
  const field = fieldOf(c.look.color);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.coffee(c.shop.slug, c.slug)}
        onHold={() => openMenu({ items: menu(c), picture: <Thumb look={c.look} size={220} /> })}
        round={byOs(34, 28)}
        label={`${c.name}, ${c.shop.name}, ${w.price(c.priceCents)}, ${stateOf(c, today)}. ${until}`}
        style={{
          width: byOs(300, 304),
          height: 390 * Math.min(text, 1.2),
          backgroundColor: field.field,
          overflow: "hidden",
        }}
      >
        <Box style={{ position: "absolute", left: 0, right: 0, bottom: -34, alignItems: "center" }}>
          <BagPicture look={c.look} height={300} />
        </Box>
        <Box px={20} pt={18} gap={2}>
          <T k="small" tone="soft" w={600}>
            {until}
          </T>
          <T k="heroSmall">{c.name}</T>
        </Box>
      </Press>
    </On>
  );
}
