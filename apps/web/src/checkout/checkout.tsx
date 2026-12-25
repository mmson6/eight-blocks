"use client";

import { ApiError, type Bag, pay, startCheckout } from "@hereabouts/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  Inline,
  Muted,
  Note,
  P,
  Panel,
  Sheet,
  Split,
  Stack,
  Text,
  TextLink,
  Title,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCheckedBag } from "../bag/bag-page";
import { withShop } from "../bag/cookie";
import { Totals } from "../bag/totals";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { appearance, type Elements, loadStripe, type StripeScript } from "./stripe";

interface Address {
  readonly street: string;
  readonly unit: string;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
interface Spelled {
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
type Trouble =
  | { readonly kind: "declined"; readonly because: string; readonly triesLeft: number }
  | { readonly kind: "total"; readonly total: number; readonly why: string }
  | { readonly kind: "roast"; readonly bag: Bag }
  | { readonly kind: "gone" }
  | { readonly kind: "address"; readonly says: string; readonly spelled?: Spelled | undefined }
  | { readonly kind: "no_ship"; readonly region: string }
  | { readonly kind: "other"; readonly text: string };

const DECLINED: Readonly<Record<string, string>> = {
  not_enough: "Your bank says there is not enough on this card.",
  ran_out: "This card has ended. Please use another one.",
  wrong_numbers: "The security code does not fit this card. Please type it again.",
  ask_the_bank: "Your bank declined this card. Try another card or call the number on the back.",
};

const REGIONS: Readonly<Record<string, string>> = {
  IL: "Illinois",
  IN: "Indiana",
  WI: "Wisconsin",
  IA: "Iowa",
  MI: "Michigan",
  MO: "Missouri",
};

export function Checkout({
  first,
  me,
  payment,
}: {
  readonly first: { readonly raw: string; readonly bag: Bag };
  readonly me: { readonly name: string; readonly email: string } | null;
  readonly payment: { readonly browserKey: string; readonly scriptUrl: string };
}) {
  const router = useRouter();
  const [email, setEmail] = useState(me?.email ?? "");
  const [askedEmail, setAskedEmail] = useState<string | null>(null);
  const [name, setName] = useState(me?.name ?? "");
  const [address, setAddress] = useState<Address>({
    street: "",
    unit: "",
    city: "",
    region: "IL",
    postalCode: "",
  });
  const [overruled, setOverruled] = useState(false);
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState<{ secret: string; checkoutId: string } | null>(null);
  const [unitOpen, setUnitOpen] = useState(false);
  // What the checkout said last: with the exact postage and without a discount that does not apply.
  const [exact, setExact] = useState<Bag | null>(null);
  const { wish, change, bag: checked } = useCheckedBag(first, me ? null : askedEmail);
  const bag = exact ?? checked ?? first.bag;
  const checkoutId = useRef<string | null>(null);
  const cards = useRef<{ stripe: StripeScript; elements: Elements } | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const unitRef = useRef<HTMLDivElement>(null);

  const orders = bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop })));
  const boxes = bag.shops.filter((s) => s.get === "shipping");
  const pickups = bag.shops.filter((s) => s.get === "pickup");
  const bags = bag.lines.reduce((n, l) => n + l.quantity, 0);
  const total = bag.totalCents;

  useEffect(() => {
    if (wish.lines.length === 0) router.replace(paths.bag);
  }, [wish.lines.length, router]);

  useEffect(() => {
    if (trouble) alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [trouble]);

  const say = (t: Trouble) => {
    setBusy(false);
    setTrouble(t);
  };

  function whatIsMissing(): Record<string, string> {
    const missing: Record<string, string> = {};
    if (!me && !/^\S+@\S+\.\S+$/.test(email.trim()))
      missing.email = "Type your email, like name@example.com.";
    if (!name.trim())
      missing.name = pickups.length > 0 ? "Type the name you will give at the counter." : "Type your name.";
    if (boxes.length > 0) {
      if (address.street.trim().length < 3) missing.street = "Type the street and number.";
      if (!address.city.trim()) missing.city = "Type the city.";
      if (!/^[A-Za-z]{2}$/.test(address.region.trim())) missing.region = "Two letters, like IL.";
      if (!/^\d{5}(-\d{4})?$/.test(address.postalCode.trim())) missing.postalCode = "Five numbers.";
    }
    return missing;
  }

  async function press(over = overruled, use: Address = address) {
    if (busy) return;
    const missing = whatIsMissing();
    setWrong(missing);
    if (Object.keys(missing).length > 0) {
      document.querySelector<HTMLInputElement>(`[name="${Object.keys(missing)[0]}"]`)?.focus();
      return;
    }
    const card = cards.current;
    if (!card) return;
    setBusy(true);
    setTrouble(null);
    const { error: cardError } = await card.elements.submit();
    if (cardError) {
      setBusy(false);
      return;
    }
    const shown = total;
    try {
      const started = await askApi(
        startCheckout,
        {
          body: {
            lines: wish.lines.map((l) => ({ ...l })),
            shops: wish.shops.map((s) => ({ ...s })),
            email: me ? null : email.trim(),
            name: name.trim(),
            address:
              boxes.length === 0
                ? null
                : {
                    recipient: name.trim(),
                    street: use.street.trim(),
                    unit: use.unit.trim() || null,
                    city: use.city.trim(),
                    region: use.region.trim().toUpperCase(),
                    postalCode: use.postalCode.trim(),
                    overruled: over,
                  },
            insteadOf: checkoutId.current,
          },
        },
        { key: crypto.randomUUID() },
      );
      checkoutId.current = started.checkoutId;
      setExact(started.bag);
      if (started.bag.totalCents > shown) {
        say({ kind: "total", total: started.bag.totalCents, why: whyMore(bag, started.bag) });
        return;
      }
      await charge(started.checkoutId, started.bag.totalCents);
    } catch (error) {
      explain(error);
    }
  }

  async function charge(id: string, amount: number) {
    const card = cards.current;
    if (!card) return;
    const { confirmationToken, error } = await card.stripe.createConfirmationToken({
      elements: card.elements,
      params: {
        payment_method_data: { billing_details: { name: name.trim(), email: me?.email ?? email.trim() } },
      },
    });
    if (!confirmationToken) {
      say({ kind: "other", text: error?.message ?? "The card fields did not answer. Please try again." });
      return;
    }
    try {
      const answer = await askApi(
        pay,
        { params: { id }, body: { cardToken: confirmationToken.id, totalCents: amount } },
        { key: crypto.randomUUID() },
      );
      switch (answer.status) {
        case "paid":
        case "working":
          router.push(paths.paid(id));
          return;
        case "bank_asks":
          setBusy(false);
          setBank({ secret: answer.browserSecret, checkoutId: id });
          return;
        case "declined":
          say({ kind: "declined", because: answer.because, triesLeft: answer.triesLeft });
          return;
        case "changed":
          setExact(answer.bag);
          if (answer.why === "roast") say({ kind: "roast", bag: answer.bag });
          else if (answer.why === "sold_out") say({ kind: "gone" });
          else say({ kind: "total", total: answer.bag.totalCents, why: whyMore(bag, answer.bag, true) });
          return;
      }
    } catch (error) {
      // The connection dropped while the card was charged. Only the server knows, and that page asks it (Web 2.12).
      if (error instanceof ApiError && (error.code === "no_answer" || error.code === "helper_silent")) {
        router.push(paths.paid(id));
        return;
      }
      explain(error);
    }
  }

  function explain(error: unknown) {
    if (error instanceof ApiError) {
      if (error.code === "address_unclear") {
        const d = error.details as { says?: string; spelled?: Spelled };
        say({ kind: "address", says: d.says ?? "unknown", spelled: d.spelled });
        return;
      }
      if (error.code === "does_not_ship_there") {
        say({ kind: "no_ship", region: String(error.details.region ?? "") });
        return;
      }
      if (error.code === "sold_out" || error.code === "shop_paused" || error.code === "roast_closed") {
        say({ kind: "gone" });
        return;
      }
      if (error.code === "too_often") {
        say({
          kind: "other",
          text: "Too many tries with this payment. Please wait a few minutes, or use another card.",
        });
        return;
      }
      if (error.code === "not_yours") {
        say({
          kind: "other",
          text: "We cannot take this order. Please write to us at help@hereabouts.coffee.",
        });
        return;
      }
    }
    say({ kind: "other", text: wentWrong(error) });
  }

  async function goToBank() {
    if (!bank || !cards.current) return;
    const { checkoutId: id, secret } = bank;
    setBank(null);
    setBusy(true);
    const { error } = await cards.current.stripe.handleNextAction({ clientSecret: secret });
    if (error) {
      say({ kind: "declined", because: "bank_check", triesLeft: 4 });
      return;
    }
    router.push(paths.paid(id));
  }

  const ready = useCallback((stripe: StripeScript, elements: Elements) => {
    cards.current = { stripe, elements };
  }, []);

  const totals = <Totals orders={orders} total={total} label="Total" />;
  const field = (key: keyof Address) => ({
    name: key,
    value: address[key],
    wrong: wrong[key],
    onChange: (e: { target: { value: string } }) => {
      setAddress((a) => ({ ...a, [key]: e.target.value }));
      setOverruled(false);
      setExact(null);
    },
  });

  return (
    <Split
      width={400}
      gap={[24, 64]}
      side={
        <div className="on-computer">
          <Panel>
            <Stack gap={14}>
              <Title>Your order</Title>
              <OrderLines bag={bag} />
              <hr className="rule" />
              {totals}
            </Stack>
          </Panel>
        </div>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void press();
        }}
      >
        <Stack gap={[28, 36]}>
          {trouble ? (
            <div ref={alertRef}>
              <TroubleNote
                trouble={trouble}
                bag={bag}
                onUseAddress={() => {
                  setOverruled(true);
                  void press(true);
                }}
                onTakeSpelling={(s) => {
                  const next = { ...s, unit: s.unit ?? "" };
                  setAddress(next);
                  setTrouble(null);
                  void press(false, next);
                }}
                onAddUnit={() => {
                  setUnitOpen(true);
                  setTrouble(null);
                  setTimeout(() => unitRef.current?.querySelector("input")?.focus(), 50);
                }}
                onChangeAddress={() => {
                  setTrouble(null);
                  document.querySelector<HTMLInputElement>('[name="street"]')?.focus();
                }}
                onPickup={() => {
                  for (const s of boxes) {
                    if (s.offers.includes("pickup")) {
                      change((b) => withShop(b, { roasteryId: s.shop.id, get: "pickup", trips: s.trips }));
                    }
                  }
                  setExact(null);
                  setTrouble(null);
                }}
                onKeepLater={() => {
                  setTrouble(null);
                  void press();
                }}
              />
            </div>
          ) : null}
          <details className="on-phone order-peek">
            <summary className="btn btn--quiet btn--full btn--spread">
              <span className="row" style={{ gap: 8 }}>
                <Icon name="bag" size={18} />
                {w.count(bags, "bag")}, {w.count(bag.shops.length, "roaster")}
              </span>
              <span>{w.usd(total)}, Show</span>
            </summary>
            <Panel>
              <OrderLines bag={bag} />
            </Panel>
          </details>
          <Stack gap={12} as="section">
            <div className="row row--between">
              <Title>Contact</Title>
              {me ? null : (
                <TextLink to={paths.signIn(paths.checkout)} size={14}>
                  Sign in
                </TextLink>
              )}
            </div>
            {me ? (
              <Text as="p">Your receipt goes to {me.email}.</Text>
            ) : (
              <Field
                label="Email"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                wrong={wrong.email}
                help={
                  pickups.length > 0
                    ? "Your receipt and pickup email go here. You do not need an account."
                    : "Your receipt goes here. You do not need an account."
                }
                onChange={(e) => {
                  setEmail(e.target.value);
                  setExact(null);
                }}
                onBlur={() => {
                  // Whether the first-order discount applies depends on who asks.
                  if (/^\S+@\S+\.\S+$/.test(email.trim())) setAskedEmail(email.trim().toLowerCase());
                }}
              />
            )}
            <Field
              label={pickups.length > 0 ? "Name for pickup" : "Name"}
              name="name"
              autoComplete="name"
              value={name}
              wrong={wrong.name}
              {...(pickups.length > 0 ? { help: "Say this name at the counter." } : {})}
              onChange={(e) => setName(e.target.value)}
            />
          </Stack>
          {boxes.length > 0 ? (
            <Stack gap={12} as="section">
              <Title>Ship to</Title>
              <Muted size={14}>For your order from {w.list(boxes.map((s) => s.shop.name))}</Muted>
              <Field label="Street address" autoComplete="address-line1" {...field("street")} />
              {unitOpen || address.unit ? (
                <div ref={unitRef}>
                  <Field
                    label="Apartment, suite, floor"
                    optional
                    autoComplete="address-line2"
                    {...field("unit")}
                  />
                </div>
              ) : (
                <div>
                  <button type="button" className="link" onClick={() => setUnitOpen(true)}>
                    Add an apartment number
                  </button>
                </div>
              )}
              <div className="city-row">
                <Field label="City" autoComplete="address-level2" {...field("city")} />
                <Field label="State" autoComplete="address-level1" maxLength={2} {...field("region")} />
                <Field label="ZIP" autoComplete="postal-code" inputMode="numeric" {...field("postalCode")} />
              </div>
            </Stack>
          ) : null}
          <Stack gap={12} as="section">
            <Title>Payment</Title>
            <CardFields payment={payment} total={total} onReady={ready} />
          </Stack>
          <div className="on-phone">
            <Panel>{totals}</Panel>
          </div>
          <Stack gap={12}>
            <Button type="submit" full busy={busy}>
              Pay {w.usd(total)}
            </Button>
            <Muted size={14} as="p">
              By paying you agree to the <Inline to={paths.terms}>terms</Inline> and the{" "}
              <Inline to={paths.refunds}>refund policy</Inline>. Coffee is roasted for you, so you can cancel
              until the order-by time, not after.
            </Muted>
          </Stack>
        </Stack>
      </form>
      {bank ? (
        <Sheet title="One more step" onClose={() => setBank(null)}>
          <P>
            Your bank wants to know it is you. It opens its own page or app. We never see what you type there.
          </P>
          <Panel>
            <dl className="money">
              <div className="money__sum">
                <dt>To approve</dt>
                <dd className="num">{w.usd(total)}</dd>
              </div>
            </dl>
          </Panel>
          <Stack gap={10}>
            <Button full onClick={goToBank}>
              Continue to my bank
            </Button>
            <Button full look="second" onClick={() => setBank(null)}>
              Pay another way
            </Button>
          </Stack>
          <Muted size={14}>Your coffee keeps its place in the roast while you do this.</Muted>
        </Sheet>
      ) : null}
    </Split>
  );
}

