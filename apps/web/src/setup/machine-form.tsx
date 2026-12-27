"use client";

import { type AnswerOf, type getMachine, saveMachine } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Muted,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Machine = AnswerOf<typeof getMachine>;
/** So many weighed batches until the loss is the shop's own number (docs/NUMBERS.md, part 2). */
const ENOUGH = 6;

function whereFrom(l: Machine["losses"][number]): string {
  if (l.from === "weighed")
    return l.batches > 0 ? `${w.count(l.batches, "batch", "batches")} weighed` : "Weighed";
  if (l.from === "typed") return "You typed it";
  return l.batches === 0
    ? "Usual for this roast"
    : `Usual for this roast. ${w.sentence(w.numberWord(Math.max(1, ENOUGH - l.batches)))} more ${ENOUGH - l.batches === 1 ? "batch" : "batches"} and it is yours`;
}

/** Four numbers, once (Web 8.25). */
export function MachineForm({ shop, machine: m }: { readonly shop: string; readonly machine: Machine }) {
  const router = useRouter();
  const text = (n: number | null) => (n === null ? "" : String(n));
  const [f, setF] = useState({
    name: m.name ?? "",
    largest: text(m.largestLb),
    smallest: text(m.smallestLb),
    anHour: text(m.anHour) || "3",
    aDay: text(m.aDay) || "10",
  });
  const [saved, setSaved] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const typed = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => {
      setF({ ...f, [key]: e.target.value });
      setSaved(false);
      setWrong("");
    },
  });
  const save = () => {
    const [largestLb, smallestLb, anHour, aDay] = [f.largest, f.smallest, f.anHour, f.aDay].map((t) =>
      Number(t.replace(",", ".")),
    ) as [number, number, number, number];
    if (!(largestLb > 0) || !(smallestLb > 0))
      return setWrong("Write both weights in pounds of green coffee.");
    if (smallestLb > largestLb) return setWrong("The smallest batch is larger than the largest one.");
    if (!(anHour > 0) || !(aDay > 0)) return setWrong("How many batches fit into an hour, and into a day?");
    void run(async () => {
      await askApi(saveMachine, {
        params: { shop },
        body: { name: f.name.trim() || null, largestLb, smallestLb, anHour, aDay: Math.round(aDay) },
      });
      setSaved(true);
      router.refresh();
    });
  };
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Panel>
          <Stack gap={8}>
            <SmallTitle as="h2">What we do with it</SmallTitle>
            <Muted as="p" size={16}>
              The roast plan says how much green to weigh and in how many batches, so you never fill the drum
              too full or too empty. If only three bags are ordered, it still says{" "}
              {f.smallest ? `${f.smallest} lb` : "your smallest batch"}, and what is left over can go on sale
              as ready bags. If a day gets more than {f.aDay || "your"} batches, we tell you when orders
              close.
            </Muted>
          </Stack>
        </Panel>
      }
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[1, 2]} gap={14}>
          <Field label="Machine" optional placeholder="12 kilo drum" maxLength={60} {...typed("name")} />
          <Field label="Most green in one batch, lb" inputMode="decimal" {...typed("largest")} />
          <Field
            label="Least in one batch, lb"
            inputMode="decimal"
            help="Below this the roast gets uneven."
            {...typed("smallest")}
          />
          <Field label="Batches an hour" inputMode="decimal" {...typed("anHour")} />
          <Field label="Batches on a day, at most" inputMode="numeric" {...typed("aDay")} />
        </Grid>
        <Stack gap={6} as="section">
          <SmallTitle as="h2">Usual loss in the roaster</SmallTitle>
          {m.losses.length === 0 ? (
            <Muted as="p">It shows here when you have coffees.</Muted>
          ) : (
            <Table
              caption="Weight lost in the roaster"
              columns={[{ name: "Coffee" }, { name: "Loss", right: true }, { name: "From" }]}
              rows={m.losses.map((l) => ({
                key: l.coffee,
                phone: { title: l.coffee, sub: whereFrom(l), value: w.percent(l.lossBps) },
                cells: [l.coffee, w.percent(l.lossBps), whereFrom(l)],
              }))}
            />
          )}
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={save}>
            Save
          </Button>
          <ButtonLink look="second" full="phone" to={paths.shop(shop, "roasts/log")}>
            Roast log
          </ButtonLink>
          <Text tone="muted" role="status">
            {saved ? "Saved. The roast plan uses it now." : ""}
          </Text>
        </Row>
      </Stack>
    </Split>
  );
}
