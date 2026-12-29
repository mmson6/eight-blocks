import { type CoffeeCard, type Home, home } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture, Thumb } from "@eightblocks/phone/kit/coffee";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { openMenu } from "@eightblocks/phone/kit/menu";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useFindMe } from "../area/use-find-me";
import { BagSign } from "../kit/tops";
import { FromUs } from "../me/from-us";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { OneCoffee } from "./coffee-grid";
import { useCoffeeMenu } from "./coffee-menu";
import { Filters } from "./filters";
import { NextRoasts } from "./next-roasts";
import { byText, roasterSays } from "./words";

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
      sub={
        area?.name ?? page.data?.place?.name ?? (page.data ? `All of ${page.data.market.city}` : undefined)
      }
      subTo={paths.area}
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
      <FromUs />
      <Filters />
      <Loaded of={page} needs="The shop">
        {(data) => (
          <>
            {area ? null : <NoArea />}
            <Everything data={data} />
          </>
        )}
      </Loaded>
    </Page>
  );
}

/** Nobody has said where they are, so all of the city stands here (App 10.7). */
function NoArea() {
  const me = useFindMe();
  return (
    <Card gap={12}>
      <Box row gap={14}>
        <Icon name="arrow" size={26} />
        <Box flex gap={4}>
          <T k="row" w={600}>
            Choose an area to see who is close.
          </T>
          {me.says ? (
            <T k="small" tone="soft">
              {me.says}
            </T>
          ) : null}
        </Box>
      </Box>
      <Box row gap={8} wrap>
        <Button small narrow to={paths.area}>
          Choose
        </Button>
        <Button small narrow kind="soft" onPress={me.locate} busy={me.busy}>
          Use location
        </Button>
      </Box>
    </Card>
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
      <NextRoasts data={data} />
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
function LargeCoffee({ coffee: c, until }: { readonly coffee: CoffeeCard; readonly until: string }) {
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
