"use client";

import { type ConnectPage, letUsLook, saveRates, wouldLike } from "@hereabouts/contracts";
import { Button, Field, Grid, Row, Stack, Text, Toggle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { bpsOf, centsOf, inField, percentInField, poundsOf } from "./typed";

/** "2.6% + 15¢" in one field, because that is how a bill writes it. */
const rateText = (r: { readonly rateBps: number; readonly fixed: number }): string =>
  `${percentInField(r.rateBps)} + ${r.fixed}¢`;
export function rateOf(text: string): { rateBps: number; fixed: number } | null {
  const [percent = "", cents = "0¢"] = text.split("+");
  const rateBps = bpsOf(percent);
  const plain = cents.trim();
  // "15", "15¢" and "$0.15" are all fifteen cents.
  const fixed = /^\d+\s*¢?$/.test(plain) ? Number(plain.replace(/\D/g, "")) : centsOf(plain);
  if (rateBps === null || rateBps > 2000 || fixed === null || fixed > 500) return null;
  return { rateBps, fixed };
}

/** What a sale costs at their own places (Web 18.6). */
export function RatesForm({
  shop,
  rates,
  wholesale,
}: {
  readonly shop: string;
  readonly rates: ConnectPage["rates"];
  readonly wholesale: ConnectPage["wholesale"];
}) {
  const router = useRouter();
  const [f, setFields] = useState({
    counter: rateText(rates.counter),
    website: rateText(rates.website),
    box: inField(rates.box),
    free: inField(rates.freePostage),
    lb: inField(wholesale.centsPerLb),
    bagLb: String(wholesale.bagLb),
    bag: inField(wholesale.bagCents),
  });
  const [saved, setSaved] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const set = (part: Partial<typeof f>) => {
    setFields({ ...f, ...part });
    setSaved(false);
  };
  const counter = rateOf(f.counter);
  const website = rateOf(f.website);
  const box = f.box.trim() === "" ? 0 : centsOf(f.box);
  const free = f.free.trim() === "" ? 0 : centsOf(f.free);
  const lb = f.lb.trim() === "" ? null : centsOf(f.lb);
  const bagLb = poundsOf(f.bagLb);
  const bag = f.bag.trim() === "" ? null : centsOf(f.bag);
  const wrongs = {
    counter: counter === null ? "Write it like 2.6% + 15¢." : null,
    website: website === null ? "Write it like 2.9% + 30¢." : null,
    box: box === null ? "Type an amount, like $0.62." : null,
    free: free === null ? "Type an amount, like $8.10." : null,
    lb: f.lb.trim() !== "" && (lb === null || lb < 1) ? "Type an amount, like $9.50." : null,
    bagLb: bagLb === null || bagLb <= 0 || bagLb > 200 ? "Type a weight, like 5." : null,
    bag: f.bag.trim() !== "" && bag === null ? "Type an amount, like $1.15." : null,
  };
  const show = (key: keyof typeof wrongs) => (tried ? wrongs[key] : null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (
          Object.values(wrongs).some(Boolean) ||
          !counter ||
          !website ||
          box === null ||
          free === null ||
          !bagLb
        )
          return;
        void run(async () => {
          await askApi(saveRates, {
            params: { shop },
            body: {
              counter,
              website,
              box,
              freePostage: free,
              wholesale: { centsPerLb: lb, bagLb, bagCents: bag },
            },
          });
          setSaved(true);
          router.refresh();
        });
      }}
    >
      <Stack gap={18}>
        <Grid cols={[1, 2]} gap={16}>
          <Field
            label="A card at your counter"
            help="2.6% + 15¢ is Square’s usual rate. Yours is on the monthly bill."
            value={f.counter}
            onChange={(e) => set({ counter: e.target.value })}
            wrong={show("counter")}
          />
          <Field
            label="A card on your website"
            help="2.9% + 30¢ is Shopify’s usual rate."
            value={f.website}
            onChange={(e) => set({ website: e.target.value })}
            wrong={show("website")}
          />
          <Field
            label="The box, for each order you mail"
            inputMode="decimal"
            placeholder="$0.62"
            value={f.box}
            onChange={(e) => set({ box: e.target.value })}
            wrong={show("box")}
          />
          <Field
            label="Postage, when you ship for free"
            inputMode="decimal"
            placeholder="$8.10"
            value={f.free}
            onChange={(e) => set({ free: e.target.value })}
            wrong={show("free")}
          />
          {wholesale.sells ? (
            <>
              <Field
                label="What a café pays for a pound"
                optional
                inputMode="decimal"
                help="Without it we count half of what your counter takes."
                value={f.lb}
                onChange={(e) => set({ lb: e.target.value })}
                wrong={show("lb")}
              />
              <Grid cols={2} gap={14}>
                <Field
                  label="Their bag"
                  inputMode="decimal"
                  beside="lb"
                  value={f.bagLb}
                  onChange={(e) => set({ bagLb: e.target.value })}
                  wrong={show("bagLb")}
                />
                <Field
                  label="It costs"
                  optional
                  inputMode="decimal"
                  placeholder="$1.15"
                  value={f.bag}
                  onChange={(e) => set({ bag: e.target.value })}
                  wrong={show("bag")}
                />
              </Grid>
            </>
          ) : null}
        </Grid>
        <Wrong>{wrong}</Wrong>
        <Row gap={14}>
          <Button type="submit" look="second" small busy={busy}>
            Save
          </Button>
          <span role="status">
            {saved ? (
              <Text strong size={15}>
                Saved
              </Text>
            ) : null}
          </span>
        </Row>
      </Stack>
    </form>
  );
}

/** "Tell me when": something that we have not built yet. */
export function TellMeWhen({
  shop,
  feature,
  name,
  asked,
}: {
  readonly shop: string;
  readonly feature: "shopify" | "square" | "bank";
  readonly name: string;
  readonly asked: boolean;
}) {
  const [done, setDone] = useState(asked);
  const { busy, wrong, run } = useCall();
  if (done) {
    return (
      <Text strong size={15} role="status">
        We will tell you
      </Text>
    );
  }
  return (
    <>
      <Button
        look="second"
        small
        busy={busy}
        aria-label={`Tell me when: ${name}`}
        onClick={() =>
          void run(async () => {
            await askApi(wouldLike, { params: { shop }, body: { feature } });
            setDone(true);
          })
        }
      >
        Tell me when
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** Without this nobody of us can open the numbers of a shop, and every look is written down (Web 18.6). */
export function LetUsLook({
  shop,
  until,
  timeZone,
  today,
}: {
  readonly shop: string;
  readonly until: string | null;
  readonly timeZone: string;
  readonly today: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState(until !== null);
  const { wrong, run } = useCall();
  return (
    <>
      <Toggle
        label="Let one of us look at my numbers until tonight"
        sub={
          on && until
            ? `We can look until ${w.deadline(until, timeZone, today)}. We see what you see, and change nothing.`
            : "Without this nobody at Hereabouts can open them. We see what you see, and change nothing."
        }
        on={on}
        onChange={(yes) => {
          setOn(yes);
          void run(async () => {
            try {
              await askApi(letUsLook, { params: { shop }, body: { yes } });
              router.refresh();
            } catch (error) {
              setOn(!yes);
              throw error;
            }
          });
        }}
      />
      <Wrong>{wrong}</Wrong>
    </>
  );
}
