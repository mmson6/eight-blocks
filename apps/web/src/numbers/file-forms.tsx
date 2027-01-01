"use client";

import {
  bringFile,
  dropFile,
  type FilePage,
  type NameMeans,
  type OwnPlace,
  pathOf,
  sendNumbersFile,
  setFileColumns,
} from "@eightblocks/contracts";
import { LARGEST_SHEET_MB } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Check,
  Facts,
  Icon,
  Muted,
  Note,
  Row,
  Segments,
  Select,
  Stack,
  Table,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { sendFile } from "../browser/files";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { fileWords } from "../shelf/import-forms";
import { ALWAYS, OWN, ROAST_MEANING, SALES_MEANING, WHERE } from "./file-words";

type Look = NonNullable<FilePage["look"]>;

/** Which place, where the export button is, and the file (Web 18.7). */
export function SendNumbersFile({
  shop,
  kind,
  place: first,
}: {
  readonly shop: string;
  readonly kind: "sales" | "roast_log";
  readonly place: OwnPlace | null;
}) {
  const router = useRouter();
  const [place, setPlace] = useState<OwnPlace>(first ?? "website");
  const { busy, wrong, run } = useCall();
  const send = (file: File | undefined) => {
    if (!file) return;
    void run(
      async () => {
        const { id } = await sendFile<{ id: string }>(
          pathOf(sendNumbersFile, {
            params: { shop },
            query: { kind, name: file.name.slice(0, 300), ...(kind === "sales" ? { place } : {}) },
          }),
          file,
        );
        router.push(paths.shop(shop, `review/files/${id}`));
      },
      (error) => fileWords(error, `This file is over ${LARGEST_SHEET_MB} MB. Take fewer months.`),
    );
  };
  return (
    <Stack gap={[28, 36]}>
      {kind === "sales" ? (
        <Segments
          label="Whose orders are in it?"
          value={place}
          onChange={setPlace}
          options={[
            { value: "website", label: OWN.website },
            { value: "counter", label: OWN.counter },
            { value: "wholesale", label: OWN.wholesale },
          ]}
        />
      ) : null}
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
      <Stack gap={[8, 12]} as="section">
        <Title>Where do I find it?</Title>
        {kind === "sales" ? (
          <Facts sentences rows={WHERE.map((x) => [x.name, x.where] as const)} />
        ) : (
          <Muted size={16}>
            Artisan, Cropster, and RoasTime can export their list of roasts. We need the day, the coffee, and
            the two weights: green in, roasted out. Pounds, kilograms, and grams all work.
          </Muted>
        )}
      </Stack>
    </Stack>
  );
}

const keyOfMeans = (m: NameMeans | undefined): string =>
  m === undefined ? "" : m.as === "coffee" ? `coffee|${m.coffeeId ?? ""}|${m.grams ?? ""}` : m.as;
function meansOfKey(key: string): NameMeans | null {
  if (key === "") return null;
  const [as, coffeeId, grams] = key.split("|");
  if (as === "coffee") return { as, coffeeId: coffeeId || null, grams: grams ? Number(grams) : null };
  return { as: as as "goods" | "drinks_and_food" | "leave_out" };
}

/** What a name in the file is for us. A size is asked only when the name does not say it. */
function NameSelect({
  name,
  look,
  isRoast,
  needsSize,
  value,
  onChange,
  wrong,
}: {
  readonly name: string;
  readonly look: Look;
  readonly isRoast: boolean;
  readonly needsSize: boolean;
  readonly value: NameMeans | undefined;
  readonly onChange: (means: NameMeans | null) => void;
  readonly wrong: string | null;
}) {
  const own = look.coffees.flatMap((c) =>
    needsSize && !isRoast && c.sizes.length > 0
      ? c.sizes.map((s) => ({ value: `coffee|${c.id}|${s.grams}`, label: `${c.name}, ${s.label}` }))
      : [{ value: `coffee|${c.id}|`, label: c.name }],
  );
  const now = keyOfMeans(value);
  const others = isRoast
    ? [{ value: "leave_out", label: "Leave it out" }]
    : [
        { value: "coffee||", label: "Coffee, but none of these" },
        { value: "drinks_and_food", label: "Drinks or food" },
        { value: "goods", label: "Not coffee: a mug, filters. Count it only for the tax" },
        { value: "leave_out", label: "Leave it out" },
      ];
  const all = [...own, ...others];
  return (
    <Select
      hideLabel
      label={name}
      value={now}
      onChange={(e) => onChange(meansOfKey(e.target.value))}
      options={[
        { value: "", label: "Choose" },
        ...(now !== "" && !all.some((o) => o.value === now)
          ? [{ value: now, label: nameOfMeans(value, look) }]
          : []),
        ...all,
      ]}
      wrong={wrong}
    />
  );
}
function nameOfMeans(m: NameMeans | undefined, look: Look): string {
  if (!m) return "Choose";
  if (m.as !== "coffee")
    return m.as === "goods" ? "Not coffee" : m.as === "drinks_and_food" ? "Drinks or food" : "Left out";
  const coffee = look.coffees.find((c) => c.id === m.coffeeId);
  if (!coffee) return "Coffee, but none of these";
  const size = coffee.sizes.find((s) => s.grams === m.grams);
  return size ? `${coffee.name}, ${size.label}` : coffee.name;
}

