"use client";

import { type GreenHere, greenIsHere } from "@eightblocks/contracts";
import { Button, Choices, Field, Muted, Note, Select, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { poundsOf } from "./typed";

const OTHER = "other";
const NEW = "new";
const lb = (n: number): string => `${n.toLocaleString("en-US")} lb`;

/** What was on its way and is here now, or something that nobody has ordered here. */
export function GreenIsHere({ shop, page: p }: { readonly shop: string; readonly page: GreenHere }) {
  const router = useRouter();
  const [what, setWhat] = useState(p.waits[0]?.id ?? OTHER);
  const [lot, setLot] = useState(p.lots[0]?.id ?? NEW);
  const [name, setName] = useState("");
  const waits = p.waits.find((x) => x.id === what) ?? null;
  const [weight, setWeight] = useState(waits ? String(waits.pounds) : "");
  const [done, setDone] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const choose = (id: string) => {
    setWhat(id);
    const next = p.waits.find((x) => x.id === id);
    setWeight(next ? String(next.pounds) : "");
    setWrong("");
  };
  const save = () => {
    const pounds = poundsOf(weight);
    if (pounds === null || pounds <= 0) return setWrong("Type the weight, like 132, or 60 kg.");
    if (!waits && lot === NEW && !name.trim()) return setWrong("What is it called?");
    const called = waits?.name ?? (lot === NEW ? name.trim() : p.lots.find((l) => l.id === lot)?.name);
    void run(
      async () => {
        await askApi(greenIsHere, {
          params: { shop },
          body: {
            purchase: waits?.id ?? null,
            lot: waits?.lot ?? (lot === NEW ? null : lot),
            name: waits || lot !== NEW ? null : name.trim(),
            pounds,
          },
        });
        setDone(`${lb(pounds)} of ${called}`);
        setName("");
        setWhat(p.waits.find((x) => x.id !== waits?.id)?.id ?? OTHER);
        setWeight("");
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile" ? "Somebody has said it already. Load the page again." : null,
    );
  };
  return (
    <Stack gap={24} className="narrow-tool">
      <div role="status">
        {done ? (
          <Note title={`Thank you. ${done} is here`}>
            <span>Whoever leads the shop hears that the price is still missing.</span>
          </Note>
        ) : null}
      </div>
      {p.arrivedToday.length > 0 ? (
        <Text as="p">
          Said today already:{" "}
          {w.list(p.arrivedToday.map((a) => `${lb(a.pounds)} of ${a.name}${a.by ? `, by ${a.by}` : ""}`))}.
        </Text>
      ) : null}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className={done || p.arrivedToday.length > 0 ? "lined" : undefined}>
          <Stack gap={18}>
            <SmallTitle as="h2">What arrived?</SmallTitle>
            {p.waits.length > 0 ? (
              <Choices
                name="what"
                legend="What arrived?"
                hideLegend
                value={what}
                onChange={choose}
                options={[
                  ...p.waits.map((x) => ({
                    value: x.id,
                    title: `${x.name}, ${lb(x.pounds)}`,
                    detail: [
                      x.from ? `From ${x.from}` : null,
                      x.expectedOn ? `expected ${w.day(x.expectedOn, p.today)}` : null,
                    ]
                      .filter(Boolean)
                      .join(", "),
                  })),
                  { value: OTHER, title: "Something else" },
                ]}
              />
            ) : null}
            {waits ? null : (
              <Select
                label="Which coffee?"
                value={lot}
                onChange={(e) => setLot(e.target.value)}
                options={[
                  ...p.lots.map((l) => ({ value: l.id, label: l.name })),
                  { value: NEW, label: "A new one" },
                ]}
              />
            )}
            {!waits && lot === NEW ? (
              <Field
                label="What stands on the bag?"
                maxLength={120}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setWrong("");
                }}
              />
            ) : null}
            <Field
              label="How much is it?"
              help="All bags together, in pounds. You can also write 60 kg"
              inputMode="decimal"
              value={weight}
              onChange={(e) => {
                setWeight(e.target.value);
                setWrong("");
              }}
            />
            {waits && waits.bagLb > 0 ? <Muted size={14}>One full bag holds {lb(waits.bagLb)}.</Muted> : null}
            <Wrong>{wrong}</Wrong>
            <Button type="submit" full="phone" busy={busy}>
              It is on the shelf
            </Button>
          </Stack>
        </div>
      </form>
    </Stack>
  );
}
