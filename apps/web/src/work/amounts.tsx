"use client";

import { type RoastPlan, setExtra } from "@eightblocks/contracts";
import { Button, Figure, Icon, Muted, Panel, Row, Select, Sheet, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

type Extra = Record<"website" | "wholesale" | "shelf", number>;
const PLACES = [
  { key: "website", name: "Your website" },
  { key: "wholesale", name: "Wholesale" },
  { key: "shelf", name: "For the shelf" },
] as const;
const NOTHING: Extra = { website: 0, wholesale: 0, shelf: 0 };

/** Their own bags in the same roast (Web 7.4). */
export function ChangeAmounts({
  shop,
  plan,
  today,
}: {
  readonly shop: string;
  readonly plan: RoastPlan;
  readonly today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const all = [
    // A blend for one café comes only with its orders.
    ...plan.coffees
      .filter((c) => !c.isBlend)
      .map((c) => ({ id: c.id, name: c.name, stepGrams: c.stepGrams })),
    ...plan.addable,
  ];
  const [chosen, setChosen] = useState(all[0]?.id ?? "");
  const coffee = plan.coffees.find((c) => c.id === chosen);
  const [typed, setTyped] = useState<Extra | null>(null);
  const extra: Extra = typed ?? coffee?.extra ?? NOTHING;
  const { busy, wrong, run } = useCall();
  const step = all.find((c) => c.id === chosen)?.stepGrams ?? 340;
  const here = coffee?.hereGrams ?? 0;
  const businesses = coffee?.businessGrams ?? 0;
  const together = here + businesses + extra.website + extra.wholesale + extra.shelf;
  const green = together / (1 - (coffee?.lossBps ?? 1500) / 10_000);
  const largest = plan.machine ? w.toGrams(plan.machine.largestLb) : null;
  const batches = largest ? Math.max(together > 0 ? 1 : 0, Math.ceil(green / largest - 1e-6)) : null;
  // Less than their smallest batch cannot be roasted.
  const each = batches ? Math.max(green / batches, w.toGrams(plan.machine?.smallestLb ?? 0)) : green;
  if (all.length === 0) return null;

  const save = () =>
    run(
      async () => {
        await askApi(setExtra, { params: { shop, id: plan.id }, body: { product: chosen, ...extra } });
        setOpen(false);
        setTyped(null);
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile" ? "This roast is done. Nothing can be added any more." : null,
    );

  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        {plan.coffees.length === 0 ? "Add your own bags" : "Change the amounts"}
      </Button>
      {open ? (
        <Sheet
          title={`${all.length === 1 ? all[0]?.name : "Change how much you roast"}, ${w.when(plan.on, today)}`}
          onClose={() => setOpen(false)}
          width={600}
        >
          {all.length > 1 ? (
            <Select
              label="Coffee"
              value={chosen}
              onChange={(e) => {
                setChosen(e.target.value);
                setTyped(null);
              }}
              options={all.map((c) => ({ value: c.id, label: c.name }))}
            />
          ) : null}
          <ul className="rows rows--lined">
            <li>
              <Stack className="grow">
                <strong>Eight Blocks</strong>
                <Muted size={14}>{w.count(coffee?.bags ?? 0, "bag")}, ordered</Muted>
              </Stack>
              <Text strong className="num" style={{ paddingRight: 20 }}>
                {w.pounds(here)}
              </Text>
            </li>
            {businesses > 0 ? (
              <li>
                <Stack className="grow">
                  <strong>Cafés and offices here</strong>
                  <Muted size={14}>Ordered in 5 lb bags, so do not add them below</Muted>
                </Stack>
                <Text strong className="num" style={{ paddingRight: 20 }}>
                  {w.pounds(businesses)}
                </Text>
              </li>
            ) : null}
            {PLACES.map((p) => {
              const last = coffee?.lastTime?.[p.key] ?? 0;
              return (
                <li key={p.key}>
                  <Stack className="grow">
                    <strong>{p.name}</strong>
                    <Muted size={14}>
                      {last > 0 ? `${w.pounds(last)} last time` : `One step is a bag of ${w.weight(step)}`}
                    </Muted>
                  </Stack>
                  <Pounds
                    // A new coffee starts with its own numbers.
                    key={`${chosen}-${p.key}`}
                    label={p.name}
                    grams={extra[p.key]}
                    step={step}
                    onChange={(grams) => setTyped({ ...extra, [p.key]: grams })}
                  />
                </li>
              );
            })}
          </ul>
          <Panel>
            <Row between align="end">
              <Stack>
                <Muted size={14}>Together</Muted>
                <Figure size={28}>{w.pounds(together)}</Figure>
              </Stack>
              <Stack className="t--right">
                <Muted size={14}>Green to weigh</Muted>
                <Text strong size={17}>
                  {batches ? `${batches} × ${w.pounds(each, 1)}` : w.pounds(green, 1)}
                </Text>
              </Stack>
            </Row>
          </Panel>
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={save}>
            Save
          </Button>
          <Muted size={14}>
            Only use Eight Blocks for now? Set the other three to zero, and the plan shows just your orders
            here.
          </Muted>
        </Sheet>
      ) : null}
    </>
  );
}

/** An amount in pounds: one bag more, one bag less, or typed. */
export function Pounds({
  label,
  grams,
  step,
  onChange,
}: {
  readonly label: string;
  readonly grams: number;
  readonly step: number;
  readonly onChange: (grams: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (grams / 453.59237).toFixed(2);
  const put = (value: string) => {
    setText(value);
    const lb = Number(value.replace(",", "."));
    if (Number.isFinite(lb) && lb >= 0) onChange(w.toGrams(lb));
  };
  const jump = (by: number) => {
    setText(null);
    onChange(Math.max(0, grams + by * step));
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons with a field between them
    <div role="group" aria-label={label} className="stepper stepper--lb">
      <button type="button" aria-label="Less" disabled={grams <= 0} onClick={() => jump(-1)}>
        <Icon name="minus" size={18} />
      </button>
      <label>
        <input
          aria-label={`${label}, pounds`}
          inputMode="decimal"
          value={shown}
          onChange={(e) => put(e.target.value)}
          onBlur={() => setText(null)}
          onFocus={(e) => e.target.select()}
        />
        lb
      </label>
      <button type="button" aria-label="More" onClick={() => jump(1)}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}