interface FileProps {
  readonly shop: string;
  readonly id: string;
  readonly kind: "sales" | "roast_log";
  readonly look: Look;
  /** We know this store by its columns, so nobody has to check them. */
  readonly known: boolean;
  /** It came from a connected store. Then there are no columns, and nothing can be thrown away. */
  readonly connected: FilePage["connected"];
  readonly back: string;
}
const wordsOf = (kind: FileProps["kind"]): Readonly<Record<string, string>> =>
  kind === "roast_log" ? ROAST_MEANING : SALES_MEANING;
const countOf = (kind: FileProps["kind"], n: number): string =>
  kind === "roast_log" ? w.count(n, "batch", "batches") : w.count(n, "order");

/** What is in a file, before anything of it counts (Web 18.7). */
export function LookAtFile(props: FileProps) {
  const { shop, id, kind, look, known, connected, back } = props;
  const router = useRouter();
  const isRoast = kind === "roast_log";
  const [names, setNames] = useState<Readonly<Record<string, NameMeans>>>({});
  const [people, setPeople] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();

  const setName = (key: string, means: NameMeans | null) => {
    const { [key]: _, ...rest } = names;
    setNames(means ? { ...rest, [key]: means } : rest);
  };
  const isReady = look.missing.length === 0;
  const add = () => {
    setTried(true);
    if (!isReady || look.open.some((n) => !names[n.key])) return;
    void run(
      async () => {
        const { week } = await askApi(bringFile, { params: { shop, id }, body: { names, people } });
        router.push(
          isRoast ? paths.shop(shop, "roasts/log") : paths.shop(shop, "review", week ? { week } : {}),
        );
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile"
          ? "This file is in already."
          : error.details.field === "names"
            ? "Please say what each name is."
            : null,
    );
  };
  return (
    <Stack gap={[28, 40]}>
      {isReady ? <WhatIsNew {...props} /> : <WhichColumn {...props} />}
      {look.unread.length > 0 ? (
        <Note kind="look" title="We cannot read some of the days">
          <span>
            They look like this: {look.unread.map((u) => `“${u}”`).join(", ")}. These lines are left out.
          </span>
        </Note>
      ) : null}
      {look.open.length > 0 ? (
        <Stack gap={[8, 12]} as="section">
          <Title>
            {look.open.length === 1
              ? "One name we do not know"
              : `${w.sentence(w.numberWord(look.open.length))} names we do not know`}
          </Title>
          <ul className="file-names">
            {look.open.map((n) => (
              <li key={n.key}>
                <span className="file-names__name">
                  <strong>“{n.name}”</strong>
                  <small>
                    {isRoast
                      ? w.count(n.times, "batch", "batches")
                      : `${w.count(n.times, "time")}, ${w.usd(n.cents)}`}
                  </small>
                </span>
                <NameSelect
                  name={n.name}
                  look={look}
                  isRoast={isRoast}
                  needsSize={n.grams === null}
                  value={names[n.key]}
                  onChange={(m) => setName(n.key, m)}
                  wrong={tried && !names[n.key] ? "Say what it is." : null}
                />
              </li>
            ))}
          </ul>
          <Muted>We remember it for next time.</Muted>
        </Stack>
      ) : null}
      {connected ? null : known && isReady ? (
        <details className="file-known">
          <summary>How we read your file</summary>
          <ColumnsOfIt {...props} call={{ busy, run }} />
        </details>
      ) : (
        <Stack gap={[8, 12]} as="section">
          <Title>How we read your file</Title>
          <ColumnsOfIt {...props} call={{ busy, run }} />
        </Stack>
      )}
      {look.names.length > 0 ? (
        <details className="file-known" open={connected?.isFirst}>
          <summary>What we took {look.names.length === 1 ? "the other name" : "the other names"} for</summary>
          <ul className="file-names">
            {look.names.map((n) => (
              <li key={n.key}>
                <span className="file-names__name">
                  <strong>“{n.name}”</strong>
                </span>
                <NameSelect
                  name={n.name}
                  look={look}
                  isRoast={isRoast}
                  needsSize={false}
                  value={names[n.key] ?? (n.means as NameMeans)}
                  onChange={(m) => setName(n.key, m)}
                  wrong={null}
                />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {look.hasPeople ? (
        <Check
          checked={people}
          onChange={(e) => setPeople(e.target.checked)}
          sub="We match the email addresses with the orders before. Only you see names, and we never write to anybody on our own."
        >
          Use the emails, to see who comes back
        </Check>
      ) : null}
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          {look.fresh > 0 && isReady ? (
            <Button busy={busy} onClick={add}>
              Add {countOf(kind, look.fresh)}
            </Button>
          ) : null}
          {connected ? (
            <ButtonLink look="second" to={back}>
              Not now
            </ButtonLink>
          ) : (
            <Button
              look="second"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(dropFile, { params: { shop, id } });
                  router.push(back);
                })
              }
            >
              {look.fresh > 0 ? "Cancel" : "Close"}
            </Button>
          )}
        </Row>
      </Stack>
    </Stack>
  );
}

/** "All 31 orders are new", "12 are new, 19 were already here" */
function howManyAreNew(kind: FileProps["kind"], { fresh, found }: Look): string {
  const before = found - fresh;
  if (before === 0) return found === 1 ? "It is new" : `All ${countOf(kind, found)} are new`;
  if (fresh === 0)
    return found === 1 ? "It was here already" : `All ${countOf(kind, found)} were here already`;
  return `${fresh} ${fresh === 1 ? "is" : "are"} new, ${before} ${before === 1 ? "was" : "were"} already here`;
}
function WhatIsNew({ kind, look, connected }: FileProps) {
  const isRoast = kind === "roast_log";
  const [title, text] = connected
    ? connected.isFirst
      ? [
          "Look once. Then the rest comes in by itself",
          "Below you see what we take each name for. Nothing of it counts yet.",
        ]
      : [
          "Say what it is, and they come in",
          "An order with a name that we do not know waits as a whole. We remember what you say.",
        ]
    : [
        howManyAreNew(kind, look),
        `We compare ${isRoast ? "their numbers" : "order numbers"}, so uploading twice never counts twice.`,
      ];
  return (
    <Note icon="check" title={title}>
      <span>
        {text}
        {look.skipped > 0
          ? ` ${w.count(look.skipped, "line")} ${look.skipped === 1 ? "is" : "are"} left out: ${isRoast ? "a weight is missing" : "cancelled, not paid, or empty"}.`
          : ""}
        {look.replacesTyped
          ? ` You typed a number for some of these days. ${connected ? "What comes from there" : "The file"} takes its place.`
          : ""}
      </span>
    </Note>
  );
}

const WhichColumn = ({ kind, look }: FileProps) => (
  <Note
    kind="look"
    title={`Which column is ${w.list(
      look.missing.map((m) => `“${wordsOf(kind)[m] ?? m}”`),
      "and",
    )}?`}
  >
    <span>We did not find it in your file. Choose it below, then we can read the rest.</span>
  </Note>
);

/** Which column of the file means what. Each choice reads the file once more. */
function ColumnsOfIt({
  shop,
  id,
  kind,
  look,
  call: { busy, run },
}: FileProps & { readonly call: Pick<ReturnType<typeof useCall>, "busy" | "run"> }) {
  const router = useRouter();
  const words = wordsOf(kind);
  const used = new Map(look.columns.map((c) => [c.means, c] as const));
  const isShown = (m: string) =>
    used.has(m) || ALWAYS[kind].includes(m) || (m === "item_price" && look.missing.includes("amount"));
  const setColumn = (means: string, title: string) =>
    void run(async () => {
      await askApi(setFileColumns, { params: { shop, id }, body: { columns: { [means]: title } } });
      router.refresh();
    });
  return (
    <Table
      cards
      caption="Columns of the file"
      columns={[
        { name: "We need", width: "32%" },
        { name: "In your file", width: "38%" },
        { name: "Example" },
      ]}
      rows={Object.keys(words)
        .filter((m) => look.meanings.includes(m) && isShown(m))
        .map((m) => ({
          key: m,
          cells: [
            words[m] ?? m,
            <Select
              key="title"
              hideLabel
              label={`Column for “${words[m] ?? m}”`}
              disabled={busy}
              value={used.get(m)?.title ?? ""}
              onChange={(e) => setColumn(m, e.target.value)}
              options={[
                { value: "", label: "Not in the file" },
                ...look.titles.filter((t) => t !== "").map((t) => ({ value: t, label: t })),
              ]}
            />,
            <Text key="example" tone="muted" className="t--break">
              {used.get(m)?.example ?? ""}
            </Text>,
          ],
        }))}
    />
  );
}
