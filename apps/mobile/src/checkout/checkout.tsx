import {
  ApiError,
  type Bag,
  getCheckout,
  home,
  listAddresses,
  listOrders,
  pay,
  type SavedAddress,
  shopStatus,
  startCheckout,
  whoAmI,
} from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ask, newKey, wentWrong } from "../api/ask";
import { queries, renew, useAsk } from "../api/query";
import { useBag } from "../bag/bag";
import { isOdd } from "../bag/changed";
import { asked, useCheckedBag } from "../bag/checked";
import { BagSums, partsOf } from "../bag/sums";
import { Button } from "../kit/button";
import { Thumb } from "../kit/coffee";
import { Field, Fields } from "../kit/field";
import { useGo } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Page } from "../kit/page";
import { Switch } from "../kit/pick";
import { Card, Row, Rows } from "../kit/rows";
import { T } from "../kit/text";
import { useMe } from "../me/visitor";
import { paths } from "../paths";
import { askUser } from "../platform/dialog";
import { feel } from "../platform/feel";
import { PayHost, usePaying } from "../platform/pay";
import type { Served } from "../platform/pay.types";
import { shortCoffee } from "../shop/words";
import { addressDoubt } from "./doubt-sheet";
import { missedRoast } from "./missed-sheet";
import { PayingNow } from "./paying-now";
import { asInput, checkout, inOneLine, type TypedAddress } from "./state";
import { whyDeclined, whyMore } from "./why";

