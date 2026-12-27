"use client";

import { lookAtStart, openCompany, type StartLook } from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Field,
  Grid,
  Muted,
  P,
  Panel,
  Select,
  SmallTitle,
  Split,
  Stack,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { asInput, noAddress, type TypedAddress } from "../checkout/address-fields";
import { paths } from "../paths";
import { type BusinessTyped, businessTyped, forgetBusiness, keepBusiness } from "./typed";
import { useAddress } from "./use-address";

const KINDS = Object.entries(w.COMPANY_KINDS).map(([value, label]) => ({ value, label }));
const WAIT_MS = 300;

/** "Open a business account" (Web 13.9). Whoever is not signed in types first and signs in then. */
export function OpenForm({
  market,
  email,
  shop,
  start: first,
}: {
  readonly market: string;
  /** Orders and invoices go there. Null: nobody is signed in. */
  readonly email: string | null;
  /** The roaster whose own link they came through. */
  readonly shop: { readonly slug: string; readonly name: string } | null;
  /** For twelve people, before anything is typed. */
  readonly start: StartLook;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<BusinessTyped["kind"]>("office");
  const [drinkers, setDrinkers] = useState("12");
  const [sellsItOn, setSellsItOn] = useState(false);
  const [start, setStart] = useState(first);
  const send = (how: { readonly address: TypedAddress; readonly overruled: boolean }) => {
    const people = Number(drinkers);
    const gaps: Record<string, string> = {};
    if (!name.trim()) gaps.company = "What is it called?";
    if (kind === "office" && !(Number.isInteger(people) && people >= 1 && people <= 5000))
      gaps.drinkers = "A number, please.";
    if (!a.isWhole(how.address, gaps)) return;
    if (email === null) {
      keepBusiness({ name, kind, drinkers, sellsItOn, address: how.address });
      router.push(paths.signIn(paths.business("", "", { with: shop?.slug })));
      return;
    }
    void run(
      async (key) => {
        const { slug } = await askApi(
          openCompany,
          {
            body: {
              market,
              with: shop?.slug ?? null,
              name: name.trim(),
              kind,
              drinkers: kind === "office" ? people : null,
              sellsItOn,
              address: asInput(how.address, name),
              overruled: how.overruled,
              email,
            },
          },
          { key },
        );
        forgetBusiness();
        router.push(paths.business(slug, sellsItOn ? "details" : "order", { new: "1" }));
      },
      (error) =>
        a.says(error) ??
        (error.code === "does_not_ship_there"
          ? `Roasters here supply businesses in ${w.list(((error.details as { shipsTo?: string[] }).shipsTo ?? []).map(w.stateName))} only.`
          : error.code === "too_often"
            ? "You order for ten businesses already. Write to us if you need more."
            : null),
    );
  };
  const a = useAddress(noAddress(first.resale?.region ?? ""), send);

  // Back from signing in: everything stands there again.
  const { setAddress } = a;
  const isFilled = useRef(false);
  useEffect(() => {
    if (isFilled.current) return;
    isFilled.current = true;
    const kept = businessTyped();
    if (!kept) return;
    setName(kept.name);
    setKind(kept.kind);
    setDrinkers(kept.drinkers);
    setSellsItOn(kept.sellsItOn);
    setAddress(kept.address);
  }, [setAddress]);

  // The card at the right follows the number of people and the ZIP code.
  const people = kind === "office" ? Math.min(5000, Math.max(1, Math.trunc(Number(drinkers)) || 12)) : 12;
  const zip = /^\d{5}/.exec(a.address.postalCode.trim())?.[0];
  const asked = useRef(`12 `);
  useEffect(() => {
    const wish = `${people} ${zip ?? ""}`;
    if (wish === asked.current) return;
    const wait = setTimeout(() => {
      asked.current = wish;
      void askApi(lookAtStart, { query: { market, people, ...(zip ? { zip } : {}) } }).then(
        (look) => {
          if (asked.current === wish) setStart(look);
        },
        // The form works without it.
        () => undefined,
      );
    }, WAIT_MS);
    return () => clearTimeout(wait);
  }, [people, zip, market]);

  const isOffice = kind === "office";
  return (
    <Split
      width={320}
      gap={[28, 48]}
      side={
        <Panel>
          <Stack gap={8}>
            <SmallTitle as="h2">
              {isOffice ? `A good start for ${w.count(people, "person", "people")}` : "How much is in a bag"}
            </SmallTitle>
            <p className="amount" style={{ fontSize: 26 }} aria-live="polite">
              {isOffice ? w.startAmount(start) : w.inPounds(1)}
            </p>
            <Muted as="p" size={15}>
              {w.startSays(
                isOffice ? start : { ...start, cups: Math.round(start.cups / start.bags) },
                isOffice,
              )}
            </Muted>
          </Stack>
        </Panel>
      }
    >
      <form
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send({ address: a.address, overruled: false });
        }}
      >
        <Stack gap={[20, 26]}>
          {a.note}
          <Grid cols={[1, 2]} gap={14}>
            <Field
              label="Business name"
              name="company"
              autoComplete="organization"
              maxLength={100}
              value={name}
              wrong={a.missing.company}
              onChange={(e) => {
                setName(e.target.value);
                setWrong("");
              }}
            />
            <Select
              label="What kind"
              name="kind"
              value={kind}
              options={KINDS}
              onChange={(e) => {
                const next = e.target.value as BusinessTyped["kind"];
                setKind(next);
                // An office drinks it, the others mostly sell it on. It can still be changed below.
                setSellsItOn(next !== "office");
              }}
            />
          </Grid>
          {isOffice ? (
            <Field
              label="How many people drink coffee"
              name="drinkers"
              inputMode="numeric"
              maxLength={4}
              value={drinkers}
              wrong={a.missing.drinkers}
              onChange={(e) => setDrinkers(e.target.value)}
            />
          ) : null}
          <Stack gap={12} as="section">
            <SmallTitle as="h2">Deliver to</SmallTitle>
            {a.fields}
          </Stack>
          <Choices
            name="resell"
            legend="Do you resell the coffee?"
            value={sellsItOn ? "yes" : "no"}
            onChange={(v) => setSellsItOn(v === "yes")}
            options={[
              {
                value: "no",
                title: "No, we drink it",
                detail: "Then sales tax is added, as in any shop",
              },
              {
                value: "yes",
                title: "Yes, by the bag or cup",
                detail: `Send your ${w.resalePaper(a.address.region.toUpperCase() || (start.resale?.region ?? ""), start.resale?.form ?? null)} on the next page and pay no sales tax`,
              },
            ]}
          />
          <Wrong>{wrong.trim()}</Wrong>
          <Stack gap={10}>
            <div>
              <Button type="submit" busy={busy} full="phone">
                {email === null ? "Sign in and open the account" : "Open the account"}
              </Button>
            </div>
            <Muted size={14} as="p">
              {shop
                ? `${shop.name} sees it at once, because you came through its link. `
                : "Each roaster says yes to a new business once, with your first order. "}
              Opening an account costs nothing, and you can close it any day.
            </Muted>
          </Stack>
        </Stack>
      </form>
    </Split>
  );
}

/** Whoever orders for more than one business picks one. */
export const Intro = ({ shop }: { readonly shop: string | null }) => (
  <P size={17}>
    {shop
      ? `5 lb bags from ${shop}, and from other roasters nearby if you like. No contract.`
      : "5 lb bags from roasters nearby. No contract."}
  </P>
);
