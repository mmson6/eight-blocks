"use client";

import { addOwnProblem, type InputOf } from "@eightblocks/contracts";
import { Button, Choices, Field, Grid, Muted, Select, Sheet } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { kindWords } from "./problem-words";

type Wish = InputOf<typeof addOwnProblem>["body"];
const KINDS = ["wrong_grind", "wrong_coffee", "torn_bag", "burnt_or_stale", "late", "other"] as const;

/** Something went wrong at their own counter, on their website or at a café (Web 14.6). */
export function AddProblem({
  shop,
  today,
  coffees,
  open: first,
}: {
  readonly shop: string;
  readonly today: string;
  readonly coffees: readonly {
    readonly product: string;
    readonly coffee: string;
    readonly roastedOn: string;
  }[];
  readonly open: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(first);
  const [place, setPlace] = useState<Wish["place"]>("counter");
  const [on, setOn] = useState(today);
  const [kind, setKind] = useState<Wish["kind"]>("wrong_grind");
  const [which, setWhich] = useState("");
  const [solved, setSolved] = useState<Wish["solvedWith"]>("new_bag");
  const [cost, setCost] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const close = () => {
    setOpen(false);
    if (first) router.replace(paths.shop(shop, "problems"), { scroll: false });
  };
  const save = () => {
    const dollars = cost.trim() === "" ? 0 : Number(cost.replace(/[$,]/g, ""));
    if (!Number.isFinite(dollars) || dollars < 0) return setWrong("Type the cost in dollars, like 6.50.");
    if (on > today) return setWrong("That day has not come yet.");
    const coffee = coffees[Number(which)];
    void run(async () => {
      await askApi(addOwnProblem, {
        params: { shop },
        body: {
          place,
          on,
          kind,
          product: which === "" ? null : (coffee?.product ?? null),
          roastedOn: which === "" ? null : (coffee?.roastedOn ?? null),
          solvedWith: solved,
          costCents: Math.round(dollars * 100),
        },
      });
      setOpen(false);
      router.replace(paths.shop(shop, "problems"), { scroll: false });
      router.refresh();
    });
  };
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Add one from your own shop
      </Button>
      {open ? (
        <Sheet title="What happened?" onClose={close} width={600}>
          <Grid cols={2} gap={14}>
            <Select
              label="Where"
              value={place}
              onChange={(e) => setPlace(e.target.value as Wish["place"])}
              options={[
                { value: "counter", label: "Counter" },
                { value: "website", label: "Your website" },
                { value: "wholesale", label: "Wholesale" },
              ]}
            />
            <Field label="When" type="date" max={today} value={on} onChange={(e) => setOn(e.target.value)} />
          </Grid>
          <Grid cols={[1, 2]} gap={14}>
            <Select
              label="What"
              value={kind}
              onChange={(e) => setKind(e.target.value as Wish["kind"])}
              options={KINDS.map((k) => ({ value: k, label: k === "late" ? "Late" : kindWords(k) }))}
            />
            <Select
              label="Coffee, roast"
              optional
              value={which}
              onChange={(e) => setWhich(e.target.value)}
              options={[
                { value: "", label: "I do not know" },
                ...coffees.map((c, i) => ({
                  value: String(i),
                  label: `${c.coffee}, ${w.monthDay(c.roastedOn)}`,
                })),
              ]}
            />
          </Grid>
          <Choices
            name="solved"
            legend="What did you do?"
            value={solved}
            onChange={setSolved}
            options={[
              { value: "new_bag", title: "New bag" },
              { value: "money_back", title: "Money back" },
              { value: "sorry", title: "Said sorry" },
            ]}
          />
          {solved === "sorry" ? null : (
            <Field
              label="What did it cost you?"
              optional
              inputMode="decimal"
              placeholder="$"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          )}
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={save}>
            Save
          </Button>
          <Muted size={14}>Two taps now, and in summer you know what to fix.</Muted>
        </Sheet>
      ) : null}
    </>
  );
}
