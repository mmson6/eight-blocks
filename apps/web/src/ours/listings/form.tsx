"use client";

import { type ApiError, addOurListing, type ListingTyped, saveOurListing } from "@eightblocks/contracts";
import { Button, Check, Field, Grid, Inline, Note, Row, Select, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { centsFrom } from "../../shelf/shelf-words";
import { asFact, EMPTY, type Fields } from "./fields";
import { listingPath } from "./path";

/** What goes to the server, or one sentence about what we cannot read. */
function typedOf({ from, until, free, sellsOnline, pickup, ...rest }: Fields): ListingTyped | string {
  const [low, high, freeFrom] = [from, until, free].map((t) => (t.trim() ? centsFrom(t) : undefined));
  if (low === null || high === null || freeFrom === null) return "A price is a number, like 18 or 18.50.";
  if (rest.name.trim().length < 2) return "What is its name?";
  if (rest.postalCode.trim() && !/^\d{5}$/.test(rest.postalCode.trim())) return "A ZIP code has five digits.";
  const lowest = low ?? high;
  return {
    ...rest,
    postalCode: rest.postalCode.trim(),
    prices: lowest === undefined ? null : { fromCents: lowest, untilCents: high ?? lowest },
    freeShippingFromCents: freeFrom ?? null,
    sellsOnline: asFact(sellsOnline),
    pickup: asFact(pickup),
  };
}

const MISSING: Readonly<Record<string, string>> = {
  name: "its name",
  town: "the town",
  postalCode: "the ZIP code",
  website: "a website or a phone number",
};
/** What the server could not read, in words. */
export function factsRefused({ details }: ApiError): string | null {
  if (details.why === "missing" && Array.isArray(details.missing)) {
    return `Before it is public it needs ${w.list(details.missing.map((m) => MISSING[String(m)] ?? String(m)))}.`;
  }
  switch (details.field) {
    case "hours":
      return `We cannot read these hours: “${String(details.unclear)}”. Write them like “Mon to Fri, 7:00 am to 4:00 pm”.`;
    case "phone":
      return "A phone number has ten digits.";
    case "website":
      return "The website is an address, like bluedoor.example.";
    case "prices":
      return "The first price is the lower one.";
    default:
      return details.why === "has_owner"
        ? "It has an owner now, who says what stands there. Load the page again."
        : details.why === "taken_down"
          ? "This page was taken down. Load the page again."
          : null;
  }
}

/** The facts of a listing that nobody owns (Web 10.10), and of a new one. */
export function ListingForm({
  slug,
  start,
  areas,
  isDraft,
  suggestionId,
  next,
}: {
  /** null: it is new. */
  readonly slug: string | null;
  readonly start: Partial<Fields>;
  readonly areas: readonly { readonly slug: string; readonly name: string }[];
  readonly isDraft: boolean;
  readonly suggestionId?: string;
  /** The next one that needs a look. */
  readonly next?: string | null;
}) {
  const router = useRouter();
  const [f, setF] = useState<Fields>({ ...EMPTY, ...start });
  const [checked, setChecked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [known, setKnown] = useState<{ slug: string; name: string; down: boolean } | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const field = (key: keyof Fields) => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => {
      // Another ZIP code is another part of the city.
      setF({ ...f, ...(key === "postalCode" ? { area: "" } : {}), [key]: e.target.value });
      setSaved(false);
    },
  });
  const save = (evenIfKnown: boolean, then: string | null) => {
    const facts = typedOf(f);
    if (typeof facts === "string") return setWrong(facts);
    void run(
      async () => {
        setKnown(null);
        if (slug === null) {
          const added = await askApi(addOurListing, {
            body: { facts, isChecked: checked, evenIfKnown, ...(suggestionId ? { suggestionId } : {}) },
          });
          router.push(listingPath(added.slug));
          return;
        }
        await askApi(saveOurListing, { params: { slug }, body: { facts, isChecked: checked } });
        if (then) return router.push(listingPath(then));
        setSaved(true);
        setChecked(false);
        router.refresh();
      },
      (error) => {
        const { why, slug: same, name } = error.details as Record<string, string>;
        if (slug === null && (why === "known" || why === "taken_down") && same && name) {
          setKnown({ slug: same, name, down: why === "taken_down" });
          return " ";
        }
        return factsRefused(error);
      },
    );
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save(false, null);
  };
  return (
    <form onSubmit={submit} noValidate className="stack" style={{ gap: 20 }}>
      <Grid cols={[1, 2]} gap={14} rowGap={18}>
        <Field label="Name" maxLength={80} {...field("name")} />
        <Field label="Website" inputMode="url" placeholder="bluedoor.example" {...field("website")} />
        <Field label="Street" maxLength={120} {...field("street")} />
        <Grid cols={2} gap={14}>
          <Field label="Town" maxLength={60} {...field("town")} />
          <Field label="ZIP code" inputMode="numeric" maxLength={5} {...field("postalCode")} />
        </Grid>
        <Select
          label="Part of the city"
          options={[
            { value: "", label: "The one of the ZIP code" },
            ...areas.map((a) => ({ value: a.slug, label: a.name })),
          ]}
          {...field("area")}
        />
        <Field label="Phone" type="tel" inputMode="tel" {...field("phone")} />
        <Grid cols={2} gap={14}>
          <Field label="Bag price, from" inputMode="decimal" placeholder="$18" {...field("from")} />
          <Field label="Bag price, to" inputMode="decimal" placeholder="$24" {...field("until")} />
        </Grid>
        <Field label="Free shipping over" optional inputMode="decimal" placeholder="$50" {...field("free")} />
      </Grid>
      <TextArea
        label="Hours"
        rows={3}
        placeholder="Mon to Fri, 7:00 am to 4:00 pm"
        help="As they stand on their website. One line for each part of the week."
        {...field("hours")}
      />
      <Grid cols={[1, 2]} gap={14} rowGap={18}>
        <Select
          label="Do they sell on their website?"
          options={[
            { value: "", label: "We do not know" },
            { value: "yes", label: "Yes, online and at the counter" },
            { value: "no", label: "No, only at the counter" },
          ]}
          {...field("sellsOnline")}
        />
        <Select
          label="Can people order there and pick it up?"
          options={[
            { value: "", label: "We do not know" },
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          {...field("pickup")}
        />
        <Field
          label="When they roast"
          optional
          placeholder="Roasts on Tuesdays"
          help="Only if they say it themselves."
          {...field("roastNote")}
        />
      </Grid>
      <fieldset className="plain-fieldset stack" style={{ gap: 18 }}>
        <legend className="t t--strong">Private to us</legend>
        <Grid cols={[1, 2]} gap={14} rowGap={18}>
          <Field
            label="Their public email"
            type="email"
            optional
            help="The code for a claim goes here."
            {...field("contactEmail")}
          />
          <Field
            label="Instagram"
            optional
            placeholder="@bluedoor"
            help="They can prove who they are with a message from it."
            {...field("instagram")}
          />
          <Field label="Where we read it" placeholder="Their website, read Apr 2" {...field("sourceNote")} />
        </Grid>
        <TextArea label="A note for us" optional rows={2} maxLength={1000} {...field("ourNote")} />
      </fieldset>
      <Check
        checked={checked}
        onChange={(e) => setChecked(e.target.checked)}
        sub={
          isDraft
            ? "With this it is public, and the day of today stands on the page."
            : "The day of today stands on the page."
        }
      >
        I compared it with their website today
      </Check>
      {known ? (
        <Note
          kind="look"
          title={known.down ? `${known.name} asked not to be here` : `We have ${known.name} already`}
        >
          <span>
            <Inline to={listingPath(known.slug)}>Look at it</Inline>. Is this another one?
          </span>
          <div className="note__act">
            <Button look="second" small busy={busy} onClick={() => save(true, null)}>
              Yes, add it
            </Button>
          </div>
        </Note>
      ) : (
        <Wrong>{wrong.trim()}</Wrong>
      )}
      <Row gap={12} wrap>
        <Button type="submit" busy={busy}>
          {slug === null ? "Add it" : "Save"}
        </Button>
        {slug !== null && next ? (
          <Button look="second" onClick={() => save(false, next)}>
            Save, and the next one
          </Button>
        ) : null}
        {slug === null ? (
          <Button look="quiet" onClick={() => router.push(paths.admin("listings"))}>
            Cancel
          </Button>
        ) : null}
        <span role="status">{saved ? "Saved" : ""}</span>
      </Row>
    </form>
  );
}
