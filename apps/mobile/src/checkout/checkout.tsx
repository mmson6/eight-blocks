import { type Bag, listAddresses, type SavedAddress, shopStatus } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { EmailField, Field, Fields } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useWrongs } from "@eightblocks/phone/kit/wrongs";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useSlow } from "@eightblocks/phone/platform/slow";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useBag } from "../bag/bag";
import { isOdd } from "../bag/changed";
import { useCheckedBag } from "../bag/checked";
import { BagSums, partsOf } from "../bag/sums";
import { waysToPay } from "../orders/words";
import { paths } from "../paths";
import { PayHost, useWallet } from "../platform/pay";
import { useBuying } from "./buying";
import { missedRoast } from "./missed-sheet";
import { PayingNow } from "./paying-now";
import { asInput, checkout, inOneLine, type TypedAddress, typedOf } from "./state";

/** Checking out (App 4.7 to 4.9): how to pay, where it goes, for whom, what it costs. Then one button. */
export function CheckoutScreen() {
  const router = useRouter();
  const wish = useBag();
  const me = useMe();
  const status = useAsk(shopStatus, {}, { keep: true, fresh: 60 });
  const state = checkout.useNow();
  // Not after each letter: "dana@example.co" is an email too.
  const email = useSlow(me ? null : knownEmail(state.email), 400);
  const page = useCheckedBag({ usePoints: state.usePoints, email });
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });

  // Somebody came back to an empty bag, for example after paying.
  useEffect(() => {
    if (wish.lines.length === 0) router.dismissTo(paths.today);
  }, [wish.lines.length, router]);
  // What changed while it waited is said in the bag, before anybody types an address. Later nothing takes the page away from somebody who
  // types, or holds a card: the server compares once more when they pay, and says it then (App 4.20).
  const isLookedAt = useRef(false);
  useEffect(() => {
    if (isLookedAt.current || !page.data || page.isFetching) return;
    isLookedAt.current = true;
    if (page.data.lines.some(isOdd)) router.replace(paths.bag);
  }, [page.data, page.isFetching, router]);

  if (status.data?.checkoutClosed)
    return (
      <Page title="Check out" home={paths.bag}>
        <Card gap={12}>
          <T k="heroSmall">Closed for a moment.</T>
          <T k="body" tone="soft">
            We take no new orders for a moment. Your bag stays as it is. Please try again soon.
          </T>
        </Card>
      </Page>
    );
  if (!page.data || me === undefined || (me && !saved.data))
    return (
      <Page title="Check out" home={paths.bag}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Form bag={page.data} me={me} saved={saved.data?.addresses ?? []} />;
}

const knownEmail = (email: string): string | null => (w.isEmail(email) ? email.trim() : null);