/** Why the total is higher than on the button (docs/WORDS.md, part 2). */
function whyMore(before: Bag, now: Bag, knowsTheCard = false): string {
  for (const s of before.shops) {
    const then = s.orders.reduce((n, o) => n + o.discountCents, 0);
    const today =
      now.shops.find((x) => x.shop.id === s.shop.id)?.orders.reduce((n, o) => n + o.discountCents, 0) ?? 0;
    if (then > today) {
      return `${knowsTheCard ? "This card" : "This email or address"} has ordered from ${s.shop.name} before, so the ${w.usd(then)} first-order discount does not apply.`;
    }
  }
  for (const l of before.lines) {
    const other = now.lines.find((x) => x.variantId === l.variantId);
    if (other && other.priceCents > l.priceCents) {
      return `The price of ${l.name} changed from ${w.usd(l.priceCents)} to ${w.usd(other.priceCents)}.`;
    }
  }
  if (now.taxCents > before.taxCents)
    return `Sales tax is ${w.usd(now.taxCents)}, not ${w.usd(before.taxCents)}.`;
  return "Something in your bag changed.";
}

function OrderLines({ bag }: { readonly bag: Bag }) {
  return (
    <ul className="stack" style={{ gap: 10 }}>
      {bag.lines.map((l) => {
        const shop = bag.shops.find((s) => s.shop.id === l.shopId);
        const order = shop?.orders.find((o) => o.variantIds.includes(l.variantId));
        const when =
          !shop || !order
            ? null
            : order.get === "shipping"
              ? order.arrives
                ? `arrives ${w.days(order.arrives.from, order.arrives.until)}`
                : null
              : order.pickupFrom
                ? order.roastOn
                  ? `pick up from ${w.day(w.dayAt(order.pickupFrom, shop.shop.timeZone), bag.today)}`
                  : "ready now"
                : null;
        return (
          <li key={`${l.variantId}${l.grind}${l.from}`} className="row" style={{ gap: 12 }}>
            <CoffeePhoto photo={l.photo} name={l.name} className="tiny-photo" />
            <Stack className="grow">
              <Text strong size={15}>
                {l.name}
              </Text>
              <Muted size={13}>
                {[
                  shop ? w.shortShop(shop.shop.name) : null,
                  `${l.size}${l.quantity > 1 ? ` × ${l.quantity}` : ""}`,
                  w.grind(l.grind),
                  when,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </Muted>
            </Stack>
            <Text strong size={15}>
              {w.usd(l.priceCents * l.quantity)}
            </Text>
          </li>
        );
      })}
    </ul>
  );
}

function CardFields({
  payment,
  total,
  onReady,
}: {
  readonly payment: { readonly browserKey: string; readonly scriptUrl: string };
  readonly total: number;
  readonly onReady: (stripe: StripeScript, elements: Elements) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const made = useRef<Elements | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [round, setRound] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the fields are made once, the amount is told below
  useEffect(() => {
    let gone = false;
    setState("loading");
    loadStripe(payment.scriptUrl, payment.browserKey).then(
      (stripe) => {
        if (gone || !place.current) return;
        const elements = stripe.elements({
          mode: "payment",
          amount: Math.max(total, 50),
          currency: "usd",
          appearance,
        });
        const card = elements.create("payment", { layout: "tabs" });
        card.mount(place.current);
        card.on("ready", () => {
          if (!gone) setState("ready");
        });
        made.current = elements;
        onReady(stripe, elements);
      },
      () => !gone && setState("failed"),
    );
    return () => {
      gone = true;
    };
  }, [round]);
  useEffect(() => made.current?.update({ amount: Math.max(total, 50) }), [total]);
  return (
    <>
      <div ref={place} aria-busy={state === "loading"} style={{ minHeight: state === "failed" ? 0 : 172 }} />
      {state === "failed" ? (
        <Note kind="bad" title="The card fields did not load">
          <span>Check your connection. Nothing you typed is lost.</span>
          <div style={{ paddingTop: 8 }}>
            <Button look="second" small onClick={() => setRound((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </Note>
      ) : null}
    </>
  );
}

function TroubleNote({
  trouble: t,
  bag,
  onUseAddress,
  onTakeSpelling,
  onAddUnit,
  onChangeAddress,
  onPickup,
  onKeepLater,
}: {
  readonly trouble: Trouble;
  readonly bag: Bag;
  readonly onUseAddress: () => void;
  readonly onTakeSpelling: (s: Spelled) => void;
  readonly onAddUnit: () => void;
  readonly onChangeAddress: () => void;
  readonly onPickup: () => void;
  readonly onKeepLater: () => void;
}) {
  const buttons = (...all: (React.ReactNode | false)[]) => (
    <div className="row row--wrap" style={{ gap: 8, paddingTop: 8 }}>
      {all}
    </div>
  );
  const second = (label: string, press: () => void) => (
    <Button key={label} look="second" small onClick={press}>
      {label}
    </Button>
  );
  switch (t.kind) {
    case "declined":
      return (
        <Note kind="bad" title="The payment did not go through">
          <span>You have not been charged. Your bag is still here.</span>
          <span>
            {t.because === "bank_check"
              ? "Your bank could not confirm that it is you."
              : (DECLINED[t.because] ?? DECLINED.ask_the_bank)}
          </span>
          {t.triesLeft <= 0 ? (
            <span>That was the last try with this payment. Please wait a few minutes.</span>
          ) : null}
        </Note>
      );
    case "total":
      return (
        <Note kind="look" title={`Your new total is ${w.usd(t.total)}`}>
          {t.why} Nothing has been charged yet.
        </Note>
      );
    case "roast": {
      const late = t.bag.lines.filter((l) => l.changed.some((c) => c.what === "day"));
      const line = late[0];
      const shop = t.bag.shops.find((s) => s.shop.id === line?.shopId);
      const order = shop?.orders[0];
      return (
        <Note
          kind="look"
          title={`${shop ? w.shortShop(shop.shop.name) : "The roaster"} stopped taking orders for that roast`}
        >
          <span>
            Your coffee would now roast {line?.day ? w.day(line.day, t.bag.today) : "later"}
            {order?.get === "shipping" && order.arrives
              ? ` and arrive ${w.days(order.arrives.from, order.arrives.until)}`
              : order?.pickupFrom && shop
                ? `, ready from ${w.dayAndTime(order.pickupFrom, shop.shop.timeZone, t.bag.today)}`
                : ""}
            . Nothing has been charged.
          </span>
          {buttons(
            second("Keep it", onKeepLater),
            <ButtonLink key="bag" to={paths.bag} look="second" small>
              Change my bag
            </ButtonLink>,
          )}
        </Note>
      );
    }
    case "gone":
      return (
        <Note kind="look" title="Something in your bag is gone">
          <span>Somebody was faster. Nothing has been charged.</span>
          {buttons(
            <ButtonLink key="bag" to={paths.bag} look="second" small>
              See what is left
            </ButtonLink>,
          )}
        </Note>
      );
    case "no_ship": {
      const pickup = bag.shops.some((s) => s.get === "shipping" && s.offers.includes("pickup"));
      return (
        <Note kind="look" title={`We do not ship to ${REGIONS[t.region] ?? t.region} yet`}>
          <span>Our roasters ship within {REGIONS.IL}. You can still pick up at any of them.</span>
          {buttons(second("Change address", onChangeAddress), pickup && second("Pick up instead", onPickup))}
        </Note>
      );
    }
    case "address":
      switch (t.says) {
        case "unit_missing":
          return (
            <Note kind="look" title="Is the apartment missing?">
              <span>
                USPS knows this address, but it has several apartments. Without the number the box may come
                back.
              </span>
              {buttons(second("Add the apartment", onAddUnit), second("It is a house, use it", onUseAddress))}
            </Note>
          );
        case "did_you_mean":
          return (
            <Note kind="look" title="Is this your address?">
              <span>
                Did you mean{" "}
                {t.spelled
                  ? `${t.spelled.street}${t.spelled.unit ? `, ${t.spelled.unit}` : ""}, ${t.spelled.city}, ${t.spelled.region} ${t.spelled.postalCode}`
                  : "another address"}
                ?
              </span>
              {buttons(
                t.spelled && second("Yes", () => t.spelled && onTakeSpelling(t.spelled)),
                second("No, keep mine", onUseAddress),
              )}
            </Note>
          );
        case "number_unknown":
          return (
            <Note kind="look" title="USPS does not know this number">
              <span>Please look at the street and the number once more.</span>
              {buttons(second("Change it", onChangeAddress), second("It is right, use it", onUseAddress))}
            </Note>
          );
        default:
          return (
            <Note kind="look" title="USPS does not know this address">
              <span>A box sent there may come back, and sending it again costs the postage.</span>
              {buttons(second("Change it", onChangeAddress), second("It is right, use it", onUseAddress))}
            </Note>
          );
      }
    case "other":
      return (
        <Note kind="bad" title="That did not work">
          {t.text} You have not been charged.
        </Note>
      );
  }
}
