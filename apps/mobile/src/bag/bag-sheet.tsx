import { type Bag, type BagLine, type BagShop, home, listAddresses } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Stepper } from "@eightblocks/phone/kit/pick";
import { Press } from "@eightblocks/phone/kit/press";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { useWallet } from "../platform/pay";
import { CoffeeGrid } from "../shop/coffee-grid";
import { bagNow, changeBag, changeLine, MOST_OF_ONE, useBag } from "./bag";
import { accepted, changeSays, howMany, isOdd } from "./changed";
import { useCheckedBag } from "./checked";
import { BagSums, partsOf } from "./sums";

/** The bag (App 4.1 to 4.4, 4.25): what is in it, how each shop hands it over, and what it costs. */
export function BagSheet() {
  const wish = useBag();
  const page = useCheckedBag();
  if (wish.lines.length === 0) return <EmptyBag />;
  const odd = page.data?.lines.filter(isOdd) ?? [];
  return (
    <Sheet title="Your bag" tall>
      <Loaded of={page}>
        {(bag) => (
          <>
            {odd.length > 0 ? <Changes bag={bag} odd={odd} /> : null}
            {bag.shops.map((s) => (
              <OneShop key={s.shop.id} at={s} bag={bag} />
            ))}
            {bag.shops.length > 0 ? (
              <BagSums
                parts={partsOf(bag)}
                totalCents={bag.beforeTaxCents}
                name="Before tax"
                withTax={false}
              />
            ) : null}
            <Ways bag={bag} isOdd={odd.length > 0} />
          </>
        )}
      </Loaded>
    </Sheet>
  );
}

function EmptyBag() {
  const here = useHere();
  const page = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: here !== null },
  );
  const ready = page.data?.ready ?? [];
  return (
    <Sheet title="Your bag" tall>
      <Box gap={6}>
        <T k="heroSmall">Nothing in here yet.</T>
        {ready.length > 0 ? (
          <T k="body" tone="soft">
            These are roasted and ready today.
          </T>
        ) : null}
      </Box>
      {page.data ? <CoffeeGrid coffees={ready.slice(0, 6)} today={page.data.market.today} /> : null}
      {ready.length === 0 ? <Button to={paths.shop}>See the coffees</Button> : null}
    </Sheet>
  );
}

/** What is different from what somebody saw, and one button to go on. */
function Changes({ bag, odd }: { readonly bag: Bag; readonly odd: readonly BagLine[] }) {
  const go = useGo();
  return (
    <Box gap={12}>
      <T k="body" tone="soft">
        {howMany(odd.length)}
      </T>
      <Rows inset={80}>
        {odd.map((l) => {
          const says = changeSays(l, bag.today);
          if (!says) return null;
          const { seller, coffeeSlug } = l;
          return (
            <Row
              key={`${l.variantId}${l.grind}${l.from}`}
              strong
              picture={<Thumb look={l.look} />}
              title={says.title}
              sub={says.text}
              hasWords
              control={
                says.takes ? (
                  <Button kind="soft" small narrow onPress={() => changeBag((b) => accepted(b, bag, l))}>
                    {says.takes}
                  </Button>
                ) : says.looks && seller && coffeeSlug ? (
                  <Button kind="soft" small narrow onPress={() => go(paths.coffee(seller.slug, coffeeSlug))}>
                    {says.looks}
                  </Button>
                ) : undefined
              }
            />
          );
        })}
      </Rows>
    </Box>
  );
}

function Ways({ bag, isOdd: hasChanged }: { readonly bag: Bag; readonly isOdd: boolean }) {
  const go = useGo();
  const me = useMe();
  const wallet = useWallet();
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });
  const kept = bag.lines.filter((l) => l.problem === null);
  if (hasChanged)
    return (
      <Box gap={8}>
        {kept.length > 0 ? (
          <Button onPress={() => changeBag((b) => accepted(b, bag))}>
            {kept.length === 1
              ? `Keep the ${w.shortCoffee(kept[0]?.name ?? "")}`
              : `Keep the other ${kept.length}`}
          </Button>
        ) : null}
        <Button kind="plain" onPress={() => changeBag((b) => ({ ...b, lines: [] }))}>
          Empty the bag
        </Button>
      </Box>
    );
  // Whoever is signed in has a name and an address here, so it is one press and a glance.
  const isKnown =
    Boolean(me?.name) &&
    (bag.shops.every((s) => s.get === "pickup") || (saved.data?.addresses.length ?? 0) > 0);
  if (wallet && isKnown)
    return (
      <Box gap={8}>
        <Button kind="dark" onPress={() => go(paths.payNow)} testID="wallet">
          {`Pay with ${wallet}`}
        </Button>
        <Button kind="plain" onPress={() => go(paths.checkout)} testID="checkout">
          Other ways to pay
        </Button>
      </Box>
    );
  return (
    <Button onPress={() => go(paths.checkout)} testID="checkout">
      Check out
    </Button>
  );
}

