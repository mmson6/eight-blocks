import { type CoffeeSheet, setCoffeeState } from "@eightblocks/contracts";
import { paths as onTheWeb } from "@eightblocks/contracts/paths";
import { isOnPage } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { TOP_ROUND } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND, Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSpot } from "../kit/beside";
import { type Cover, Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { useRoom, useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { bagIsLost, readyBags, renewCoffees, standsSo, useCoffee, useCoffees } from "./coffees";

/** One coffee, and what a shop changes most (5.2). */
export function CoffeePage({ id = "" }: { readonly id?: string }) {
  const of = useCoffee(id);
  const { data: list } = useCoffees();
  const { work } = useShop();
  // The list knows its name and its color already.
  const known = of.data ?? list?.coffees.find((c) => c.id === id);
  const cover = useCover(
    known ? { name: known.name, look: known.look, says: standsSo(known, work.today) } : null,
  );
  return (
    <Pane home={paths.coffees} gap={12} long tall onRefresh={renewCoffees} cover={cover}>
      <Loaded of={of} needs="This coffee">
        {(c) => <About key={c.id} coffee={c} />}
      </Loaded>
    </Pane>
  );
}

/** Its name and its bag on its color. The page lies over the end of it. */
function useCover(
  c: { readonly name: string; readonly look: CoffeeSheet["look"]; readonly says: string } | null,
): Cover | undefined {
  const { width, large } = useLook();
  const insets = useSafeAreaInsets();
  const shape = useShape();
  const scale = useScale();
  const room = useRoom();
  const spot = useSpot();
  if (!c) return undefined;
  const isPhone = shape === "phone";
  const field = fieldOf(c.look.color);
  const height = (isPhone ? insets.top + 262 : room.top + 268 * scale) + TOP_ROUND;
  const bag = isPhone ? 200 : 268 * scale;
  // Beside it there would be no room for a long name in very large letters.
  const hasBag = !(large && isPhone);
  const size = isPhone ? 30 : 54 * scale;
  const left = isPhone
    ? byOs(20, 16)
    : 40 * scale + (spot?.how === "full" || shape === "upright" ? room.left : 0);
  // Its country in the first line, and what makes it different below it.
  const name =
    w.shortCoffee(c.name) === c.name
      ? c.name
      : c.name.replace(w.shortCoffee(c.name), `\n${w.shortCoffee(c.name)}`).replace(/\s+\n/, "\n");
  return {
    height,
    isDark: field.ink === "#FFFFFF",
    shown: (
      <On field={field}>
        <View style={{ minHeight: height, backgroundColor: field.field, overflow: "hidden" }}>
          {hasBag ? (
            <View
              aria-hidden
              pointerEvents="none"
              style={{
                position: "absolute",
                right: isPhone ? 6 : 40 * scale,
                bottom: TOP_ROUND - bag * 0.12,
              }}
            >
              <BagPicture look={c.look} height={bag} />
            </View>
          ) : null}
          <Box
            gap={6}
            style={{
              paddingTop: isPhone ? insets.top + byOs(56, 66) : room.top + (spot?.leave ? 62 : 14),
              paddingBottom: TOP_ROUND + 14,
              paddingLeft: left,
              paddingRight: hasBag ? 0 : left,
              width: isPhone ? (hasBag ? width * 0.66 : width) : "68%",
            }}
          >
            <T
              k="h1"
              // On a tablet it is as large as a headline already.
              maxFontSizeMultiplier={isPhone ? 1.6 : 1.2}
              style={{ fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * byOs(0.03, 0.02) }}
            >
              {name}
            </T>
            <T k="body" tone="soft">
              {c.says}
            </T>
          </Box>
        </View>
      </On>
    ),
  };
}

function About({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop, work, can } = useShop();
  const isPhone = useShape() === "phone";
  const ready = readyBags(c);
  const main = w.mainSize(c);
  if (!isOnPage(c.state)) return can.manager ? <NotOnSale coffee={c} /> : <OnlyTheOwner />;
  const isOff = c.state.is !== "on_sale";
  const first = (
    <>
      <Big
        icon="tag"
        title={isOff ? "Sell it again" : "Sold out"}
        sub={isOff ? "It is sold out now" : "For one roast, or longer"}
        to={paths.soldOut(c.id)}
      />
      <Big
        icon="bag"
        title="Ready bags"
        sub={ready > 0 ? `${ready} on the shelf` : "Roasted extra?"}
        to={paths.readyBags(c.id)}
      />
    </>
  );
  const second = (
    <>
      <Big icon="dollar" title="Price" sub={main ? w.usd(main.cents) : "Not set"} to={paths.price(c.id)} />
      <Big
        icon="camera"
        title="Photo"
        sub={bagIsLost(c) ? "Take it once more" : "And its color"}
        to={paths.photo(c.id)}
      />
    </>
  );
  return (
    <>
      {c.warnings.length > 0 && can.manager ? (
        <Hint icon="warning" shade="amber">
          {c.warnings.map((x) => w.COFFEE_WARNINGS[x]).join(" ")}
        </Hint>
      ) : null}
      {isPhone && can.manager ? (
        <>
          <Box row at="stretch" gap={12}>
            {first}
          </Box>
          <Box row at="stretch" gap={12}>
            {second}
          </Box>
        </>
      ) : (
        <Box row at="stretch" gap={12}>
          {first}
          {can.manager ? second : null}
        </Box>
      )}
      {can.manager ? (
        <>
          <Rows inset={62}>
            <Row
              title="Taste and origin"
              sub={tasteOf(c)}
              picture={<Tile icon="leaf" />}
              to={paths.details(c.id)}
            />
            <Row
              title={roastedOn(c)}
              sub={
                c.maxBags ? `At most ${w.count(c.maxBags, "bag")} per roast` : "As many bags as people order"
              }
              picture={<Tile icon="flame" />}
              to={paths.details(c.id)}
            />
            <Row
              title="See it as customers do"
              picture={<Tile icon="info" />}
              to={paths.ours(onTheWeb.coffee(work.market.slug, shop, c.slug))}
            />
          </Rows>
          <Counts coffee={c} />
        </>
      ) : (
        <>
          <Card gap={4}>
            <T k="row" w={600}>
              {tasteOf(c)}
            </T>
            <T k="rowSub" tone="soft">
              {[
                `${roastedOn(c)}.`,
                c.next && c.next.bags > 0
                  ? `${w.sentence(w.count(c.next.bags, "bag"))} ${c.next.bags === 1 ? "is" : "are"} ordered for ${w.onDay(c.next.on, work.today)}.`
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
            </T>
          </Card>
          <OnlyTheOwner />
        </>
      )}
    </>
  );
}

const OnlyTheOwner = () => (
  <Hint icon="lock">
    {`Only the owner and the manager change prices, photos and words. They do it on their own phone or ${byOs("iPad", "tablet")}.`}
  </Hint>
);

/** "Fruity and bright. Jasmine, peach" */
const tasteOf = (c: CoffeeSheet): string =>
  [c.taste ? w.taste(c.taste) : null, w.sentence(c.notes.join(", ")) || c.origin]
    .filter(Boolean)
    .join(". ") || "Nothing is written yet";
/** "Roasted on Tuesdays" */
export function roastedOn(c: CoffeeSheet): string {
  const days = c.allDays.filter((d) => c.days.includes(d.id)).map((d) => d.weekday);
  if (days.length === 0) return "No roast day yet";
  return `Roasted on ${w.list([...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => `${w.weekdayLong(d)}s`))}`;
}

function Counts({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  if (c.sold.bags === 0) return null;
  const two = [
    { name: "Sold here so far", says: w.count(c.sold.bags, "bag") },
    ...(c.again ? [{ name: "Would buy it again", says: `${c.again.yes} of ${c.again.of}` }] : []),
  ];
  return (
    <Card>
      <Box row at="start" gap={16}>
        {two.map((x) => (
          <Box key={x.name} flex gap={2}>
            <T k="small" tone="soft">
              {x.name}
            </T>
            <T k="h2">{x.says}</T>
          </Box>
        ))}
      </Box>
    </Card>
  );
}

/** One thing to do, as large as a thumb. */
function Big({
  icon,
  title,
  sub,
  to,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly sub: string;
  readonly to: Href;
}) {
  const { c } = useLook();
  return (
    <Press
      to={to}
      feel="card"
      round={CARD_ROUND}
      style={{
        flex: 1,
        minHeight: 104,
        backgroundColor: c.card,
        padding: 16,
        justifyContent: "space-between",
        gap: 10,
      }}
    >
      <Icon name={icon} size={24} color={c.link} stroke={2} />
      <Box gap={1}>
        <T k="row" w={600}>
          {title}
        </T>
        <T k="rowSub" tone="soft">
          {sub}
        </T>
      </Box>
    </Press>
  );
}

/** A draft: what it still needs, and then one tap. One from the archive comes back as a draft. */
function NotOnSale({ coffee: c }: { readonly coffee: CoffeeSheet }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const isArchived = c.state.is === "archived";
  const turn = () =>
    run(async () => {
      await ask(setCoffeeState, {
        params: { shop, id: c.id },
        body: { state: isArchived ? "draft" : "on_sale" },
      });
      await renewCoffees();
      feel.done();
      say(isArchived ? "It is a draft again." : `${w.shortCoffee(c.name)} is on sale.`);
    });
  return (
    <>
      {isArchived ? (
        <T k="body">It is off your page. Whoever bought it still sees it in their orders.</T>
      ) : c.missing.length > 0 ? (
        <Rows title="Still missing" inset={62}>
          {c.missing.map((m) => (
            <Row
              key={m}
              title={w.COFFEE_NEEDS[m]}
              picture={<Tile icon="warning" shade="amber" />}
              to={
                m === "price"
                  ? paths.price(c.id)
                  : m === "organic_certificate"
                    ? paths.web(`/coffees/${c.id}`)
                    : paths.details(c.id)
              }
            />
          ))}
        </Rows>
      ) : (
        <T k="body">Nothing is missing. It can go on sale.</T>
      )}
      <Wrong>{wrong}</Wrong>
      <Button busy={busy} off={!isArchived && c.missing.length > 0} onPress={() => void turn()}>
        {isArchived ? "Bring it back" : "Put it on sale"}
      </Button>
      <Rows inset={62}>
        <Row
          title="Price"
          sub={c.sizes[0] ? w.usd(c.sizes[0].cents) : "Not set"}
          picture={<Tile icon="dollar" />}
          to={paths.price(c.id)}
        />
        <Row
          title="Photo, and its color"
          sub={bagIsLost(c) ? "Take it once more, in front of a plain wall" : undefined}
          picture={<Tile icon="camera" />}
          to={paths.photo(c.id)}
        />
        <Row
          title="Taste, origin and roast days"
          sub={tasteOf(c)}
          picture={<Tile icon="leaf" />}
          to={paths.details(c.id)}
        />
      </Rows>
    </>
  );
}
