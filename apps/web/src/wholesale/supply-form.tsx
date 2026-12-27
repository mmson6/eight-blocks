"use client";

import { type BusinessAccounts, saveWholesaleOffer } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Field, Note, Row, SmallTitle, Stack, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Offer = NonNullable<BusinessAccounts["offer"]>;
const FIRST: Omit<Offer, "rates"> = {
  takesNew: true,
  deliversMiles: 3,
  ships: false,
  pickup: true,
  samples: true,
  howToPay: null,
};

/** How bags for businesses get there, and the yes to what we take of accounts that find the shop here. */
export function SupplyForm({
  shop,
  offer,
  ratesNow,
}: {
  readonly shop: string;
  /** Null: it begins with this. */
  readonly offer: Offer | null;
  readonly ratesNow: BusinessAccounts["ratesNow"];
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const o = offer ?? FIRST;
  const [takesNew, setTakesNew] = useState(o.takesNew);
  const [delivers, setDelivers] = useState(o.deliversMiles !== null);
  const [miles, setMiles] = useState(String(o.deliversMiles ?? 3));
  const [ships, setShips] = useState(o.ships);
  const [pickup, setPickup] = useState(o.pickup);
  const [samples, setSamples] = useState(o.samples);
  const [howToPay, setHowToPay] = useState(o.howToPay ?? "");
  const [agrees, setAgrees] = useState(false);
  const saw = offer?.rates;
  const isOther =
    saw !== undefined &&
    (saw.firstBps !== ratesNow.firstBps ||
      saw.laterBps !== ratesNow.laterBps ||
      saw.firstMonths !== ratesNow.firstMonths);
  const asks = offer === null || isOther;
  const save = (event: FormEvent) => {
    event.preventDefault();
    const within = Number(miles);
    if (!delivers && !ships && !pickup) return setWrong("Pick at least one way for the bags to get there.");
    if (delivers && !(Number.isInteger(within) && within >= 1 && within <= 50))
      return setWrong("Within how many miles? 1 to 50.");
    if (offer === null && !agrees) return setWrong("Please say yes to what we take, at the end.");
    void run(
      async () => {
        await askApi(saveWholesaleOffer, {
          params: { shop },
          body: {
            takesNew,
            deliversMiles: delivers ? within : null,
            ships,
            pickup,
            samples,
            howToPay: howToPay.trim() || null,
            agreesTo: agrees ? ratesNow : null,
          },
        });
        router.push(paths.shop(shop, offer === null ? "wholesale/prices" : "wholesale"));
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile"
          ? "What we take has changed since you opened this page. Load it again and look once more."
          : error.details.why === "somebody"
            ? `Then nothing would reach ${error.details.who} any more. Leave a way for them, or close that account first.`
            : null,
    );
  };
  return (
    <form noValidate onSubmit={save} style={{ maxWidth: 620 }}>
      <Stack gap={[26, 32]}>
        <Stack gap={10} as="section">
          <SmallTitle as="h2">How do the bags get there?</SmallTitle>
          <Check
            checked={delivers}
            onChange={(e) => setDelivers(e.target.checked)}
            sub="On the workday after the roast"
          >
            We bring them
          </Check>
          {delivers ? (
            <Field
              label="Within how many miles of the shop"
              inputMode="numeric"
              maxLength={2}
              value={miles}
              onChange={(e) => {
                setMiles(e.target.value);
                setWrong("");
              }}
            />
          ) : null}
          <Check
            checked={ships}
            onChange={(e) => setShips(e.target.checked)}
            sub="On the roast day. You buy the label, so put it in your price"
          >
            We ship them with USPS
          </Check>
          <Check
            checked={pickup}
            onChange={(e) => setPickup(e.target.checked)}
            sub="From the workday after the roast"
          >
            They pick them up
          </Check>
        </Stack>
        <Stack gap={10} as="section">
          <SmallTitle as="h2">Who may ask?</SmallTitle>
          <Check
            checked={takesNew}
            onChange={(e) => setTakesNew(e.target.checked)}
            sub="You say yes to each of them once, with their first order"
          >
            Businesses that find us here
          </Check>
          <Check
            checked={samples}
            onChange={(e) => setSamples(e.target.checked)}
            sub="One 12 oz bag, once for each business. You can say no"
          >
            They can ask for a free sample
          </Check>
        </Stack>
        <TextArea
          label="How your own accounts pay you"
          optional
          rows={3}
          maxLength={500}
          value={howToPay}
          onChange={(e) => setHowToPay(e.target.value)}
          help="It stands on your invoices: a check to whom, or a transfer to which bank."
        />
        {asks ? (
          <Note
            kind="info"
            icon="money"
            title={offer === null ? "What it costs you" : "What we take has changed"}
            live={false}
          >
            <span>
              Accounts you bring cost nothing. From accounts that find you here we take {w.ratesSay(ratesNow)}
              , counted from the day you say yes to each. The card or bank fee of their invoice comes off your
              part, too.
              {offer === null ? "" : " Accounts you have keep what they opened with."}
            </span>
            <Check checked={agrees} onChange={(e) => setAgrees(e.target.checked)}>
              Yes, we agree to that
            </Check>
          </Note>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            {offer === null ? "Go on to your prices" : "Save"}
          </Button>
          <ButtonLink look="second" to={paths.shop(shop, "wholesale")}>
            {offer === null ? "Not now" : "Cancel"}
          </ButtonLink>
        </Row>
      </Stack>
    </form>
  );
}
