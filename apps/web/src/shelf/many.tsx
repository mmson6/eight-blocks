"use client";

import { type AnswerOf, type CoffeeLine, changeMany, type ManyChange } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Chips,
  Field,
  Grid,
  Muted,
  Note,
  Row,
  Select,
  Stack,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { ALL_GRINDS, centsFrom, MISSING_SHORT } from "./shelf-words";

type Look = AnswerOf<typeof changeMany>;
type What = ManyChange["what"];
type Grind = (typeof ALL_GRINDS)[number];

/** One change for several coffees, shown before it happens (Web 8.16). */
export function ChangeMany({
  shop,
  coffees,
  days,
  first,
}: {
  readonly shop: string;
  readonly coffees: readonly CoffeeLine[];
  readonly days: readonly { readonly id: string; readonly weekday: number }[];
  readonly first: readonly string[];
}) {
  const router = useRouter();
  const [ids, setIds] = useState<readonly string[]>(first);
  const [what, setWhat] = useState<What>("price");
  const [how, setHow] = useState<"add" | "take_off" | "set">("add");
  const [amount, setAmount] = useState("1.00");
  const chosen = coffees.filter((c) => ids.includes(c.id));
  // The sizes that they have, the most common one first.
  const sizes = useMemo(() => {
    const all = new Map<number, { label: string; n: number }>();
    for (const s of coffees.filter((c) => c.kind === "coffee").flatMap((c) => c.sizes)) {
      all.set(s.grams, { label: s.label, n: (all.get(s.grams)?.n ?? 0) + 1 });
    }
    return [...all].sort((a, b) => b[1].n - a[1].n);
  }, [coffees]);
  const [grams, setGrams] = useState(sizes[0]?.[0] ?? 340);
  const [on, setOn] = useState<"yes" | "no">("no");
  const [some, setSome] = useState<readonly string[]>(days[0] ? [days[0].id] : []);
  const [grinds, setGrinds] = useState<readonly Grind[]>(ALL_GRINDS);
  const [look, setLook] = useState<Look | null>(null);
  const { busy, wrong, setWrong, run } = useCall();

  const cents = centsFrom(amount);
  const change = useMemo((): ManyChange | null => {
    if (what === "price") return cents ? { what, how, cents, grams } : null;
    if (what === "days") return { what, days: [...some] };
    if (what === "on_sale") return { what, on: on === "yes" };
    return grinds.length > 0 ? { what, grinds: [...grinds] } : null;
  }, [what, how, cents, grams, some, on, grinds]);
  const key = ids.join();
  useEffect(() => {
    if (!change || key === "") return setLook(null);
    let over = false;
    const wait = setTimeout(() => {
      askApi(changeMany, { params: { shop }, body: { ids: key.split(","), change, look: true } })
        .then((a) => !over && setLook(a))
        .catch(() => !over && setLook(null));
    }, 200);
    return () => {
      over = true;
      clearTimeout(wait);
    };
  }, [change, key, shop]);

  const save = () => {
    if (!change) return setWrong(what === "price" ? "Write the dollars like 1.00." : "Choose at least one.");
    if (ids.length === 0) return setWrong("Choose at least one coffee.");
    void run(
      async () => {
        await askApi(changeMany, { params: { shop }, body: { ids: [...ids], change, look: false } });
        router.push(paths.shop(shop, "coffees"));
        router.refresh();
      },
      (error) => (error.details.why === "too_low" ? "One of them would cost less than $1." : null),
    );
  };
  const n = look?.lines.length ?? 0;
  const noun = { price: "price", days: "coffee", on_sale: "coffee", grinds: "coffee" }[what];
  const numbers = what === "price" && look?.lines.some((l) => l.keepsNow !== null);
  const losing = look?.lines.filter((l) => l.missing.length > 0) ?? [];
  return (
    <Stack gap={[24, 36]}>
      <Grid cols={[1, 3]} gap={14}>
        <Select
          label="What"
          value={what === "price" ? `price:${grams}` : what}
          onChange={(e) => {
            const [kind, size] = e.target.value.split(":");
            setWhat(kind as What);
            if (size) setGrams(Number(size));
          }}
          options={[
            ...sizes.map(([g, s]) => ({ value: `price:${g}`, label: `Price of the ${s.label} bag` })),
            { value: "days", label: "Roast day" },
            { value: "on_sale", label: "On sale or not" },
            { value: "grinds", label: "Grinds" },
          ]}
        />
        {what === "price" ? (
          <>
            <Select
              label="How"
              value={how}
              onChange={(e) => setHow(e.target.value as typeof how)}
              options={[
                { value: "add", label: "Add" },
                { value: "take_off", label: "Take off" },
                { value: "set", label: "Set to" },
              ]}
            />
            <Field
              label="Dollars"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </>
        ) : null}
        {what === "on_sale" ? (
          <Select
            label="How"
            value={on}
            onChange={(e) => setOn(e.target.value as typeof on)}
            options={[
              { value: "no", label: "Sold out for now" },
              { value: "yes", label: "On sale" },
            ]}
          />
        ) : null}
      </Grid>
      {what === "days" ? (
        <Chips
          label="Roast days"
          wrap
          options={days.map((d) => ({ value: d.id, label: w.weekdayLong(d.weekday) }))}
          chosen={some}
          onPress={(id) => setSome(some.includes(id) ? some.filter((x) => x !== id) : [...some, id])}
        />
      ) : null}
      {what === "grinds" ? (
        <Chips
          label="Grinds"
          wrap
          options={ALL_GRINDS.map((g) => ({ value: g, label: w.sentence(w.grind(g)) }))}
          chosen={grinds}
          onPress={(g) => setGrinds(grinds.includes(g) ? grinds.filter((x) => x !== g) : [...grinds, g])}
        />
      ) : null}
      <fieldset className="plain-fieldset">
        <legend className="field__label">Which coffees?</legend>
        <div className="checks">
          {coffees.map((c) => (
            <Check
              key={c.id}
              checked={ids.includes(c.id)}
              onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id))}
            >
              {c.name}
            </Check>
          ))}
        </div>
      </fieldset>
      {look && n > 0 ? (
        <Table
          caption="What will change"
          columns={[
            { name: "Coffee" },
            { name: "Now", right: what === "price" },
            { name: "New", right: what === "price" },
            ...(numbers ? [{ name: "You keep, at the counter" }, { name: "Bags you can lose" }] : []),
          ]}
          rows={look.lines.map((l) => ({
            key: l.id,
            phone: {
              title: l.name,
              sub: numbers && l.canLose !== null ? `You can lose ${l.canLose} of 100 bags` : `Now ${l.now}`,
              value: l.after,
              ...(numbers ? { under: `now ${l.now}` } : {}),
            },
            cells: [
              l.name,
              l.now,
              <Text key="new" strong>
                {l.after}
              </Text>,
              ...(numbers
                ? [
                    l.keepsNow === null || l.keepsThen === null
                      ? ""
                      : `${w.usd(l.keepsNow)} → ${w.usd(l.keepsThen)}`,
                    l.canLose === null ? "" : `${l.canLose} of 100`,
                  ]
                : []),
            ],
          }))}
        />
      ) : null}
      {look && losing.length > 0 ? (
        <Note kind="look" title={`${w.count(losing.length, "coffee")} would leave your page`}>
          {losing.map((l) => `${l.name}: ${l.missing.map((m) => MISSING_SHORT[m]).join(", ")}`).join(". ")}.
        </Note>
      ) : null}
      {what === "price" && look && n > 0 ? (
        <Note title="Counts for new orders only" live={false}>
          {look.ordered > 0
            ? `${w.count(look.ordered, "bag")} already ordered ${look.ordered === 1 ? "keeps" : "keep"} the old price. `
            : ""}
          People with a coffee in their bag see the new price before they pay.
        </Note>
      ) : null}
      {what === "price" && ids.length > 0 && look && n < chosen.length ? (
        <Muted as="p">
          {w.count(chosen.length - n, "coffee")} {chosen.length - n === 1 ? "has" : "have"} no bag of this
          size.
        </Muted>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Row gap={12} wrap>
        <Button full="phone" busy={busy} onClick={save}>
          {n > 0 ? `Change ${w.count(n, noun)}` : "Change them"}
        </Button>
        <ButtonLink look="second" full="phone" to={paths.shop(shop, "coffees")}>
          Cancel
        </ButtonLink>
      </Row>
    </Stack>
  );
}