/** Checking out (App 4.7 to 4.9): how to pay, where it goes, for whom, what it costs. Then one button. */
export function CheckoutScreen() {
  const router = useRouter();
  const wish = useBag();
  const me = useMe();
  const status = useAsk(shopStatus, {}, { keep: true, fresh: 60 });
  const state = checkout.useNow();
  const page = useCheckedBag({ usePoints: state.usePoints, email: me ? null : knownEmail(state.email) });
  const saved = useAsk(listAddresses, {}, { when: Boolean(me) });

  // Somebody came back to an empty bag, for example after paying.
  useEffect(() => {
    if (wish.lines.length === 0) router.replace(paths.today);
  }, [wish.lines.length, router]);
  // What changed while it waited is said in the bag, before anybody types an address.
  const isStale = page.data?.lines.some(isOdd) ?? false;
  useEffect(() => {
    if (isStale) router.replace(paths.bag);
  }, [isStale, router]);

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

const knownEmail = (email: string): string | null =>
  /^\S+@\S+\.\S+$/.test(email.trim()) ? email.trim() : null;

function Form({
  bag: checked,
  me,
  saved,
}: {
  readonly bag: Bag;
  readonly me: { readonly name: string; readonly email: string } | null;
  readonly saved: readonly SavedAddress[];
}) {
  const router = useRouter();
  const go = useGo();
  const wish = useBag();
  const said = useLocalSearchParams<{ now?: string }>();
  const state = checkout.useNow();
  const bag = state.exact ?? checked;
  const name = state.name ?? me?.name ?? "";
  const total = bag.totalCents;
  const paying = usePaying({
    totalCents: total,
    name,
    email: me?.email ?? state.email,
    hasAccount: me !== null,
  });
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const [now, setNow] = useState<"nothing" | "asking" | "paying">("nothing");
  const isBusy = useRef(false);
  /** They pressed "Pay with Apple Pay" in the bag. */
  const isWallet = useRef(false);

  const orders = bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop, get: s.get })));
  const boxes = bag.shops.filter((s) => s.get === "shipping");
  const picksUp = bag.shops.some((s) => s.get === "pickup");
  const kept = saved.find((a) => a.id === state.addressId) ?? saved[0] ?? null;
  const address: TypedAddress | null = kept
    ? {
        street: kept.street,
        unit: kept.unit ?? "",
        city: kept.city,
        region: kept.region,
        postalCode: kept.postalCode,
      }
    : state.address;
  const isComplete =
    name.trim() !== "" &&
    (me !== null || knownEmail(state.email) !== null) &&
    (boxes.length === 0 || address !== null);

  /** Another total, another day, another address: the card sheet and the checkout begin with it anew. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when what is bought changes
  useEffect(() => checkout.set({ exact: null }), [wish, state.usePoints, state.addressId, state.address]);

  const missing = (): Record<string, string> => ({
    ...(!me && !knownEmail(state.email) ? { email: "Type your email, like name@example.com." } : {}),
    ...(name.trim()
      ? {}
      : { name: picksUp ? "Type the name you will give at the counter." : "Type your name." }),
    ...(boxes.length > 0 && !address ? { address: "Type where it goes." } : {}),
  });

  async function press(byWallet = false) {
    if (isBusy.current) return;
    const lacks = missing();
    setWrong(lacks);
    if (Object.keys(lacks).length > 0) {
      feel.no();
      if (lacks.address && Object.keys(lacks).length === 1) go(me ? paths.shipTo : paths.newAddress);
      return;
    }
    isWallet.current = byWallet;
    if (!byWallet) {
      if (paying.state === "failed") return paying.retry();
      if (paying.chosen === null && !(await paying.choose())) return;
    }
    isBusy.current = true;
    setNow("asking");
    try {
      const id = await begin();
      if (id) await charge(id);
    } catch (error) {
      explain(error);
    } finally {
      isBusy.current = false;
      setNow("nothing");
    }
  }

  /** Makes the draft orders, with the exact postage and tax. If that costs more than the button says, it is asked first. */
  async function begin(overruled = state.overruled): Promise<string | null> {
    const { usePoints, begun } = checkout.now();
    const { lines, shops } = asked(wish, {});
    const body = {
      lines,
      shops,
      email: me ? null : state.email.trim(),
      name: name.trim(),
      address:
        boxes.length === 0 || !address
          ? null
          : {
              ...asInput(address, kept?.recipient ?? name),
              overruled: (kept?.overruled ?? false) || overruled,
              keep: me !== null && !kept,
            },
      usePoints,
    };
    const says = JSON.stringify(body);
    // Nothing is different, only the card: the same checkout goes on.
    if (begun?.asked === says) return begun.id;
    const started = await ask(
      startCheckout,
      { body: { ...body, insteadOf: begun?.id ?? null } },
      { key: newKey() },
    );
    checkout.set({ begun: { id: started.checkoutId, asked: says }, exact: started.bag });
    if (started.bag.totalCents > total) {
      askMore(started.bag.totalCents, whyMore(bag, started.bag), started.checkoutId);
      return null;
    }
    return started.checkoutId;
  }

  function askMore(cents: number, why: string, id: string) {
    askUser({
      title: `Your new total is ${w.usd(cents)}`,
      text: why,
      buttons: [
        { name: "Go back", kind: "cancel" },
        { name: `Pay ${w.usd(cents)}`, run: () => void again(id) },
      ],
    });
  }
  async function again(id: string) {
    if (isBusy.current) return;
    isBusy.current = true;
    setNow("asking");
    try {
      await charge(id);
    } catch (error) {
      explain(error);
    } finally {
      isBusy.current = false;
      setNow("nothing");
    }
  }

  async function charge(id: string) {
    const cents = checkout.now().exact?.totalCents ?? total;
    /** What the server said. The card sheet only hears whether it may close. */
    let after: (() => void) | null = null;
    let isUnsure = false;
    const how = await (isWallet.current ? paying.byWallet : paying.confirm)(
      async (cardToken): Promise<Served> => {
        setNow("paying");
        try {
          const answer = await ask(
            pay,
            { params: { id }, body: { cardToken, totalCents: cents } },
            { key: newKey() },
          );
          switch (answer.status) {
            case "paid":
            case "working":
              after = () => finish(id);
              return { secret: answer.browserSecret ?? "" };
            case "bank_asks":
              after = () => finish(id);
              return { secret: answer.browserSecret, asks: true };
            case "declined":
              after = () => sayDeclined(answer.because);
              return { no: "Your bank said no." };
            case "changed": {
              checkout.set({ exact: answer.bag });
              const before = bag;
              after = () => {
                if (answer.why === "total" || answer.why === "points") {
                  const why =
                    answer.why === "points"
                      ? `Your ${w.count(before.points?.canUse ?? 0, "point")} were used in another order a moment ago.`
                      : whyMore(before, answer.bag, true);
                  if (answer.why === "points" && (answer.bag.points?.canUse ?? 0) === 0)
                    checkout.set({ usePoints: false });
                  askMore(answer.bag.totalCents, why, id);
                } else {
                  missedRoast.set({ bag: answer.bag, isSoldOut: answer.why === "sold_out" });
                  go(paths.missed);
                }
              };
              return { no: "Nothing was charged." };
            }
          }
        } catch (error) {
          // The signal dropped while the card was charged. Only the server knows, and the next page asks it (App 4.29).
          if (error instanceof ApiError && (error.code === "no_answer" || error.code === "helper_silent")) {
            isUnsure = true;
            after = () => finish(id);
            return { no: "We are checking your payment." };
          }
          after = () => explain(error);
          return { no: "Nothing was charged." };
        }
      },
    );
    if (how === "stopped" && !isUnsure) return;
    if (how === "refused") return sayDeclined("ask_the_bank");
    (after as (() => void) | null)?.();
  }

  function finish(id: string) {
    feel.done();
    void renew(home, listOrders, whoAmI, getCheckout);
    queries.removeQueries({ queryKey: [listAddresses.id] });
    router.dismissTo(paths.today);
    router.push(paths.done(id));
  }

  function sayDeclined(because: string) {
    feel.no();
    askUser({
      title: "Your bank said no",
      text: whyDeclined(because),
      buttons: [
        { name: "Not now", kind: "cancel" },
        {
          name: "Use another",
          run: () =>
            void paying.choose().then((picked) => {
              if (picked) void press();
            }),
        },
      ],
    });
  }

  function explain(error: unknown) {
    feel.no();
    const say = (title: string, text: string, more?: { name: string; run: () => void }) =>
      askUser({
        title,
        text,
        buttons: more ? [{ name: "Not now", kind: "cancel" }, more] : [{ name: "OK", kind: "cancel" }],
      });
    if (!(error instanceof ApiError)) return say("That did not work", wentWrong(error));
    const { code, details } = error as ApiError & { details: Readonly<Record<string, unknown>> };
    if (me && (code === "sign_in" || details.field === "email"))
      return say("You are signed out", "Nothing was charged. Sign in again, or go on without an account.", {
        name: "Sign in",
        run: () => go(paths.signin()),
      });
    switch (code) {
      case "code_ended":
        checkout.set({ begun: null });
        return say("That took a while", "So we checked your bag once more. Please press “Pay” again.");
      case "address_unclear":
        addressDoubt.set({
          says: String(details.says ?? "unknown"),
          spelled: (details.spelled as TypedAddress | undefined) ?? null,
        });
        return go(paths.addressDoubt);
      case "does_not_ship_there": {
        const states = (details.shipsTo as string[] | undefined) ?? [];
        return askUser({
          title: `We do not ship to ${w.stateName(String(details.region ?? ""))} yet`,
          text: `Our roasters ship within ${w.list(states.map(w.stateName)) || "their own state"}. You can still pick up at any of them.`,
          buttons: [
            { name: "Change address", kind: "cancel", run: () => go(me ? paths.shipTo : paths.newAddress) },
            { name: "Pick up", run: () => go(paths.bagHow(boxes[0]?.shop.id ?? "")) },
          ],
        });
      }
      case "sold_out":
      case "shop_paused":
      case "roast_closed":
        void queries.invalidateQueries({ queryKey: ["lookAtBag"] });
        return say("Something changed", "Nothing was charged. Your bag shows what is still there.", {
          name: "See my bag",
          run: () => go(paths.bag),
        });
      case "update_needed":
        return go(paths.update);
      case "too_often":
        return say("Please wait a few minutes", "Too many tries with this payment. Nothing was charged.");
      case "not_yours":
        return say("We cannot take this order", "Please write to us under Help, and we look at it.");
      default:
        return say("That did not work", `Nothing was charged. ${wentWrong(error)}`);
    }
  }

  // "Pay with Apple Pay" in the bag: everything is known, so it begins by itself.
  const isStarted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the card sheet is ready
  useEffect(() => {
    if (said.now === "1" && isComplete && paying.state === "ready" && !isStarted.current) {
      isStarted.current = true;
      void press(true);
    }
  }, [paying.state]);

  if (now === "paying")
    return <PayingNow cents={state.exact?.totalCents ?? total} look={bag.lines[0]?.look} />;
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
            <Field
              name="Email"
              value={state.email}
              onChange={(email) => checkout.set({ email })}
              placeholder="For your receipt"
              inputMode="email"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              wrong={wrong.email}
            />
            <Field
              name="Name"
              value={name}
              onChange={(next) => checkout.set({ name: next })}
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
                    : "Apple Pay or a card"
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
                title={`${l.quantity} ${shortCoffee(l.name)}`}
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
      .map((l) => `${l.quantity} ${shortCoffee(l.name)}`),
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