function OneShop({ at: s, bag }: { readonly at: BagShop; readonly bag: Bag }) {
  const mine = new Set(s.orders.flatMap((o) => o.variantIds));
  return (
    <Rows title={s.shop.name} inset={94}>
      {[
        ...bag.lines.flatMap((l, at) =>
          l.shopId === s.shop.id && mine.has(l.variantId)
            ? [<Line key={`${l.variantId}${l.grind}${l.from}`} line={l} at={at} />]
            : [],
        ),
        ...s.orders.map((o) => {
          const how = howSays(s, o, bag.today);
          return (
            <Row
              key={o.part}
              icon={s.get === "pickup" ? "shop" : "truck"}
              sign={s.get === "pickup" ? "blue" : "brown"}
              title={how.title}
              sub={how.sub}
              to={paths.bagHow(s.shop.id)}
            />
          );
        }),
      ]}
    </Rows>
  );
}

/** "Pick up from Wed, Apr 21" and where, or "Ship home, by Tue, Apr 20" and for how much. */
export function howSays(
  s: BagShop,
  o: BagShop["orders"][number],
  today: string,
): { readonly title: string; readonly sub: string } {
  if (s.get === "shipping")
    return {
      title: o.arrives ? `Ship home, by ${w.day(o.arrives.until, today)}` : "Ship home",
      sub:
        o.shippingCents === 0
          ? "USPS, free"
          : `USPS, ${w.usd(o.shippingCents)}${o.untilFreeShippingCents ? `. ${w.usd(o.untilFreeShippingCents)} more and it is free` : ""}`,
    };
  const on = o.pickupFrom ? w.dayAt(o.pickupFrom, s.shop.timeZone) : null;
  return {
    title: on === today ? "Pick up today" : on ? `Pick up from ${w.day(on, today)}` : "Pick up",
    sub: `${w.shortShop(s.shop.name)}, ${s.shop.address}. Free`,
  };
}

/** One coffee in the bag. Pushed to the left it goes, and can be taken back. */
function Line({ line: l, at }: { readonly line: BagLine; readonly at: number }) {
  const { c, large } = useLook();
  const go = useGo();
  const name = w.shortCoffee(l.name);
  const remove = () => {
    const before = bagNow();
    feel.tick();
    changeBag((b) => changeLine(b, at, { quantity: 0 }));
    say({ text: `${name} removed`, action: { name: "Undo", run: () => changeBag(() => before) } });
  };
  const size = [l.size, l.grinds.length > 0 ? w.grind(l.grind).toLowerCase() : null]
    .filter(Boolean)
    .join(", ");
  const many = (
    <Stepper
      value={l.quantity}
      least={0}
      most={MOST_OF_ONE}
      what={l.name}
      onChange={(quantity) => (quantity === 0 ? remove() : changeBag((b) => changeLine(b, at, { quantity })))}
    />
  );
  return (
    <ReanimatedSwipeable
      friction={1.6}
      rightThreshold={56}
      overshootRight={false}
      renderRightActions={() => (
        <Press
          onPress={remove}
          label={`Remove ${l.name}`}
          testID="drawer"
          style={{
            width: 96,
            backgroundColor: "#D93A2F",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <Icon name="trash" size={22} color="#FFFFFF" />
          <T k="tiny" w={600} color="#FFFFFF">
            Remove
          </T>
        </Press>
      )}
    >
      <Box row gap={14} px={16} py={12} bg={c.card}>
        <Press
          onPress={() =>
            l.seller && l.coffeeSlug ? go(paths.coffee(l.seller.slug, l.coffeeSlug)) : undefined
          }
          label={l.name}
        >
          <Thumb look={l.look} size={64} />
        </Press>
        <Box flex gap={6}>
          <Box row={!large} spread="between" gap={large ? 0 : 12} at="start">
            <T w={byOs(600, 500)} flex={!large}>
              {name}
            </T>
            <T sums>{w.usd(l.priceCents * l.quantity)}</T>
          </Box>
          <Box row={!large} spread="between" gap={isIphone ? 12 : 8}>
            <Press
              to={paths.bagLine(at)}
              label={`${size}. Change ${l.name}`}
              style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}
            >
              <T k="small" tone="soft" style={{ flexShrink: 1 }}>
                {size}
              </T>
              <Icon name="down" size={14} color={c.soft} stroke={2.2} />
            </Press>
            {many}
          </Box>
        </Box>
      </Box>
    </ReanimatedSwipeable>
  );
}