function Form({
  bag: checked,
  me,
  saved,
}: {
  readonly bag: Bag;
  readonly me: { readonly name: string; readonly email: string } | null;
  readonly saved: readonly SavedAddress[];
}) {
  const go = useGo();
  const wish = useBag();
  const said = useLocalSearchParams<{ now?: string }>();
  const state = checkout.useNow();
  const name = state.name ?? me?.name ?? "";
  const { wrong, setWrong, clear } = useWrongs();

  const boxes = checked.shops.filter((s) => s.get === "shipping");
  const picksUp = checked.shops.some((s) => s.get === "pickup");
  const kept = saved.find((a) => a.id === state.addressId) ?? saved[0] ?? null;
  const address: TypedAddress | null = !kept
    ? state.address
    : state.corrected?.id === kept.id
      ? state.corrected.address
      : typedOf(kept);
  const isKnown =
    name.trim() !== "" &&
    (me !== null || knownEmail(state.email) !== null) &&
    (boxes.length === 0 || address !== null);

  const missing = (): Record<string, string> => ({
    ...(!me && !knownEmail(state.email) ? { email: "Type your email, like name@example.com." } : {}),
    ...(name.trim()
      ? {}
      : { name: picksUp ? "Type the name you will give at the counter." : "Type your name." }),
    ...(boxes.length > 0 && !address ? { address: "Type where it goes." } : {}),
  });
  const toAddress = () => go(me ? paths.shipTo : paths.newAddress);
  const { bag, total, paying, now, press } = useBuying({
    wish,
    bag: checked,
    me,
    name,
    email: state.email,
    to:
      boxes.length === 0 || !address
        ? null
        : {
            ...asInput(address, kept?.recipient ?? name),
            overruled: kept?.overruled ?? false,
            keep: me !== null && !kept,
          },
    keptId: kept?.id,
    usePoints: state.usePoints,
    isComplete: () => {
      const lacks = missing();
      setWrong(lacks);
      if (Object.keys(lacks).length === 0) return true;
      feel.no();
      if (lacks.address && Object.keys(lacks).length === 1) toAddress();
      return false;
    },
    onMissed: (now, isSoldOut) => {
      missedRoast.set({ bag: now, isSoldOut });
      go(paths.missed);
    },
    look: { name: "See my bag", run: () => go(paths.bag) },
    changeAddress: toAddress,
    pickUp: () => go(paths.bagHow(boxes[0]?.shop.id ?? "")),
  });
  const wallet = useWallet();
  const orders = bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop, get: s.get })));

  // "Pay with Apple Pay" in the bag: everything is known, so it begins by itself.
  const isStarted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the card sheet is ready
  useEffect(() => {
    if (said.now === "1" && isKnown && paying.state === "ready" && !isStarted.current) {
      isStarted.current = true;
      void press(true);
    }
  }, [paying.state]);

  if (now === "paying")
    return (
      <>
        <PayingNow cents={total} look={bag.lines[0]?.look} />
        <PayHost />
      </>
    );
  const points = bag.points;
  return (
    <>
      <Page
        title="Check out"
        home={paths.bag}
        footer={
          <>
            <Button onPress={() => void press()} busy={now === "asking"} testID="pay">
              {me || paying.chosen ? `Pay ${w.usd(total)}` : "Continue to payment"}
            </Button>
            <T k="tiny" tone="soft" center>
              You can cancel until each roaster’s order-by time.
            </T>
          </>
        }
      >
        {me ? null : (
          <Fields>
            <EmailField
              value={state.email}
              onChange={(email) => {
                checkout.set({ email });
                clear("email");
              }}
              placeholder="For your receipt"
              wrong={wrong.email}
            />
            <Field
              name="Name"
              maxLength={100}
              value={name}
              onChange={(next) => {
                checkout.set({ name: next });
                clear("name");
              }}
              placeholder={picksUp ? "Said at the counter" : "For the box"}
              autoComplete="name"
              textContentType="name"
              wrong={wrong.name}
            />
          </Fields>
        )}
        <Rows>
          {me || paying.chosen ? (
            <Row
              icon="card"
              sign="steel"
              title={paying.chosen ?? "How to pay"}
              sub={
                paying.state === "failed"
                  ? "The cards did not load. Press to try again"
                  : paying.chosen
                    ? "Press to use another"
                    : waysToPay(wallet)
              }
              onPress={() => (paying.state === "failed" ? paying.retry() : void paying.choose())}
            />
          ) : null}
          {boxes.length > 0 ? (
            <Row
              icon="pin"
              sign="brown"
              title={address ? "Ship to" : "Where to ship"}
              sub={
                address ? inOneLine({ ...address, unit: address.unit || null }) : `For the ${boxNames(bag)}`
              }
              {...(wrong.address ? { subTone: "danger" as const } : {})}
              to={me ? paths.shipTo : paths.newAddress}
            />
          ) : null}
          {me ? (
            <Row
              icon="person"
              sign="gray"
              title={name || "Your name"}
              sub={wrong.name ?? (picksUp ? "Name for pickup" : "Name on the box")}
              {...(wrong.name ? { subTone: "danger" as const } : {})}
              to={paths.pickupName}
            />
          ) : null}
        </Rows>
        {me ? null : (
          <Rows>
            <Row
              icon="person"
              sign="gray"
              title="Have an account?"
              sub="Sign in"
              subTone="link"
              to={paths.signin("/checkout")}
            />
          </Rows>
        )}
        <Rows inset={80}>
          {bag.lines.map((l) => {
            const order = orders.find((o) => o.shop.id === l.shopId && o.variantIds.includes(l.variantId));
            return (
              <Row
                key={`${l.variantId}${l.grind}${l.from}`}
                strong
                picture={<Thumb look={l.look} />}
                title={`${l.quantity} ${w.shortCoffee(l.name)}`}
                sub={order ? whenComes(order, l.from === "shelf", bag.today) : ""}
                end={w.usd(l.priceCents * l.quantity)}
              />
            );
          })}
        </Rows>
        {points && points.canUse > 0 ? (
          <Rows>
            <Row
              title={`Use ${w.count(points.canUse, "point")}`}
              sub={state.usePoints ? `${w.usd(points.offCents)} off` : `Worth ${w.usd(points.offCents)}`}
              control={
                <Switch
                  label={`Use ${w.count(points.canUse, "point")}`}
                  on={state.usePoints}
                  onChange={(usePoints) => checkout.set({ usePoints })}
                />
              }
            />
          </Rows>
        ) : null}
        <Card>
          <BagSums parts={partsOf(bag)} totalCents={total} name="Total" />
        </Card>
        {points && points.earns > 0 ? (
          <T k="note" tone="soft" center>
            {`You get ${w.count(points.earns, "point")} when you have your coffee.`}
          </T>
        ) : null}
      </Page>
      <PayHost />
    </>
  );
}

const boxNames = (bag: Bag): string => {
  const shipped = new Set(bag.shops.filter((s) => s.get === "shipping").map((s) => s.shop.id));
  return w.list(
    bag.lines
      .filter((l) => l.shopId && shipped.has(l.shopId))
      .map((l) => `${l.quantity} ${w.shortCoffee(l.name)}`),
  );
};

/** "Roasts tomorrow, by Tue, Apr 20", "Roasts Tue, pick up Wed, Apr 21" */
function whenComes(
  o: {
    readonly roastOn: string | null;
    readonly pickupFrom: string | null;
    readonly arrives: { readonly until: string } | null;
    readonly get: string;
    readonly shop: { readonly timeZone: string };
  },
  isReady: boolean,
  today: string,
): string {
  const roast = isReady || !o.roastOn ? "Ready now" : `Roasts ${shortWhen(o.roastOn, today)}`;
  const there =
    o.get === "shipping"
      ? o.arrives
        ? `by ${w.day(o.arrives.until, today)}`
        : ""
      : o.pickupFrom
        ? `pick up ${w.day(w.dayAt(o.pickupFrom, o.shop.timeZone), today)}`
        : "";
  return [roast, there].filter(Boolean).join(", ");
}
const shortWhen = (on: string, today: string): string => {
  const said = w.when(on, today);
  return said === "today" || said === "tomorrow" ? said : (w.day(on, today).split(",")[0] ?? said);
};
