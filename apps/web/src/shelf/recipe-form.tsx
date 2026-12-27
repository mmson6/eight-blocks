"use client";

import { BrewMethod, deleteRecipe, type Recipe, saveRecipe } from "@eightblocks/contracts";
import {
  Button,
  Field,
  Grid,
  Icon,
  IconButton,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { METHODS } from "./shelf-words";

type Method = Recipe["method"];
interface Line {
  readonly key: number;
  readonly at: string;
  readonly text: string;
  readonly grams: string;
}

/** Where people usually begin. The owner changes what is different. */
const USUAL: Readonly<Record<Method, Omit<Recipe, "method" | "steps">>> = {
  v60: { coffeeGrams: 15, waterGrams: 250, waterF: 203, grind: "medium_fine" },
  chemex: { coffeeGrams: 30, waterGrams: 500, waterF: 203, grind: "medium" },
  french_press: { coffeeGrams: 30, waterGrams: 500, waterF: 200, grind: "coarse" },
  aeropress: { coffeeGrams: 15, waterGrams: 220, waterF: 190, grind: "medium_fine" },
  espresso: { coffeeGrams: 18, waterGrams: 36, waterF: 200, grind: "fine" },
  drip: { coffeeGrams: 60, waterGrams: 1000, waterF: 200, grind: "medium" },
  cold_brew: { coffeeGrams: 100, waterGrams: 1000, waterF: null, grind: "coarse" },
};
const GRINDS = [
  { value: "fine", label: "Fine" },
  { value: "medium_fine", label: "Medium fine" },
  { value: "medium", label: "Medium" },
  { value: "coarse", label: "Coarse" },
];

/** "2:45", "45", "12 h" → seconds. null: we cannot read it. */
export function secondsFrom(typed: string): number | null {
  const t = typed.trim();
  const clock = /^(?:(\d+):)?(\d{1,3}):(\d{2})$/.exec(t);
  if (clock) return Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  const hours = /^(\d+(?:\.\d+)?)\s*h(?:ours?)?$/i.exec(t);
  if (hours) return Math.round(Number(hours[1]) * 3600);
  const minutes = /^(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?$/i.exec(t);
  if (minutes) return Math.round(Number(minutes[1]) * 60);
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

let keys = 0;
const lineOf = (at = "", text = "", grams = ""): Line => ({ key: ++keys, at, text, grams });

/** Steps with a clock. The app turns them into a timer (Web 8.15). */
export function RecipeForm({
  shop,
  coffee,
  name,
  level,
  recipes,
  first,
}: {
  readonly shop: string;
  readonly coffee: string;
  readonly name: string;
  /** "light": there may be others to copy it to. */
  readonly level: string | null;
  readonly recipes: readonly Recipe[];
  readonly first: Method;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<Method>(first);
  const known = recipes.find((r) => r.method === method);
  const start = (m: Method) => {
    const r = recipes.find((x) => x.method === m);
    const base = r ?? USUAL[m];
    return {
      coffee: String(base.coffeeGrams),
      water: String(base.waterGrams),
      heat: base.waterF === null ? "" : String(base.waterF),
      grind: base.grind ?? "medium",
      lines: r
        ? r.steps.map((s) =>
            lineOf(w.minutesAndSeconds(s.at), s.text, s.toGrams === null ? "" : String(s.toGrams)),
          )
        : [lineOf("0:00")],
    };
  };
  const [f, setF] = useState(() => start(first));
  const { busy, wrong, setWrong, run } = useCall();
  const change = (some: Partial<typeof f>) => {
    setF({ ...f, ...some });
    setWrong("");
  };
  const line = (key: number, some: Partial<Line>) =>
    change({ lines: f.lines.map((l) => (l.key === key ? { ...l, ...some } : l)) });

  const read = () => {
    const steps = [];
    for (const l of f.lines) {
      if (l.text.trim() === "" && l.grams.trim() === "") continue;
      const at = secondsFrom(l.at || "0");
      if (at === null) return `We cannot read the time “${l.at}”. Write it like 0:40.`;
      if (l.text.trim() === "") return "Say what to do in every step.";
      const grams = l.grams.replace(/\s*g$/i, "").trim();
      if (grams !== "" && !/^\d+$/.test(grams))
        return `“${l.grams}” is not a weight. Write 150, or leave it empty.`;
      steps.push({ at, text: l.text.trim(), toGrams: grams === "" ? null : Number(grams) });
    }
    const numbers = [Number(f.coffee), Number(f.water)];
    if (numbers.some((n) => !(n > 0))) return "How much coffee and how much water?";
    return {
      coffeeGrams: Number(f.coffee),
      waterGrams: Math.round(Number(f.water)),
      waterF: f.heat.trim() === "" ? null : Math.round(Number(f.heat)),
      grind: f.grind as Recipe["grind"],
      steps: steps.sort((a, b) => a.at - b.at),
    };
  };
  const save = (sameRoastToo: boolean) => {
    const body = read();
    if (typeof body === "string") return setWrong(body);
    void run(async () => {
      await askApi(saveRecipe, {
        params: { shop, id: coffee, method },
        body: { ...body, sameRoastToo },
      });
      router.push(paths.shop(shop, `coffees/${coffee}`));
      router.refresh();
    });
  };
  const remove = () =>
    run(async () => {
      await askApi(deleteRecipe, { params: { shop, id: coffee, method } });
      router.push(paths.shop(shop, `coffees/${coffee}`));
      router.refresh();
    });

  const steps = f.lines
    .map((l) => ({ at: secondsFrom(l.at || "0") ?? 0, text: l.text.trim() }))
    .filter((s) => s.text !== "")
    .sort((a, b) => a.at - b.at);
  return (
    <Split
      width={320}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          {steps.length > 0 ? (
            <Panel>
              <Stack gap={8}>
                <Muted size={14}>On its page</Muted>
                <Text strong size={17}>
                  {METHODS[method]}: {f.coffee || "?"} g coffee, {f.water || "?"} g water
                  {f.heat ? ` at ${f.heat}°F` : ""}
                </Text>
                <ol className="timed">
                  {steps.map((step) => (
                    <li key={`${step.at} ${step.text}`}>
                      <span>{w.minutesAndSeconds(step.at)}</span>
                      <span>{step.text}</span>
                    </li>
                  ))}
                </ol>
              </Stack>
            </Panel>
          ) : null}
          <Stack gap={4}>
            <SmallTitle as="h2">Why it helps</SmallTitle>
            <Muted as="p">A good bag can taste dull with the wrong water or grind. Your steps save it.</Muted>
          </Stack>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[2, 5]} gap={14} className="recipe-top">
          <Select
            label="With"
            value={method}
            onChange={(e) => {
              const m = BrewMethod.parse(e.target.value);
              setMethod(m);
              setF(start(m));
            }}
            options={BrewMethod.options.map((value) => ({ value, label: METHODS[value] }))}
          />
          <Select
            label="Grind"
            value={f.grind}
            onChange={(e) => change({ grind: e.target.value as typeof f.grind })}
            options={GRINDS}
          />
          <Field
            label="Coffee, g"
            inputMode="decimal"
            value={f.coffee}
            onChange={(e) => change({ coffee: e.target.value })}
          />
          <Field
            label="Water, g"
            inputMode="numeric"
            value={f.water}
            onChange={(e) => change({ water: e.target.value })}
          />
          <Field
            label="Water, °F"
            inputMode="numeric"
            value={f.heat}
            onChange={(e) => change({ heat: e.target.value })}
          />
        </Grid>
        <Stack gap={8} as="section">
          <SmallTitle as="h2">Step by step</SmallTitle>
          <ol className="steps-edit">
            {f.lines.map((l, i) => (
              <li key={l.key}>
                <input
                  aria-label={`Step ${i + 1}, at`}
                  placeholder="0:40"
                  value={l.at}
                  onChange={(e) => line(l.key, { at: e.target.value })}
                />
                <input
                  aria-label={`Step ${i + 1}, what to do`}
                  placeholder="Pour slowly to 150 g"
                  maxLength={140}
                  value={l.text}
                  onChange={(e) => line(l.key, { text: e.target.value })}
                />
                <input
                  aria-label={`Step ${i + 1}, grams on the scale`}
                  placeholder="g"
                  inputMode="numeric"
                  value={l.grams}
                  onChange={(e) => line(l.key, { grams: e.target.value })}
                />
                <IconButton
                  icon="x"
                  label={`Remove step ${i + 1}`}
                  onClick={() => change({ lines: f.lines.filter((x) => x.key !== l.key) })}
                />
              </li>
            ))}
          </ol>
          <div>
            <Button look="second" small onClick={() => change({ lines: [...f.lines, lineOf()] })}>
              <Icon name="plus" size={18} />
              Add a step
            </Button>
          </div>
        </Stack>
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={() => save(false)}>
            Save
          </Button>
          {level ? (
            <Button look="second" full="phone" busy={busy} onClick={() => save(true)}>
              Save it for all my {level} roasts
            </Button>
          ) : null}
          {known ? (
            <Button look="danger" full="phone" busy={busy} onClick={remove}>
              Remove this recipe
            </Button>
          ) : null}
        </Row>
        <Muted as="p" size={14}>
          For {name}. Customers see it on its page.
        </Muted>
      </Stack>
    </Split>
  );
}
