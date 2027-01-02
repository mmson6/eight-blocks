"use client";

import {
  type AnswerOf,
  type ApiError,
  type FoundCoffee,
  finishImport,
  type getImport,
  type ImportColumn,
  type ImportSource,
  importFromFile,
  importFromStore,
  pathOf,
  setImportColumns,
} from "@eightblocks/contracts";
import { LARGEST_SHEET_MB } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Check,
  Field,
  Grid,
  Icon,
  Inline,
  Muted,
  Note,
  Row,
  Select,
  SmallTitle,
  Stack,
  State,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { sendFile } from "../browser/files";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { centsFrom, gramsFrom, MISSING_SHORT } from "./shelf-words";

type Import = AnswerOf<typeof getImport>;

/** "Find my coffees": the address of their store (Web 8.4). */
export function StoreForm({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const { busy, wrong, run } = useCall();
  return (
    <form
      className="stack"
      style={{ gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          async () => {
            const { id } = await askApi(importFromStore, { params: { shop }, body: { url } });
            router.push(paths.shop(shop, `coffees/import/${id}`));
          },
          (error: ApiError) =>
            error.details.why === "closed"
              ? "Your store is closed to visitors right now. Take a file instead."
              : error.details.why === "no_store"
                ? "We find no Shopify store at this address. Is it the one your customers use? Or take a file."
                : error.details.why === "no_address"
                  ? "This is not an address. Write it like yourstore.com."
                  : error.code === "helper_silent"
                    ? "Your store does not answer right now. Please try again in a minute."
                    : null,
        );
      }}
    >
      <Field
        label="Store address"
        placeholder="yourstore.com"
        inputMode="url"
        autoComplete="url"
        required
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        help="We read your public product list. No password, no app to install. Not on Shopify, or the store is closed to visitors? Take a file."
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button type="submit" busy={busy}>
          Find my coffees
        </Button>
      </div>
    </form>
  );
}

const SYSTEMS: readonly {
  readonly value: ImportSource;
  readonly name: string;
  readonly where: string;
  readonly more?: string;
}[] = [
  {
    value: "shopify",
    name: "Shopify",
    where: "Products, then Export. Choose “CSV for Excel”.",
    more: "Or paste your store address, that is faster",
  },
  {
    value: "square",
    name: "Square",
    where: "Items, then Actions, then Export Library.",
    more: "Square leaves the photos out. We ask you for them",
  },
  {
    value: "squarespace",
    name: "Squarespace",
    where: "Commerce, then Inventory, then Export all.",
    more: "Photos of sizes are not in the file",
  },
  { value: "wix", name: "Wix", where: "Store Products, then More Actions, then Export." },
  { value: "woocommerce", name: "WooCommerce", where: "Products, then Export, then Generate CSV." },
  { value: "csv", name: "A spreadsheet", where: "Use our blank file, one line for each size." },
];

