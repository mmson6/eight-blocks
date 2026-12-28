import {
  type Bag,
  type CoffeePage,
  getCoffee,
  listAddresses,
  lookAtBag,
  type ShelfBag,
} from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { ask } from "../api/ask";
import { useAsk } from "../api/query";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { BagPicture } from "../kit/coffee";
import { Loaded, Waiting } from "../kit/loaded";
import { Choices, Stepper } from "../kit/pick";
import { Row, Rows, Sums } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { T } from "../kit/text";
import { fieldOf } from "../look/colors";
import { useHere, useMe } from "../me/visitor";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { useWallet } from "../platform/pay";
import { finishedBag } from "../shelf/finished-kept";
import { useShelf } from "../shelf/use-shelf";
import { bagsIn, changeBag, EMPTY, MOST_OF_ONE, useBag, withLine, withShop } from "./bag";
import { asked } from "./checked";
import { asWish, type Picked, picked } from "./pick";

type Last = NonNullable<ShelfBag["last"]>;

/** The same coffee once more, as it was the last time (App 3.21). Everything can be changed right here. */
export function BuyAgainSheet() {
  const { shop, coffee, bag } = useLocalSearchParams<{ shop: string; coffee: string; bag?: string }>();
  const here = useHere();
  const shelf = useShelf();
  const page = useAsk(getCoffee, { params: { shop, coffee }, query: { near: here?.near } }, { keep: true });
  const c = page.data;
  const bags = shelf.data?.bags ?? [];
  const known =
    bags.find((b) => b.id === bag) ?? finishedBag(bag) ?? bags.find((b) => b.coffee?.id === c?.id);
  const last = known?.last ?? null;
  if (!c)
    return (
      <Sheet title="Buy again" tall>
        <Loaded of={page} shape={<Waiting />}>
          {() => null}
        </Loaded>
      </Sheet>
    );
  return <Again key={c.id} coffee={c} last={last} />;
}

interface Mine {
  readonly sizeId?: string;
  readonly grind?: string;
  readonly quantity?: number;
  readonly get?: "pickup" | "shipping";
}

function Again({ coffee: c, last }: { readonly coffee: CoffeePage; readonly last: Last | null }) {
  const [mine, setMine] = useState<Mine>({});
  const [open, setOpen] = useState<"size" | "grind" | "get" | null>(null);
  const change = (next: Mine) => setMine((m) => ({ ...m, ...next }));
  const offers = [
    ...(c.shop.pickup ? ["pickup" as const] : []),
    ...(c.shop.ships ? ["shipping" as const] : []),
  ];
  const wants = mine.get ?? last?.get;
  const get = offers.find((g) => g === wants) ?? offers[0] ?? "pickup";
  const pick = picked(
    c,
    {
      ...(mine.sizeId || last ? { sizeId: mine.sizeId ?? last?.variantId ?? "" } : {}),
      ...(mine.grind || last ? { grind: mine.grind ?? last?.grind ?? "" } : {}),
      quantity: mine.quantity ?? last?.quantity ?? 1,
    },
    last?.grind,
  );
  const sums = useSums(c, pick, get);
  const { today } = c.market;
  const toggle = (what: "size" | "grind" | "get") => () => setOpen(open === what ? null : what);
  if (c.problem) return <NotNow coffee={c} last={last} />;
  return (
    <Sheet title={last ? "Buy again" : "Buy it"} tall footer={<Ways coffee={c} pick={pick} get={get} />}>
      <Which coffee={c} pick={pick} last={last} today={today} />
      <Rows>
        <Unfold
          title="Size"
          end={pick.size?.label ?? ""}
          isOpen={open === "size"}
          onPress={c.sizes.length > 1 ? toggle("size") : undefined}
        >
          <Choices
            label="Size"
            options={c.sizes.map((s) => ({
              key: s.variantId,
              name: `${s.label}, ${w.price(s.priceCents)}`,
            }))}
            value={pick.size?.variantId ?? null}
            onChange={(sizeId) => change({ sizeId })}
          />
        </Unfold>
        <Unfold
          title="Grind"
          end={w.sentence(w.grind(pick.grind))}
          isOpen={open === "grind"}
          onPress={(pick.size?.grinds.length ?? 0) > 1 ? toggle("grind") : undefined}
        >
          <Choices
            label="Grind"
            options={(pick.size?.grinds ?? []).map((g) => ({ key: g, name: w.sentence(w.grind(g)) }))}
            value={pick.grind}
            onChange={(grind) => change({ grind })}
          />
        </Unfold>
        <Row
          title="How many"
          control={
            <Stepper
              value={pick.quantity}
              most={MOST_OF_ONE}
              onChange={(quantity) => change({ quantity })}
              what={c.name}
            />
          }
        />
        <HowItComes
          get={get}
          offers={offers}
          sums={sums.data}
          today={today}
          isOpen={open === "get"}
          onPress={offers.length > 1 ? toggle("get") : undefined}
          onChange={(next) => change({ get: next })}
        />
      </Rows>
      {sums.data ? <Costs bag={sums.data} quantity={pick.quantity} /> : null}
    </Sheet>
  );
}

