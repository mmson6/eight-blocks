"use client";

import { answerChoice, type Order, payPostage } from "@hereabouts/contracts";
import { Button, Choices, Facts, Field, Muted, Note, P, Sheet, SmallTitle, Stack } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import {
  AddressFields,
  type AddressFieldsHandle,
  asInput,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "../checkout/address-fields";
import { AddressNote, type Spelled } from "../checkout/address-note";
import { CardFields, type CardSettings, whyDeclined } from "../checkout/card-fields";
import type { Elements, StripeScript } from "../checkout/stripe";
import { paths } from "../paths";
import { typedFrom } from "./change-form";
import { nameOf, Top } from "./top";

export interface SavedAddress {
  readonly id: string;
  readonly label: string;
  readonly address: NonNullable<Order["shipTo"]>;
}

/**
 * Where should we send it (Web 3.39)? A pickup becomes a box, or a box goes out once more. The postage is a small payment
 * of its own. If the shop or the mail made the mistake, there is nothing to pay.
 */
export function ShipForm({
  order: o,
  payment,
  saved,
}: {
  readonly order: Order;
  readonly payment: CardSettings;
  readonly saved: readonly SavedAddress[];
}) {
  const router = useRouter();
  const { busy, wrong, run, setWrong } = useCall();
  const free =
    o.choice?.options.includes("ship") === true &&
    (o.choice.kind !== "returned" || o.choice.fault === "carrier");
  const cents = free ? 0 : (o.shipInstead?.cents ?? 0);
  const leaves = o.shipInstead?.leavesOn ?? null;
  const arrives = o.shipInstead?.arrives ?? o.choice?.arrives ?? null;
  const shop = w.shortShop(o.shop.name);

  const [pick, setPick] = useState<string>(o.shipTo ? "other" : (saved[0]?.id ?? "other"));
  const [name, setName] = useState(o.shipTo?.recipient ?? o.pickup?.name ?? "");
  const [typed, setTyped] = useState<TypedAddress>(o.shipTo ? typedFrom(o.shipTo) : noAddress());
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const [unclear, setUnclear] = useState<{ says: string; spelled?: Spelled | undefined } | null>(null);
  const [declined, setDeclined] = useState("");
  const [bank, setBank] = useState<string | null>(null);
  const fields = useRef<AddressFieldsHandle>(null);
  const cards = useRef<{ stripe: StripeScript; elements: Elements } | null>(null);
  const ready = useCallback((stripe: StripeScript, elements: Elements) => {
    cards.current = { stripe, elements };
  }, []);

  const done = () => {
    router.push(paths.order(o.number));
    router.refresh();
  };

  async function send(over = false, use = typed) {
    const from = saved.find((s) => s.id === pick)?.address;
    const gaps: Record<string, string> = {};
    if (!from) {
      if (!name.trim()) gaps.name = "Type the name for the box.";
      Object.assign(gaps, missingInAddress(use));
    }
    setMissing(gaps);
    if (Object.keys(gaps).length > 0) return;
    setUnclear(null);
    setDeclined("");
    const address = {
      ...(from ? asInput(typedFrom(from), from.recipient) : asInput(use, name)),
      overruled: over,
    };
    const card = cards.current;
    if (!free && !card) return setWrong("The card fields are not ready yet. One moment.");

    await run(
      async (key) => {
        if (free) {
          await askApi(
            answerChoice,
            { params: { number: o.number }, body: { option: "ship", address } },
            { key },
          );
          return done();
        }
        if (!card) return;
        const { error } = await card.elements.submit();
        if (error) return;
        const made = await card.stripe.createConfirmationToken({ elements: card.elements });
        if (!made.confirmationToken) {
          setDeclined(made.error?.message ?? "The card fields did not answer. Please try again.");
          return;
        }
        const answer = await askApi(
          payPostage,
          {
            params: { number: o.number },
            body: { address, cardToken: made.confirmationToken.id, totalCents: cents },
          },
          { key },
        );
        if (answer.status === "declined") setDeclined(whyDeclined(answer.because));
        else if (answer.status === "bank_asks") setBank(answer.browserSecret);
        else done();
      },
      (error) => {
        if (error.code === "address_unclear") {
          const d = error.details as { says?: string; spelled?: Spelled };
          setUnclear({ says: d.says ?? "unknown", spelled: d.spelled });
          window.scrollTo({ top: 0, behavior: "smooth" });
          return " ";
        }
        if (error.code === "does_not_ship_there")
          return "Our roasters do not ship there yet. Nothing was charged.";
        if (error.code === "too_late")
          return "This is not possible any more. Go back to the order to see how it stands. Nothing was charged.";
        return null;
      },
    );
  }

  async function goToBank() {
    if (!bank || !cards.current) return;
    const secret = bank;
    setBank(null);
    const { error } = await cards.current.stripe.handleNextAction({ clientSecret: secret });
    if (error) setDeclined("Your bank could not confirm that it is you.");
    else done();
  }

  const when = leaves
    ? `${shop} ships it ${leaves === o.today ? "today" : w.when(leaves, o.today)}.`
    : `${shop} sends it out the day the box is back there.`;
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void send();
      }}
    >
      <Stack gap={[24, 40]}>
        <Top small={nameOf(o)} title="Where should we send it?">
          {when}
          {arrives
            ? ` It arrives ${w.day(arrives.from, o.today)}${arrives.until === arrives.from ? "" : ` or ${w.day(arrives.until, o.today)}`}.`
            : ""}
        </Top>
        {unclear ? (
          <AddressNote
            says={unclear.says}
            spelled={unclear.spelled}
            onUse={() => void send(true)}
            onTake={(s) => {
              const next = { ...s, unit: s.unit ?? "" };
              setTyped(next);
              void send(false, next);
            }}
            onAddUnit={() => {
              setUnclear(null);
              fields.current?.focus("unit");
            }}
            onChange={() => {
              setUnclear(null);
              fields.current?.focus("street");
            }}
          />
        ) : null}
        {saved.length > 0 ? (
          <Choices
            name="to"
            legend="Address"
            hideLegend
            value={pick}
            onChange={setPick}
            options={[
              ...saved.map((s) => ({
                value: s.id,
                title: s.label,
                detail: `${[s.address.street, s.address.unit].filter(Boolean).join(", ")}, ${s.address.city}, ${s.address.region} ${s.address.postalCode}`,
              })),
              {
                value: "other",
                title: "Another address",
                detail: free ? "We check it with USPS" : "We check it with USPS before you pay",
              },
            ]}
          />
        ) : null}
        {pick === "other" || saved.length === 0 ? (
          <Stack gap={12}>
            <Field
              label="Name on the box"
              name="name"
              autoComplete="name"
              value={name}
              wrong={missing.name}
              onChange={(e) => setName(e.target.value)}
            />
            <AddressFields ref={fields} value={typed} wrong={missing} onChange={setTyped} />
          </Stack>
        ) : null}
        <Facts
          rows={[
            [
              "Postage",
              <strong key="p">
                {free
                  ? o.choice?.kind === "returned"
                    ? "Free, we pay it"
                    : `Free, ${shop} pays it`
                  : w.usd(cents)}
              </strong>,
            ],
          ]}
        />
        {free ? null : (
          <Stack gap={12} as="section">
            <SmallTitle as="h2">Card</SmallTitle>
            <CardFields payment={payment} total={cents} onReady={ready} />
          </Stack>
        )}
        <Stack gap={12}>
          {declined ? (
            <Note kind="bad" title="The payment did not go through">
              <span>You have not been charged. {declined}</span>
            </Note>
          ) : null}
          <Wrong>{wrong.trim()}</Wrong>
          <div>
            <Button type="submit" full="phone" busy={busy}>
              {free ? "Ship it to me" : `Pay ${w.usd(cents)} and ship`}
            </Button>
          </div>
          <Muted as="p">
            {o.get === "pickup"
              ? "This works once for each order. From then on it cannot be picked up any more."
              : "If the box comes back a second time, it waits for you at the shop."}
          </Muted>
        </Stack>
      </Stack>
      {bank ? (
        <Sheet title="One more step" onClose={() => setBank(null)}>
          <P>
            Your bank wants to know it is you. It opens its own page or app. We never see what you type there.
          </P>
          <Stack gap={10}>
            <Button full onClick={goToBank}>
              Continue to my bank
            </Button>
            <Button full look="second" onClick={() => setBank(null)}>
              Pay another way
            </Button>
          </Stack>
        </Sheet>
      ) : null}
    </form>
  );
}
