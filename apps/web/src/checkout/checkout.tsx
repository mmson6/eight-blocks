"use client";

import {
  ApiError,
  type Bag,
  type EveryWeeks,
  pay,
  type SavedAddress,
  startCheckout,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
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
  Toggle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCheckedBag } from "../bag/bag-page";
import { withShop } from "../bag/cookie";
import { Totals } from "../bag/totals";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import {
  AddressFields,
  type AddressFieldsHandle,
  asInput,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "./address-fields";
import { AddressNote, type Spelled } from "./address-note";
import { AddressPick, ANOTHER, typedOf } from "./address-pick";
import { CardFields, whyDeclined } from "./card-fields";
import type { Elements, StripeScript } from "./stripe";

type Trouble =
  | { readonly kind: "declined"; readonly because: string; readonly triesLeft: number }
  | { readonly kind: "total"; readonly total: number; readonly why: string }
  | { readonly kind: "roast"; readonly bag: Bag }
  | { readonly kind: "gone" }
  | { readonly kind: "address"; readonly says: string; readonly spelled?: Spelled | undefined }
  | { readonly kind: "no_ship"; readonly region: string; readonly shipsTo: readonly string[] }
  | { readonly kind: "goes_on"; readonly id: string }
  | { readonly kind: "other"; readonly text: string };

export function Checkout({
  first,
  me,
  payment,
  saved,
  keptCards,
  regular,
  gift,
}: {
  readonly first: { readonly raw: string; readonly bag: Bag };
  readonly me: { readonly name: string; readonly email: string } | null;
  readonly payment: { readonly browserKey: string; readonly scriptUrl: string };
  /** The addresses somebody keeps, the one they use first. */
  readonly saved: readonly SavedAddress[];
  readonly keptCards: string | null;
  /** This is the first one, and it goes on (Web 12.6). `coffee`: the page they came from. */
  readonly regular?: {
    readonly everyWeeks: EveryWeeks;
    readonly after: readonly string[];
    readonly coffee: string;
  };
  /** For somebody else (Web 12.9). With `askEmail` they say where it goes. `form`: where all of it was typed. */
  readonly gift?: {
    readonly to: string;
    readonly note: string | null;
    readonly askEmail: string | null;
    readonly form: string;
  };
}) {
  const router = useRouter();
  const [email, setEmail] = useState(me?.email ?? "");
  const [askedEmail, setAskedEmail] = useState<string | null>(null);
  const [name, setName] = useState(me?.name ?? "");
  const [pick, setPick] = useState(saved[0]?.id ?? ANOTHER);
  const [address, setAddress] = useState(noAddress(first.bag.shops[0]?.shop.region ?? ""));
  const [keep, setKeep] = useState(true);
  const [overruled, setOverruled] = useState(false);
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState<{ secret: string; checkoutId: string } | null>(null);
  // What the checkout said last: with the exact postage and without a discount that does not apply.
  const [exact, setExact] = useState<Bag | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  const {
    wish,
    change,
    bag: checked,
  } = useCheckedBag(first, me ? null : askedEmail, usePoints, regular !== undefined || gift !== undefined);
  const bag = exact ?? checked ?? first.bag;
  /** The checkout this browser has begun, and what was typed when it began. */
  const begun = useRef<{ readonly id: string; readonly asked: string } | null>(null);
  const cards = useRef<{ stripe: StripeScript; elements: Elements } | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const fields = useRef<AddressFieldsHandle>(null);

  const orders = bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop })));
  const boxes = bag.shops.filter((s) => s.get === "shipping");
  /** Somebody types an address now. The friend who is asked types their own later. */
  const needsAddress = boxes.length > 0 && !gift?.askEmail;
  const friend = gift ? w.firstName(gift.to) : "";
  const pickups = bag.shops.filter((s) => s.get === "pickup");
  const bags = bag.lines.reduce((n, l) => n + l.quantity, 0);
  const total = bag.totalCents;
  const back = regular
    ? { change: "Back to the coffee", see: "Back to the coffee", to: regular.coffee }
    : gift
      ? { change: "Pick another day", see: "Back to the gift", to: gift.form }
      : { change: "Change my bag", see: "See what is left", to: paths.bag };
  /** The box goes to one of the addresses they keep. */
  const kept = saved.find((a) => a.id === pick);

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
    if (!me && !w.isEmail(email.trim())) missing.email = "Type your email, like name@example.com.";
    if (!name.trim())
      missing.name = pickups.length > 0 ? "Type the name you will give at the counter." : "Type your name.";
    if (needsAddress && !kept) Object.assign(missing, missingInAddress(address));
    return missing;
  }

  async function press(over = overruled, use: TypedAddress = address) {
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
    const body = {
      lines: wish.lines.map((l) => ({ ...l })),
      shops: wish.shops.map((s) => ({ ...s })),
      email: me ? null : email.trim(),
      name: name.trim(),
      address: !needsAddress
        ? null
        : kept
          ? { ...asInput(typedOf(kept), kept.recipient), overruled: kept.overruled || over }
          : {
              ...asInput(use, gift?.to ?? name),
              overruled: over,
              keep: me !== null && keep && gift === undefined,
            },
      usePoints,
      everyWeeks: regular?.everyWeeks ?? null,
      gift: gift ? { to: gift.to, note: gift.note, askEmail: gift.askEmail } : null,
    };
    const asked = JSON.stringify(body);
    try {
      // Nothing is different, only the card or the total: the same checkout goes on. It knows this card already.
      if (begun.current?.asked === asked) {
        await charge(begun.current.id, shown);
        return;
      }
      const started = await askApi(
        startCheckout,
        { body: { ...body, insteadOf: begun.current?.id ?? null } },
        { key: crypto.randomUUID() },
      );
      begun.current = { id: started.checkoutId, asked };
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
          else {
            const why =
              answer.why === "points"
                ? `Your ${w.count(bag.points?.canUse ?? 0, "point")} were used in another order a moment ago.`
                : whyMore(bag, answer.bag, true);
            if (answer.why === "points" && (answer.bag.points?.canUse ?? 0) === 0) setUsePoints(false);
            say({ kind: "total", total: answer.bag.totalCents, why });
          }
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

  /** The mail has a question about an address that they keep. It is typed anew, starting from what it was. */
  function typeAgain() {
    setTrouble(null);
    if (!kept) return;
    setAddress(typedOf(kept));
    setPick(ANOTHER);
  }

  function explain(error: unknown) {
    if (error instanceof ApiError) {
      // The page was open for long, or they signed out somewhere else. It shows no field for an email.
      if (me && (error.code === "sign_in" || (error.details as { field?: string }).field === "email")) {
        say({
          kind: "other",
          text: "You are signed out, and nothing was charged. Load the page again, then sign in or go on without an account.",
        });
        return;
      }
      if (error.code === "code_ended") {
        // It lay here for half an hour. Pressed once more it begins anew.
        begun.current = null;
        say({
          kind: "other",
          text: "That took a while, so we check your bag once more. Please press “Pay” again.",
        });
        return;
      }
      if (error.code === "address_unclear") {
        const d = error.details as { says?: string; spelled?: Spelled };
        say({ kind: "address", says: d.says ?? "unknown", spelled: d.spelled });
        return;
      }
      if (error.code === "does_not_ship_there") {
        const { region, shipsTo } = error.details as { region?: string; shipsTo?: string[] };
        say({ kind: "no_ship", region: region ?? "", shipsTo: shipsTo ?? [] });
        return;
      }
      if ((error.details as { why?: string }).why === "goes_on_already") {
        const { regularId } = error.details as { regularId?: string };
        say({ kind: "goes_on", id: regularId ?? "" });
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
          text: "We cannot take this order. Please write to us at help@eightblocks.market.",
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

  const points = bag.points;
  /** Points stand above the sum, so that one sees what they do to it (Web 12.2). */
  const pointsLine =
    points && points.canUse > 0 ? (
      <>
        <Toggle
          label={`Use ${w.points(points.canUse)}`}
          sub={
            points.canUse < points.have
              ? `${w.usd(points.offCents)} off this order. You keep ${w.points(points.have - points.canUse)}`
              : `${w.usd(points.offCents)} off this order`
          }
          on={usePoints}
          disabled={busy}
          onChange={(on) => {
            setUsePoints(on);
            setExact(null);
          }}
        />
        <hr className="rule" />
      </>
    ) : null;
  const totals = (
    <Stack gap={14}>
      {pointsLine}
      <Totals orders={orders} total={total} label="Total" />
      {points && points.earns > 0 ? (
        <Muted size={15} as="p">
          You earn {w.points(points.earns)}, {w.usd(points.earnsCents)} on this order.
        </Muted>
      ) : null}
    </Stack>
  );
  return (
    <Split
      width={400}
      gap={[24, 64]}
      side={
        <div className="on-computer">
          <Panel>
            <Stack gap={14}>
              <Title>Your order</Title>
              <OrderLines bag={bag} waits={gift?.askEmail != null} />
              {gift ? (
                <Muted size={14} as="p">
                  For {gift.to}
                  {gift.note ? `, with your card: “${gift.note}”` : ", with a card and no price"}
                </Muted>
              ) : null}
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
                back={back}
                mustShip={gift !== undefined}
                onUseAddress={() => {
                  setOverruled(true);
                  void press(true);
                }}
                onTakeSpelling={(s) => {
                  // As the mail writes it. Whoever kept the other spelling sees both.
                  typeAgain();
                  setAddress({ ...s, unit: s.unit ?? "" });
                  if (!kept) void press(false, { ...s, unit: s.unit ?? "" });
                }}
                onAddUnit={() => {
                  typeAgain();
                  fields.current?.focus("unit");
                }}
                onChangeAddress={() => {
                  typeAgain();
                  fields.current?.focus("street");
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
              <OrderLines bag={bag} waits={gift?.askEmail != null} />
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
                  if (w.isEmail(email.trim())) setAskedEmail(email.trim().toLowerCase());
                }}
              />
            )}
            <Field
              label={pickups.length > 0 ? "Name for pickup" : gift ? "Your name" : "Name"}
              name="name"
              maxLength={100}
              autoComplete="name"
              value={name}
              wrong={wrong.name}
              {...(pickups.length > 0
                ? { help: "Say this name at the counter." }
                : gift
                  ? { help: `${friend} reads it on the card.` }
                  : {})}
              onChange={(e) => setName(e.target.value)}
            />
          </Stack>
          {gift?.askEmail ? (
            <Stack gap={12} as="section">
              <Title>Where it goes</Title>
              <Text as="p">
                {friend} says it. We write to {gift.askEmail} once you have paid.
              </Text>
              <Muted size={14} as="p">
                {w.withoutAnswer(friend)}
              </Muted>
            </Stack>
          ) : null}
          {needsAddress ? (
            <Stack gap={12} as="section">
              <Title>{gift ? `Where ${friend} lives` : "Ship to"}</Title>
              <Muted size={14}>
                {gift
                  ? `The box is for ${gift.to}. We do not write to them, and we use the address for this box only.`
                  : `For your order from ${w.list(boxes.map((s) => s.shop.name))}`}
              </Muted>
              <AddressPick
                saved={saved}
                pick={pick}
                onPick={(id) => {
                  setPick(id);
                  setOverruled(false);
                  setExact(null);
                }}
                another="We check it with USPS before you pay"
              />
              {kept ? null : (
                <>
                  <AddressFields
                    ref={fields}
                    value={address}
                    wrong={wrong}
                    onChange={(next) => {
                      setAddress(next);
                      setOverruled(false);
                      setExact(null);
                    }}
                  />
                  {regular ? (
                    <Muted size={14}>We keep this address for the next ones.</Muted>
                  ) : me && !gift ? (
                    <Check checked={keep} onChange={(e) => setKeep(e.target.checked)}>
                      Keep this address for next time
                    </Check>
                  ) : null}
                </>
              )}
            </Stack>
          ) : null}
          <Stack gap={12} as="section">
            <Title>Payment</Title>
            <CardFields
              payment={payment}
              total={total}
              kept={keptCards}
              use={regular ? "regular" : "once"}
              onReady={ready}
            />
          </Stack>
          <div className="on-phone">
            <Panel>{totals}</Panel>
          </div>
          {regular ? <GoesOn bag={bag} everyWeeks={regular.everyWeeks} after={regular.after} /> : null}
          <Stack gap={12}>
            <Button type="submit" full busy={busy}>
              {regular ? "Start it and pay" : "Pay"} {w.usd(total)}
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

function OrderLines({
  bag,
  waits = false,
}: {
  readonly bag: Bag;
  /** Nobody knows yet where it goes, so there is a day for the roast and none for the box. */
  readonly waits?: boolean;
}) {
  return (
    <ul className="stack" style={{ gap: 10 }}>
      {bag.lines.map((l) => {
        const shop = bag.shops.find((s) => s.shop.id === l.shopId);
        const order = shop?.orders.find((o) => o.variantIds.includes(l.variantId));
        const when =
          !shop || !order
            ? null
            : waits && order.roastOn
              ? `roasts ${w.day(order.roastOn, bag.today)}`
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

/** What the yes is about, beside the button that says it (docs/FLOWS.md, part 8). The server keeps the same words. */
function GoesOn({
  bag,
  everyWeeks,
  after,
}: {
  readonly bag: Bag;
  readonly everyWeeks: EveryWeeks;
  readonly after: readonly string[];
}) {
  const [line] = bag.lines;
  const [shop] = bag.shops;
  if (!line || !shop) return null;
  const offer = {
    everyWeeks,
    get: shop.get,
    quantity: line.quantity,
    unitCents: line.priceCents,
    shippingCents: shop.orders[0]?.shippingCents ?? 0,
  };
  return (
    <Panel>
      <Stack gap={6}>
        <Title>After this one</Title>
        <Text>
          The next ones roast {w.nextDays(after, bag.today)}. {w.eachTimeIs(offer)}.
        </Text>
        <Text>{w.regularTerms(offer)}</Text>
      </Stack>
    </Panel>
  );
}

function TroubleNote({
  trouble: t,
  bag,
  back,
  mustShip,
  onUseAddress,
  onTakeSpelling,
  onAddUnit,
  onChangeAddress,
  onPickup,
  onKeepLater,
}: {
  readonly trouble: Trouble;
  readonly bag: Bag;
  /** Where the coffee can be picked anew. */
  readonly back: { readonly change: string; readonly see: string; readonly to: string };
  /** A gift cannot be picked up instead. */
  readonly mustShip: boolean;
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
              : whyDeclined(t.because)}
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
      const day = line?.changed.find((c) => c.what === "day");
      const name = shop ? w.shortShop(shop.shop.name) : "The roaster";
      return (
        <Note
          kind="look"
          title={
            day && day.now < day.was
              ? `${name} roasts earlier than you saw`
              : `${name} stopped taking orders for ${day ? w.nearDay(day.was, t.bag.today) : "that roast"}`
          }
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
            <ButtonLink key="bag" to={back.to} look="second" small>
              {back.change}
            </ButtonLink>,
          )}
        </Note>
      );
    }
    case "gone":
      return (
        <Note kind="look" title="Something in your bag is different">
          <span>Somebody was faster, or the roaster changed it. Nothing has been charged.</span>
          {buttons(
            <ButtonLink key="bag" to={back.to} look="second" small>
              {back.see}
            </ButtonLink>,
          )}
        </Note>
      );
    case "no_ship": {
      const pickup = !mustShip && bag.shops.some((s) => s.get === "shipping" && s.offers.includes("pickup"));
      return (
        <Note kind="look" title={`We do not ship to ${w.stateName(t.region)} yet`}>
          <span>
            {t.shipsTo.length > 0 ? `Our roasters ship within ${w.list(t.shipsTo.map(w.stateName))}. ` : ""}
            {mustShip ? "Nothing has been charged." : "You can still pick up at any of them."}
          </span>
          {buttons(second("Change address", onChangeAddress), pickup && second("Pick up instead", onPickup))}
        </Note>
      );
    }
    case "goes_on":
      return (
        <Note kind="look" title="You get this coffee regularly already">
          <span>Would you like more of it each time, or another day? Change the one you have.</span>
          {buttons(
            <ButtonLink key="regular" to={paths.regular(t.id)} look="second" small>
              See it
            </ButtonLink>,
          )}
        </Note>
      );
    case "address":
      return (
        <AddressNote
          says={t.says}
          spelled={t.spelled}
          onUse={onUseAddress}
          onTake={onTakeSpelling}
          onAddUnit={onAddUnit}
          onChange={onChangeAddress}
        />
      );
    case "other":
      return (
        <Note kind="bad" title="That did not work">
          {t.text} You have not been charged.
        </Note>
      );
  }
}