function Which({
  coffee: c,
  pick,
  last,
  today,
}: {
  readonly coffee: CoffeePage;
  readonly pick: Picked;
  readonly last: Last | null;
  readonly today: string;
}) {
  const state =
    pick.from === "shelf" && pick.day
      ? `Ready, roasted ${w.day(pick.day, today)}`
      : c.roast
        ? `Roasts ${w.when(c.roast.on, today)}`
        : null;
  return (
    <Box row gap={16}>
      <Box w={92} h={108} round={22} at="center" spread="center" bg={fieldOf(c.look.color).field} aria-hidden>
        <BagPicture look={c.look} height={98} />
      </Box>
      <Box flex gap={2}>
        <T k="card">{c.name}</T>
        <T k="small" tone="soft">
          {c.shop.name}
        </T>
        {state ? (
          <T k="small" w={600}>
            {state}
          </T>
        ) : null}
        {last ? (
          <T k="small" tone="soft">
            {`Last time: ${w.grind(last.grind)}, ${last.get === "shipping" ? "shipped" : "picked up"}`}
          </T>
        ) : null}
      </Box>
    </Box>
  );
}

/** One line, and its choice below it. A sheet of an iPhone lets no menu lie above it. */
function Unfold({
  title,
  end,
  isOpen,
  onPress,
  children,
}: {
  readonly title: string;
  readonly end: string;
  readonly isOpen: boolean;
  /** Without it there is only one way. */
  readonly onPress: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <View>
      <Row title={title} end={end} onPress={onPress} />
      {isOpen ? (
        <Box px={14} pb={14}>
          {children}
        </Box>
      ) : null}
    </View>
  );
}

type Get = "pickup" | "shipping";
function HowItComes({
  get,
  offers,
  sums,
  today,
  isOpen,
  onPress,
  onChange,
}: {
  readonly get: Get;
  readonly offers: readonly Get[];
  readonly sums: Bag | undefined;
  readonly today: string;
  readonly isOpen: boolean;
  readonly onPress: (() => void) | undefined;
  readonly onChange: (get: Get) => void;
}) {
  const me = useMe();
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });
  const home = saved.data?.addresses[0];
  const at = sums?.shops[0];
  const o = at?.orders[0];
  const end =
    get === "shipping"
      ? home
        ? w.shorten(home.street, 24)
        : "Your address"
      : o?.pickupFrom && at
        ? `From ${w.dayAndTime(o.pickupFrom, at.shop.timeZone, today)}`
        : "At the counter";
  return (
    <Unfold title={get === "shipping" ? "Ship to" : "Pick up"} end={end} isOpen={isOpen} onPress={onPress}>
      <Choices
        label="How you get it"
        options={offers.map((g) => ({ key: g, name: g === "pickup" ? "Pick up" : "Ship home" }))}
        value={get}
        onChange={onChange}
      />
    </Unfold>
  );
}

const shippingOf = (bag: Bag): number => bag.shippingCents;
function Costs({ bag, quantity }: { readonly bag: Bag; readonly quantity: number }) {
  return (
    <Sums
      lines={[
        { name: w.count(quantity, "bag"), amount: w.usd(bag.coffeeCents) },
        ...(bag.discountCents > 0
          ? [{ name: "First order here", amount: `−${w.usd(bag.discountCents)}`, tone: "link" as const }]
          : []),
        ...(shippingOf(bag) > 0 ? [{ name: "Shipping", amount: w.usd(shippingOf(bag)) }] : []),
        { name: "Before tax", amount: w.usd(bag.beforeTaxCents), strong: true },
      ]}
    />
  );
}

/** What this one line costs, by itself. What else is in the bag is not part of the question. */
function useSums(c: CoffeePage, pick: Picked, get: Get) {
  const wish = asWish(pick);
  const one = wish ? withShop(withLine(EMPTY, wish), { roasteryId: c.shop.id, get, trips: "one" }) : null;
  return useQuery<Bag, Error>({
    queryKey: [lookAtBag.id, "again", one],
    queryFn: () => ask(lookAtBag, { body: asked(one ?? EMPTY, {}) }),
    enabled: one !== null,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

function Ways({
  coffee: c,
  pick,
  get,
}: {
  readonly coffee: CoffeePage;
  readonly pick: Picked;
  readonly get: Get;
}) {
  const router = useRouter();
  const me = useMe();
  const wallet = useWallet();
  const inBag = bagsIn(useBag());
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });
  const put = () => {
    const wish = asWish(pick);
    if (!wish) return false;
    changeBag((b) => withShop(withLine(b, wish), { roasteryId: c.shop.id, get, trips: "one" }));
    feel.done();
    return true;
  };
  const add = () => {
    if (!put()) return;
    router.back();
    say({ text: "Added to your bag", look: c.look });
  };
  const pay = () => {
    if (put()) router.replace(paths.payNow);
  };
  // One press pays for everything in the bag. With something else in it, nobody would know what they pay for.
  const isKnown =
    Boolean(me?.name) && inBag === 0 && (get === "pickup" || (saved.data?.addresses.length ?? 0) > 0);
  if (!wallet || !isKnown) return <Button onPress={add}>Add to bag</Button>;
  return (
    <>
      <Button kind="dark" onPress={pay} testID="wallet">
        {`Pay with ${wallet}`}
      </Button>
      <Button kind="plain" onPress={add}>
        Add to bag
      </Button>
    </>
  );
}

const WHY: Readonly<Record<NonNullable<CoffeePage["problem"]>, string>> = {
  gone: "It is not on the menu any more.",
  sold_out: "It is sold out right now.",
  season_over: "Its season is over.",
  shop_away: "They take a break right now.",
};
/** It cannot be bought today. Its page says when, and what is like it. */
function NotNow({ coffee: c, last }: { readonly coffee: CoffeePage; readonly last: Last | null }) {
  const router = useRouter();
  const pick = picked(c, {});
  return (
    <Sheet title="Buy again">
      <Which coffee={c} pick={pick} last={last} today={c.market.today} />
      <T k="body" tone="soft">
        {c.problem ? WHY[c.problem] : ""}
      </T>
      <Button onPress={() => router.replace(paths.coffee(c.shop.slug, c.slug))}>See what is like it</Button>
    </Sheet>
  );
}