/** Which system, where its export button is, and the file (Web 8.23). */
export function FileForm({ shop }: { readonly shop: string }) {
  const router = useRouter();
  const [system, setSystem] = useState<ImportSource>("shopify");
  const { busy, wrong, run } = useCall();
  const send = (file: File | undefined) => {
    if (!file) return;
    void run(
      async () => {
        const { id } = await sendFile<{ id: string }>(
          pathOf(importFromFile, { params: { shop, source: system }, query: { name: file.name } }),
          file,
        );
        router.push(paths.shop(shop, `coffees/import/${id}/columns`));
      },
      (error) => fileWords(error),
    );
  };
  return (
    <Stack gap={[24, 32]}>
      <fieldset className="plain-fieldset systems">
        <legend className="sr-only">Which system do you use?</legend>
        {SYSTEMS.map((s) => (
          <label key={s.value} className="choice">
            <input
              type="radio"
              name="system"
              value={s.value}
              checked={system === s.value}
              onChange={() => setSystem(s.value)}
            />
            <span className="choice__body">
              <span className="t t--strong">{s.name}</span>
              {system === s.value ? (
                <>
                  <span className="t">{s.where}</span>
                  {s.more ? <span className="t t--muted">{s.more}</span> : null}
                </>
              ) : null}
            </span>
          </label>
        ))}
      </fieldset>
      <label className="file-drop" aria-busy={busy || undefined}>
        <span className="btn">
          <Icon name="up" size={18} />
          {busy ? "Reading the file…" : "Choose the file"}
        </span>
        <Muted>CSV or Excel, up to {LARGEST_SHEET_MB} MB</Muted>
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            send(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}

/** Why we cannot read it. `tooLarge`: what they can do about it. */
export function fileWords(
  error: ApiError,
  tooLarge = `This file is over ${LARGEST_SHEET_MB} MB.`,
): string | null {
  switch (error.details.why) {
    case "a_pdf":
      return "This is a PDF. We need the numbers as CSV or Excel. Your shop system can export them.";
    case "a_picture":
      return "This is a picture. We need the file that your shop system exports, as CSV or Excel.";
    case "empty":
      return "This file is empty.";
    case "not_a_sheet":
      return "We cannot read this file. We need CSV or Excel, with the names of the columns in the first line.";
    default:
      return error.status === 413 || error.details.why === "too_large" ? tooLarge : null;
  }
}

const MEANS: readonly { readonly value: ImportColumn; readonly label: string }[] = [
  { value: "leave_out", label: "Leave out" },
  { value: "name", label: "Name" },
  { value: "size", label: "Size" },
  { value: "price", label: "Price" },
  { value: "description", label: "Your words" },
  { value: "taste", label: "Taste" },
];

/** What each column means, once (Web 8.24). */
export function Columns({ shop, job }: { readonly shop: string; readonly job: Import }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const set = (name: string, means: ImportColumn) =>
    run(async () => {
      await askApi(setImportColumns, {
        params: { shop, id: job.id },
        body: { columns: { [name]: means } },
      });
      router.refresh();
    });
  const n = job.coffees.length;
  // The columns that say something come first. A long file has forty that do not.
  const [used, rest] = [
    (job.columns ?? []).filter((c) => c.means !== "leave_out"),
    (job.columns ?? []).filter((c) => c.means === "leave_out"),
  ];
  const [all, setAll] = useState(false);
  const shown = [...used, ...(all ? rest : rest.slice(0, 4))];
  const hasPrice = used.some((c) => c.means === "price");
  const hasName = used.some((c) => c.means === "name");
  return (
    <Stack gap={[22, 32]}>
      <Table
        cards
        caption="Columns of your file"
        columns={[
          { name: "In your file", width: "26%" },
          { name: "Becomes", width: "34%" },
          { name: "First line" },
        ]}
        rows={shown.map((c) => {
          const select = (
            <Select
              key="select"
              label={c.name}
              hideLabel
              value={c.means}
              disabled={busy}
              onChange={(e) => set(c.name, e.target.value as ImportColumn)}
              options={MEANS}
            />
          );
          return {
            key: c.name,
            cells: [c.name, select, <Muted key="first">{c.first}</Muted>],
          };
        })}
      />
      {rest.length > 4 ? (
        <div>
          <Button look="second" small onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show ${rest.length - 4} more columns`}
          </Button>
        </div>
      ) : null}
      {!hasName || !hasPrice ? (
        <Note
          kind="look"
          title={hasName ? "We found no price. Which column is it?" : "Which column has the names?"}
        />
      ) : n === 0 ? (
        <Note kind="look" title={`${w.count(job.lines, "line")}, and no coffee among them`}>
          Is it the right file? Mugs, gear, and gift cards are left out.
        </Note>
      ) : (
        <Unclear shop={shop} job={job} />
      )}
      <Wrong>{wrong}</Wrong>
      <Row gap={12} wrap>
        <ButtonLink full="phone" to={paths.shop(shop, `coffees/import/${job.id}`)}>
          {n > 0 ? `Bring in ${w.count(n, "coffee")}` : "Look at them"}
        </ButtonLink>
        <ButtonLink look="second" full="phone" to={paths.shop(shop, "coffees/import/file")}>
          Another file
        </ButtonLink>
      </Row>
      <Muted as="p">We remember this for next time. Nothing goes on sale until you publish it.</Muted>
    </Stack>
  );
}

/** "Two sizes were unclear: bag and lg." Asked once, and remembered. */
export function Unclear({ shop, job }: { readonly shop: string; readonly job: Import }) {
  const router = useRouter();
  const [sizes, setSizes] = useState<Readonly<Record<string, string>>>({});
  const { busy, wrong, setWrong, run } = useCall();
  if (job.unclear.length === 0) return null;
  const save = () => {
    const known: Record<string, number> = {};
    for (const [label, typed] of Object.entries(sizes)) {
      if (typed.trim() === "") continue;
      const grams = gramsFrom(typed);
      if (!grams) return setWrong(`We cannot read “${typed}”. Write it like 12 oz or 2 lb.`);
      known[label] = grams;
    }
    if (Object.keys(known).length === 0) return setWrong("Write what they weigh, such as 12 oz.");
    void run(async () => {
      await askApi(setImportColumns, { params: { shop, id: job.id }, body: { sizes: known } });
      router.refresh();
    });
  };
  const some = job.unclear.slice(0, 8);
  return (
    <Note
      kind="look"
      live={false}
      title={
        job.unclear.length === 1
          ? `One size is unclear: “${job.unclear[0]}”`
          : `${w.sentence(w.numberWord(job.unclear.length))} sizes are unclear`
      }
    >
      <Stack gap={12} style={{ paddingTop: 8 }}>
        <Muted as="p">What do they weigh? Without it these sizes stay out.</Muted>
        <Grid cols={[2, 4]} gap={12}>
          {some.map((label) => (
            <Field
              key={label}
              label={`“${label}”`}
              placeholder="12 oz"
              value={sizes[label] ?? ""}
              onChange={(e) => setSizes({ ...sizes, [label]: e.target.value })}
            />
          ))}
        </Grid>
        <Wrong>{wrong}</Wrong>
        <div>
          <Button look="second" small busy={busy} onClick={save}>
            Remember this
          </Button>
        </div>
      </Stack>
    </Note>
  );
}

interface Wish {
  readonly taste: string;
  readonly price: string;
  readonly publish: boolean;
}
const FIRST = 12;

/** What came in, before anything goes on sale (Web 8.5). */
export function CheckImport({ shop, job }: { readonly shop: string; readonly job: Import }) {
  const router = useRouter();
  const [wishes, setWishes] = useState<Readonly<Record<string, Wish>>>({});
  const [all, setAll] = useState(false);
  const { busy, wrong, run } = useCall();
  const fresh = job.coffees.filter((c) => !c.known);
  const known = job.coffees.filter((c) => c.known);
  const left = (c: FoundCoffee, wish: Pick<Wish, "taste" | "price">) =>
    c.missing.filter(
      (m) => !(m === "taste" && wish.taste !== "") && !(m === "price" && centsFrom(wish.price) !== null),
    );
  const wishOf = (c: FoundCoffee): Wish => {
    const typed = wishes[c.ref];
    const base = { taste: c.taste ?? "", price: "", ...typed };
    return { ...base, publish: left(c, base).length === 0 && (typed?.publish ?? true) };
  };
  const set = (c: FoundCoffee, some: Partial<Wish>) =>
    setWishes({ ...wishes, [c.ref]: { ...wishOf(c), publish: wishes[c.ref]?.publish ?? true, ...some } });
  const ready = fresh.filter((c) => left(c, wishOf(c)).length === 0);
  const publish = fresh.filter((c) => wishOf(c).publish);
  const look = fresh.length - ready.length;

  const finish = (drafts: boolean) =>
    run(
      async () => {
        await askApi(finishImport, {
          params: { shop, id: job.id },
          body: {
            coffees: fresh.map((c) => {
              const wish = wishOf(c);
              return {
                ref: c.ref,
                taste: (wish.taste || null) as FoundCoffee["taste"],
                cents: centsFrom(wish.price),
                publish: !drafts && wish.publish,
              };
            }),
          },
        });
        router.push(paths.shop(shop, "coffees"));
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile" ? "These coffees are in already. Look at your list." : null,
    );

  if (fresh.length === 0) {
    return (
      <Stack gap={18} className="narrow-tool">
        <Muted as="p" size={17}>
          {known.length > 0
            ? `All ${known.length} coffees are here already. Nothing comes in twice.`
            : "We found no coffee there. Mugs, gear, and gift cards are left out."}
        </Muted>
        <div>
          <ButtonLink look="second" to={paths.shop(shop, "coffees/import")}>
            Try another way
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  const shown = all ? fresh : fresh.slice(0, FIRST);
  return (
    <Stack gap={22}>
      {job.columns === null ? <Unclear shop={shop} job={job} /> : null}
      {look > 0 ? (
        <Note kind="look" title={`${look} ${look === 1 ? "needs" : "need"} a look`}>
          They stay drafts until you fill in what is missing.{" "}
          {ready.length > 0
            ? `The other ${ready.length === 1 ? "one is" : `${ready.length} are`} ready.`
            : ""}
        </Note>
      ) : null}
      <Table
        cards
        caption="Coffees we found"
        columns={[
          { name: "Coffee" },
          { name: "Taste" },
          { name: "Sizes" },
          { name: "Price" },
          { name: "Needs" },
          { name: "Publish" },
        ]}
        rows={shown.map((c) => {
          const wish = wishOf(c);
          const needs = left(c, wish);
          const sizes = c.sizes.filter((s) => s.grams !== null);
          const taste = (
            <Select
              key="select"
              label={`Taste of ${c.name}`}
              hideLabel
              value={wish.taste}
              onChange={(e) => set(c, { taste: e.target.value })}
              options={[
                ...(c.taste ? [] : [{ value: "", label: "Choose" }]),
                ...Object.entries(w.TASTES).map(([value, label]) => ({ value, label })),
              ]}
            />
          );
          const prices = sizes.map((s) => (s.cents === null ? null : w.price(s.cents)));
          const price = c.missing.includes("price") ? (
            <Field
              key="field"
              label={`Price of ${c.name}`}
              hideLabel
              placeholder="20.00"
              inputMode="decimal"
              value={wish.price}
              onChange={(e) => set(c, { price: e.target.value })}
            />
          ) : (
            prices.filter(Boolean).join(", ")
          );
          const box = (
            <Check
              key="check"
              aria-label={`Publish ${c.name}`}
              checked={wish.publish}
              disabled={needs.length > 0}
              onChange={(e) => set(c, { publish: e.target.checked })}
            >
              {null}
            </Check>
          );
          const state = (
            <State key="state" tone={needs.length > 0 ? "look" : "good"}>
              {needs.length > 0
                ? w.sentence(needs.map((m) => MISSING_SHORT[m].replace(/^no /, "")).join(", "))
                : "Ready"}
            </State>
          );
          return {
            key: c.ref,
            cells: [
              <span key="name" className="with-photo">
                {c.photo ? <img src={c.photo} alt="" className="import-photo" loading="lazy" /> : null}
                <span className="stack">
                  <Text strong>{c.name}</Text>
                  <Muted size={14}>
                    {c.notes.length > 0 ? c.notes.join(", ") : "No tasting notes in the text"}
                  </Muted>
                </span>
              </span>,
              taste,
              sizes.map((s) => w.weight(s.grams ?? 0)).join(", ") || "Not clear",
              price,
              state,
              box,
            ],
          };
        })}
      />
      {fresh.length > FIRST ? (
        <Row between>
          <Muted size={14}>
            Showing {shown.length} of {fresh.length}
          </Muted>
          <Button look="second" small onClick={() => setAll(!all)}>
            {all ? "Show fewer" : "Show the rest"}
          </Button>
        </Row>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        {publish.length > 0 ? (
          <Button busy={busy} onClick={() => finish(false)}>
            Publish {w.count(publish.length, "coffee")}
          </Button>
        ) : null}
        <Button look={publish.length > 0 ? "second" : "main"} busy={busy} onClick={() => finish(true)}>
          Keep all as drafts
        </Button>
      </Row>
      {known.length > 0 ? (
        <Muted as="p">
          {w.list(known.slice(0, 5).map((c) => c.name))}
          {known.length > 5 ? ` and ${known.length - 5} more` : ""} {known.length === 1 ? "is" : "are"} here
          already, so {known.length === 1 ? "it does" : "they do"} not come in again.
        </Muted>
      ) : null}
      {job.skipped.length > 0 ? (
        <details className="more-text">
          <summary>{w.count(job.skipped.length, "other item")} left out</summary>
          <Muted as="p">{job.skipped.slice(0, 200).join(", ")}.</Muted>
          <Muted as="p">
            Is one of them a coffee? <Inline to={paths.shop(shop, "coffees/new")}>Add it by hand</Inline>.
          </Muted>
        </details>
      ) : null}
      <SmallTitle as="h2" className="sr-only">
        What happens next
      </SmallTitle>
      <Muted as="p" size={14}>
        They come in with all your roast days. Photos follow a moment later.
      </Muted>
    </Stack>
  );
}
